import { onCall } from "firebase-functions/v2/https";
import {
  AIConfig,
  AIConversation,
  AIMessage,
  CommitAIReplyRequest,
  CommitAIReplyResponse,
  CustomerToolName,
  PendingAISuggestion,
} from "../shared/types";
import {
  ALL_CUSTOMER_TOOLS,
  CALLABLE_OPTIONS,
  SUPPORTED_MODELS,
} from "../shared/constants";
import { db, paths } from "../shared/firestore";
import { recordAIUsageMetrics } from "../shared/usage";
import { verifyConversationAccess } from "../security/ownership";
import { enforceRateLimit } from "../security/rateLimits";
import { enforceAIEntitlementQuota } from "../security/entitlements";
import {
  requireNonEmptyString,
  validateMessageContent,
  validateRequestId,
} from "../security/validation";
import { invalidArgumentError, notFoundError } from "../shared/errors";
import { dispatchChatNotification } from "../notifications/fcm";
import { writeAuditEvent } from "../security/authorization";

export const commitAIReply = onCall(
  CALLABLE_OPTIONS,
  async (request): Promise<CommitAIReplyResponse> => {
    const data = (request.data || {}) as CommitAIReplyRequest;
    const businessId = requireNonEmptyString(data.businessId, "businessId", 128);
    const conversationId = requireNonEmptyString(data.conversationId, "conversationId", 128);
    const content = validateMessageContent(data.content);
    const requestId = validateRequestId(data.requestId);

    if (
      typeof data.expectedControlVersion !== "number" ||
      !Number.isInteger(data.expectedControlVersion) ||
      data.expectedControlVersion < 1
    ) {
      invalidArgumentError("expectedControlVersion debe ser un entero positivo.");
    }

    const model = SUPPORTED_MODELS.includes(data.model) ? data.model : "gemini-2.5-flash";
    const toolsUsed: CustomerToolName[] = Array.isArray(data.toolsUsed)
      ? data.toolsUsed.filter((t): t is CustomerToolName => ALL_CUSTOMER_TOOLS.includes(t))
      : [];

    const access = await verifyConversationAccess(request, businessId, conversationId, false);
    await enforceRateLimit({
      businessId,
      actorUid: access.actorUid,
      bucket: "ai_commit",
    });
    await enforceAIEntitlementQuota(businessId, "AI_REPLY");

    const convRef = paths.conversation(businessId, conversationId);
    const msgId = `msg_ai_${requestId}`;
    const msgRef = paths.messages(businessId, conversationId).doc(msgId);
    const aiConfigRef = paths.aiConfig(businessId);

    let committedNew = false;
    let handoffActivated = false;

    const txResult = await db.runTransaction(async (tx): Promise<CommitAIReplyResponse> => {
      const [convSnap, existingMsgSnap, aiConfigSnap] = await Promise.all([
        tx.get(convRef),
        tx.get(msgRef),
        tx.get(aiConfigRef),
      ]);

      if (!convSnap.exists) {
        notFoundError("Conversación no encontrada.");
      }

      const conv = convSnap.data() as AIConversation;
      const aiConfig = aiConfigSnap.exists ? (aiConfigSnap.data() as AIConfig) : null;

      // Idempotency check if already committed
      if (existingMsgSnap.exists) {
        return {
          committed: true,
          modeResult: "DELIVERED_TO_CUSTOMER",
          message: {
            id: existingMsgSnap.id,
            ...(existingMsgSnap.data() as Omit<AIMessage, "id">),
          } as AIMessage,
          currentControlVersion: conv.controlVersion,
          currentControlMode: conv.controlMode,
        };
      }

      // Check stale controlVersion first to prevent race conditions on admin takeover
      if (data.expectedControlVersion !== conv.controlVersion) {
        return {
          committed: false,
          modeResult: "REJECTED_STALE_VERSION",
          currentControlVersion: conv.controlVersion,
          currentControlMode: conv.controlMode,
        };
      }

      // Check controlMode and AI enabled flag
      if (
        conv.status === "closed" ||
        conv.controlMode === "HUMAN_ACTIVE" ||
        (aiConfig && aiConfig.enabled === false)
      ) {
        return {
          committed: false,
          modeResult: "REJECTED_CONTROL_MODE",
          currentControlVersion: conv.controlVersion,
          currentControlMode: conv.controlMode,
        };
      }

      const now = new Date();
      const automaticReplies = aiConfig ? aiConfig.automaticReplies !== false : true;

      // In AI_ASSISTED mode (or when automaticReplies is disabled), store as a pending suggestion for admin review
      if (conv.controlMode === "AI_ASSISTED" || !automaticReplies) {
        const pendingSuggestion: PendingAISuggestion = {
          requestId,
          content,
          model,
          toolsUsed,
          controlVersion: conv.controlVersion,
          createdAt: now,
        };

        tx.update(convRef, {
          pendingSuggestion,
          updatedAt: now,
        });

        committedNew = true;
        return {
          committed: true,
          modeResult: "SAVED_AS_SUGGESTION",
          pendingSuggestion,
          currentControlVersion: conv.controlVersion,
          currentControlMode: conv.controlMode,
        };
      }

      // AI_ACTIVE mode: persist customer-visible AI message
      const shouldEscalate = Boolean(data.requestHumanHandoff);
      const nextControlMode = shouldEscalate ? "HUMAN_ACTIVE" : "AI_ACTIVE";
      const nextControlVersion = shouldEscalate ? conv.controlVersion + 1 : conv.controlVersion;
      const nextStatus = shouldEscalate
        ? "pending"
        : conv.status === "resolved"
        ? "open"
        : conv.status;

      const aiMessage: AIMessage = {
        id: msgId,
        conversationId,
        businessId,
        senderId: "gemini-assistant",
        senderName: "Asistente IA",
        senderType: "AI",
        content,
        contentType: shouldEscalate ? "handoff_request" : "text",
        createdAt: now,
        status: "sent",
        metadata: {
          model,
          toolsUsed,
          requestId,
          controlVersion: conv.controlVersion,
          promptTokens: typeof data.promptTokens === "number" ? data.promptTokens : undefined,
          completionTokens:
            typeof data.completionTokens === "number" ? data.completionTokens : undefined,
          totalTokens: typeof data.totalTokens === "number" ? data.totalTokens : undefined,
          latencyMs: typeof data.latencyMs === "number" ? data.latencyMs : undefined,
          handoffTriggered: shouldEscalate,
          handoffReason: data.handoffReason || undefined,
        },
        replyTo: null,
        requestId,
      };

      tx.set(msgRef, aiMessage);

      const convUpdates: Record<string, unknown> = {
        status: nextStatus,
        controlMode: nextControlMode,
        controlVersion: nextControlVersion,
        lastMessage: content.slice(0, 240),
        lastMessageAt: now,
        lastMessageSenderType: "AI",
        unreadByCustomer: (conv.unreadByCustomer || 0) + 1,
        pendingSuggestion: null,
        updatedAt: now,
      };

      if (shouldEscalate) {
        handoffActivated = true;
        convUpdates.handoffReason =
          data.handoffReason || "El asistente solicito la intervencion de un especialista humano.";
        convUpdates.handoffRequestedAt = now;

        const sysMsgId = `msg_sys_handoff_${requestId}`;
        const sysMsgRef = paths.messages(businessId, conversationId).doc(sysMsgId);
        tx.set(sysMsgRef, {
          id: sysMsgId,
          conversationId,
          businessId,
          senderId: "system",
          senderName: "Sistema",
          senderType: "SYSTEM",
          content: `Asistencia humana solicitada: ${convUpdates.handoffReason}`,
          contentType: "system_event",
          createdAt: now,
          status: "sent",
          metadata: {
            requestId: `${requestId}_handoff`,
            controlVersion: nextControlVersion,
            handoffTriggered: true,
          },
          replyTo: null,
          requestId: `${requestId}_handoff`,
        });
      }

      tx.update(convRef, convUpdates);
      committedNew = true;

      return {
        committed: true,
        modeResult: "DELIVERED_TO_CUSTOMER",
        message: aiMessage,
        currentControlVersion: nextControlVersion,
        currentControlMode: nextControlMode,
      };
    });

    if (committedNew) {
      await Promise.all([
        recordAIUsageMetrics({
          businessId,
          model,
          aiReplyCount: 1,
          toolExecutionCount: toolsUsed.length,
          unansweredCount: handoffActivated ? 1 : 0,
          humanTakeoverCount: handoffActivated ? 1 : 0,
          latencyMs: typeof data.latencyMs === "number" ? data.latencyMs : undefined,
          promptTokens: data.promptTokens,
          completionTokens: data.completionTokens,
          totalTokens: data.totalTokens,
        }),
        txResult.modeResult === "DELIVERED_TO_CUSTOMER"
          ? dispatchChatNotification({
              businessId,
              conversationId,
              eventType: "CHAT_AI_RESPONSE",
              title: "Nueva respuesta del asistente",
              body: content,
              targetAudience: "CUSTOMER",
              targetUserId: access.conversation.customerId,
            })
          : Promise.resolve(),
        handoffActivated
          ? dispatchChatNotification({
              businessId,
              conversationId,
              eventType: "CHAT_HUMAN_ASSISTANCE_REQUESTED",
              title: `Atencion humana requerida (${access.conversation.customerName})`,
              body:
                data.handoffReason ||
                "El asistente escalo la conversacion a soporte humano.",
              targetAudience: "BUSINESS_STAFF",
            })
          : Promise.resolve(),
        handoffActivated
          ? writeAuditEvent({
              businessId,
              actorUid: access.actorUid,
              actorType: "SYSTEM",
              action: "AI_HANDOFF_TO_HUMAN",
              conversationId,
              metadata: { reason: data.handoffReason, requestId },
            })
          : Promise.resolve(),
      ]);
    }

    return txResult;
  }
);
