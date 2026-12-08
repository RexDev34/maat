import { onCall } from "firebase-functions/v2/https";
import {
  AIConversation,
  AIMessage,
  SendAdminMessageRequest,
  SendAdminMessageResponse,
} from "../shared/types";
import { CALLABLE_OPTIONS } from "../shared/constants";
import { db, paths } from "../shared/firestore";
import { recordAIUsageMetrics } from "../shared/usage";
import {
  verifyBusinessMember,
  writeAuditEvent,
} from "../security/authorization";
import {
  requireNonEmptyString,
  validateMessageContent,
  validateRequestId,
} from "../security/validation";
import { notFoundError } from "../shared/errors";
import { appendTurns } from "./conversationMemory";
import { dispatchChatNotification } from "../notifications/fcm";

export const sendAdminMessage = onCall(
  CALLABLE_OPTIONS,
  async (request): Promise<SendAdminMessageResponse> => {
    const data = (request.data || {}) as SendAdminMessageRequest;
    const businessId = requireNonEmptyString(data.businessId, "businessId", 128);
    const conversationId = requireNonEmptyString(data.conversationId, "conversationId", 128);
    const content = validateMessageContent(data.content);
    const requestId = validateRequestId(data.requestId);

    const member = await verifyBusinessMember(request, businessId);
    const convRef = paths.conversation(businessId, conversationId);
    const msgId = `msg_admin_${requestId}`;
    const msgRef = paths.messages(businessId, conversationId).doc(msgId);

    let sentNew = false;
    let tookControl = false;
    let customerId = "";

    const result = await db.runTransaction(async (tx): Promise<SendAdminMessageResponse> => {
      const [convSnap, existingMsgSnap] = await Promise.all([
        tx.get(convRef),
        tx.get(msgRef),
      ]);

      if (!convSnap.exists) {
        notFoundError("La conversacion no existe.");
      }

      const conv = convSnap.data() as AIConversation;
      customerId = conv.customerId;

      if (existingMsgSnap.exists) {
        return {
          message: {
            id: existingMsgSnap.id,
            ...(existingMsgSnap.data() as Omit<AIMessage, "id">),
          } as AIMessage,
          controlMode: conv.controlMode,
          controlVersion: conv.controlVersion,
        };
      }

      sentNew = true;
      const now = new Date();
      let nextControlMode = conv.controlMode;
      let nextControlVersion = conv.controlVersion;

      // If admin explicitly requests takeover or sends a direct message while AI_ACTIVE
      if (data.takeControl && conv.controlMode !== "HUMAN_ACTIVE") {
        nextControlMode = "HUMAN_ACTIVE";
        nextControlVersion = conv.controlVersion + 1;
        tookControl = true;
      }

      const adminMessage: AIMessage = {
        id: msgId,
        conversationId,
        businessId,
        senderId: member.uid,
        senderName: member.name || "Administrador",
        senderType: "ADMIN",
        content,
        contentType: data.contentType || "text",
        createdAt: now,
        status: "sent",
        metadata: {
          requestId,
          controlVersion: nextControlVersion,
          approvedByAdminId: data.fromSuggestionRequestId ? member.uid : undefined,
        },
        replyTo: data.replyTo || null,
        requestId,
      };

      tx.set(msgRef, adminMessage);
      tx.update(convRef, {
        status: conv.status === "pending" || conv.status === "resolved" ? "open" : conv.status,
        controlMode: nextControlMode,
        controlVersion: nextControlVersion,
        assignedAdminId: conv.assignedAdminId || member.uid,
        assignedAdminName: conv.assignedAdminName || member.name || "Administrador",
        lastMessage: content.slice(0, 240),
        lastMessagePreview: content.slice(0, 120),
        lastMessageAt: now,
        lastMessageSenderType: "ADMIN",
        unreadByAdmin: 0,
        unreadByCustomer: (conv.unreadByCustomer || 0) + 1,
        recentTurns: appendTurns(
          (conv as unknown as Record<string, unknown>).recentTurns,
          { role: "staff", text: content, at: now.getTime() }
        ),
        pendingSuggestion: null,
        typingByAdminAt: null,
        updatedAt: now,
      });

      return {
        message: adminMessage,
        controlMode: nextControlMode,
        controlVersion: nextControlVersion,
      };
    });

    if (sentNew) {
      await Promise.all([
        recordAIUsageMetrics({
          businessId,
          adminReplyCount: 1,
          humanTakeoverCount: tookControl ? 1 : 0,
        }),
        dispatchChatNotification({
          businessId,
          conversationId,
          eventType: "CHAT_ADMIN_RESPONSE",
          title: `Respuesta de ${member.name || "Soporte"}`,
          body: content,
          targetAudience: "CUSTOMER",
          targetUserId: customerId,
        }),
        writeAuditEvent({
          businessId,
          actorUid: member.uid,
          actorType: "ADMIN",
          action: data.fromSuggestionRequestId
            ? "ADMIN_APPROVED_AI_SUGGESTION"
            : "ADMIN_MESSAGE_SENT",
          conversationId,
          metadata: {
            requestId,
            fromSuggestionRequestId: data.fromSuggestionRequestId || null,
            tookControl,
          },
        }),
      ]);
    }

    return result;
  }
);
