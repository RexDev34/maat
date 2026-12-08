import { onCall } from "firebase-functions/v2/https";
import type { DocumentSnapshot } from "firebase-admin/firestore";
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
  clampCustomerModel,
} from "../shared/constants";
import { db, paths, FieldValue } from "../shared/firestore";
import { recordAIUsageMetrics } from "../shared/usage";
import { verifyConversationAccess } from "../security/ownership";
import { enforceRateLimit } from "../security/rateLimits";
import { resolveBusinessPlanAndLimits } from "../security/entitlements";
import { limitReachedMessage } from "../shared/plans";
import { AI_WINDOW_MAX_REPLIES, claimAIWindow, releaseOpenedWindow } from "./aiWindow";
import {
  requireNonEmptyString,
  validateMessageContent,
  validateRequestId,
} from "../security/validation";
import { invalidArgumentError, notFoundError, resourceExhaustedError, throwHttpsError } from "../shared/errors";
import { dispatchChatNotification } from "../notifications/fcm";
import { writeAuditEvent } from "../security/authorization";

/**
 * Resultado ya guardado para este requestId: el mensaje de IA entregado o la sugerencia pendiente.
 * null si la solicitud es nueva.
 */
function idempotentResult(
  convSnap: DocumentSnapshot,
  msgSnap: DocumentSnapshot,
  requestId: string
): CommitAIReplyResponse | null {
  if (!convSnap.exists) return null;
  const conv = convSnap.data() as AIConversation;
  if (msgSnap.exists) {
    return {
      committed: true,
      modeResult: "DELIVERED_TO_CUSTOMER",
      message: { id: msgSnap.id, ...(msgSnap.data() as Omit<AIMessage, "id">) } as AIMessage,
      currentControlVersion: conv.controlVersion,
      currentControlMode: conv.controlMode,
    };
  }
  if (conv.pendingSuggestion && conv.pendingSuggestion.requestId === requestId) {
    return {
      committed: true,
      modeResult: "SAVED_AS_SUGGESTION",
      pendingSuggestion: conv.pendingSuggestion,
      currentControlVersion: conv.controlVersion,
      currentControlMode: conv.controlMode,
    };
  }
  return null;
}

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

    const model = clampCustomerModel(data.model);
    const toolsUsed: CustomerToolName[] = Array.isArray(data.toolsUsed)
      ? data.toolsUsed.filter((t): t is CustomerToolName => ALL_CUSTOMER_TOOLS.includes(t))
      : [];

    const access = await verifyConversationAccess(request, businessId, conversationId, false);
    await enforceRateLimit({
      businessId,
      actorUid: access.actorUid,
      bucket: "ai_commit",
    });

    // Cobro por conversacion: una consulta de IA abre una ventana de 24 h (hasta 40 respuestas).
    const convRef = paths.conversation(businessId, conversationId);
    const msgId = `msg_ai_${requestId}`;
    const msgRef = paths.messages(businessId, conversationId).doc(msgId);
    const [preConvSnap, preMsgSnap] = await Promise.all([convRef.get(), msgRef.get()]);

    // Reintento idempotente: si esta solicitud ya se guardo, se devuelve sin reclamar la ventana
    // (si no, el reintento de la respuesta 40 chocaria con el tope).
    const already = idempotentResult(preConvSnap, preMsgSnap, requestId);
    if (already) return already;

    const windowNow = Date.now();
    const claim = await claimAIWindow({
      businessId,
      convRef,
      convSnap: preConvSnap,
      nowMs: windowNow,
    });
    if (!claim.granted && claim.reason === "capped") {
      // Tope por conversacion (40 respuestas en 24 h), no el limite mensual del plan.
      resourceExhaustedError(
        "Esta conversacion llego al maximo de respuestas de IA por hoy. Continua un miembro del equipo.",
        { code: "CONVERSATION_AI_CAP", limit: AI_WINDOW_MAX_REPLIES }
      );
    }
    if (!claim.granted && claim.reason === "contention") {
      // Otra solicitud cambio la conversacion a la vez; el cliente puede reintentar.
      throwHttpsError("aborted", "La conversacion cambio mientras se guardaba la respuesta. Reintenta.", {
        code: "CONVERSATION_BUSY",
      });
    }
    if (!claim.granted) {
      const { plan, limits } = await resolveBusinessPlanAndLimits(businessId);
      resourceExhaustedError(limitReachedMessage("aiQueriesPerMonth", plan, limits.monthlyAiReplies), {
        code: "PLAN_LIMIT_REACHED",
        limitKey: "aiQueriesPerMonth",
        limit: limits.monthlyAiReplies,
      });
    }
    const aiConfigRef = paths.aiConfig(businessId);
    const businessRef = paths.business(businessId);

    let committedNew = false;
    let handoffActivated = false;
    let assistantDisplayName = "Business Assistant";

    const txResult = await db.runTransaction(async (tx): Promise<CommitAIReplyResponse> => {
      const [convSnap, existingMsgSnap, aiConfigSnap, businessSnap] = await Promise.all([
        tx.get(convRef),
        tx.get(msgRef),
        tx.get(aiConfigRef),
        tx.get(businessRef),
      ]);

      const rawBizName = String(businessSnap.data()?.name || "").trim();
      assistantDisplayName = rawBizName
        ? /\bassistant$/i.test(rawBizName)
          ? rawBizName
          : `${rawBizName} Assistant`
        : "Business Assistant";

      if (!convSnap.exists) {
        notFoundError("Conversación no encontrada.");
      }

      const conv = convSnap.data() as AIConversation;
      const aiConfig = aiConfigSnap.exists ? (aiConfigSnap.data() as AIConfig) : null;

      // Idempotency check if already committed
      const already = idempotentResult(convSnap, existingMsgSnap, requestId);
      if (already) return already;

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

      // Guard against customer-side AI message forgery / unsolicited AI spam:
      // non-staff callers can only commit an AI reply when the last turn in the
      // conversation is an unanswered CUSTOMER message.
      if (!access.isBusinessStaff && conv.lastMessageSenderType !== "CUSTOMER") {
        return {
          committed: false,
          modeResult: "REJECTED_CONTROL_MODE",
          currentControlVersion: conv.controlVersion,
          currentControlMode: conv.controlMode,
        };
      }

      const rawLastAt = conv.lastMessageAt as unknown as
        | { toMillis?: () => number }
        | Date
        | number
        | undefined;
      const prevLastMs =
        typeof rawLastAt === "number"
          ? rawLastAt
          : rawLastAt instanceof Date
          ? rawLastAt.getTime()
          : typeof rawLastAt?.toMillis === "function"
          ? rawLastAt.toMillis()
          : 0;
      const now = new Date(Math.max(Date.now(), prevLastMs + 1));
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
          // La sugerencia tambien cuenta para el tope de 40 por ventana.
          "aiWindow.replies": FieldValue.increment(1),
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

      const safeHandoffReason =
        typeof data.handoffReason === "string" && data.handoffReason.trim().length > 0
          ? data.handoffReason.trim().slice(0, 300)
          : undefined;

      // Clamp client-reported token/latency telemetry to prevent analytics/billing poisoning
      const estimatedCompletionTokens = Math.max(1, Math.ceil(content.length / 4));
      const safePromptTokens =
        typeof data.promptTokens === "number" && Number.isFinite(data.promptTokens)
          ? Math.max(0, Math.min(32_000, Math.floor(data.promptTokens)))
          : undefined;
      const safeCompletionTokens =
        typeof data.completionTokens === "number" && Number.isFinite(data.completionTokens)
          ? Math.max(1, Math.min(8_192, Math.floor(data.completionTokens)))
          : estimatedCompletionTokens;
      const safeTotalTokens =
        safePromptTokens != null
          ? safePromptTokens + safeCompletionTokens
          : safeCompletionTokens;
      const safeLatencyMs =
        typeof data.latencyMs === "number" && Number.isFinite(data.latencyMs)
          ? Math.max(0, Math.min(120_000, Math.floor(data.latencyMs)))
          : undefined;

      const aiMessage: AIMessage = {
        id: msgId,
        conversationId,
        businessId,
        senderId: "business-assistant",
        senderName: assistantDisplayName,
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
          handoffTriggered: shouldEscalate,
          ...(safePromptTokens != null ? { promptTokens: safePromptTokens } : {}),
          completionTokens: safeCompletionTokens,
          totalTokens: safeTotalTokens,
          ...(safeLatencyMs != null ? { latencyMs: safeLatencyMs } : {}),
          ...(safeHandoffReason ? { handoffReason: safeHandoffReason } : {}),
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
        // Suma con increment: nunca reescribe `aiWindow` completo desde un snapshot viejo.
        "aiWindow.replies": FieldValue.increment(1),
      };

      if (shouldEscalate) {
        handoffActivated = true;
        convUpdates.handoffReason =
          safeHandoffReason || "El asistente solicito la intervencion de un especialista humano.";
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
          createdAt: new Date(now.getTime() + 1),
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
      const estimatedCompletion = Math.max(1, Math.ceil(content.length / 4));
      const clampedPrompt =
        typeof data.promptTokens === "number" && Number.isFinite(data.promptTokens)
          ? Math.max(0, Math.min(32_000, Math.floor(data.promptTokens)))
          : undefined;
      const clampedCompletion =
        typeof data.completionTokens === "number" && Number.isFinite(data.completionTokens)
          ? Math.max(1, Math.min(8_192, Math.floor(data.completionTokens)))
          : estimatedCompletion;
      const clampedTotal =
        clampedPrompt != null ? clampedPrompt + clampedCompletion : clampedCompletion;
      const clampedLatency =
        typeof data.latencyMs === "number" && Number.isFinite(data.latencyMs)
          ? Math.max(0, Math.min(120_000, Math.floor(data.latencyMs)))
          : undefined;
      const safeReasonForLog =
        typeof data.handoffReason === "string" && data.handoffReason.trim().length > 0
          ? data.handoffReason.trim().slice(0, 300)
          : "El asistente escalo la conversacion a soporte humano.";

      await Promise.all([
        recordAIUsageMetrics({
          businessId,
          model,
          aiReplyCount: 1,
          toolExecutionCount: toolsUsed.length,
          unansweredCount: handoffActivated ? 1 : 0,
          humanTakeoverCount: handoffActivated ? 1 : 0,
          latencyMs: clampedLatency,
          promptTokens: clampedPrompt,
          completionTokens: clampedCompletion,
          totalTokens: clampedTotal,
        }),
        txResult.modeResult === "DELIVERED_TO_CUSTOMER"
          ? dispatchChatNotification({
              businessId,
              conversationId,
              eventType: "CHAT_AI_RESPONSE",
              title: assistantDisplayName,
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
              body: safeReasonForLog,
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
              metadata: { reason: safeReasonForLog, requestId },
            })
          : Promise.resolve(),
      ]);
    }

    // La ventana se abrio antes de la transaccion; si no se guardo nada nuevo, se libera (y reembolsa)
    // solo cuando esta llamada la abrio y nadie sumo respuestas.
    if (!committedNew && claim.opened) {
      await releaseOpenedWindow(businessId, convRef, windowNow).catch(() => undefined);
    }

    return txResult;
  }
);
