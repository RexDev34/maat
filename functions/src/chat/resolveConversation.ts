import { onCall } from "firebase-functions/v2/https";
import {
  AIConversation,
  ConversationStatus,
  ResolveConversationRequest,
  ResolveConversationResponse,
} from "../shared/types";
import { CALLABLE_OPTIONS } from "../shared/constants";
import { db, paths } from "../shared/firestore";
import {
  verifyBusinessMember,
  writeAuditEvent,
} from "../security/authorization";
import { requireNonEmptyString } from "../security/validation";
import {
  invalidArgumentError,
  notFoundError,
} from "../shared/errors";
import { dispatchChatNotification } from "../notifications/fcm";

export const resolveConversation = onCall(
  CALLABLE_OPTIONS,
  async (request): Promise<ResolveConversationResponse> => {
    const data = (request.data || {}) as ResolveConversationRequest;
    const businessId = requireNonEmptyString(data.businessId, "businessId", 128);
    const conversationId = requireNonEmptyString(data.conversationId, "conversationId", 128);
    const targetStatus = data.targetStatus as ConversationStatus;

    if (!["open", "pending", "resolved", "closed"].includes(targetStatus)) {
      invalidArgumentError(`Estado de conversacion invalido: ${targetStatus}`);
    }

    const member = await verifyBusinessMember(request, businessId);
    const convRef = paths.conversation(businessId, conversationId);
    let customerId = "";

    const result = await db.runTransaction(async (tx): Promise<ResolveConversationResponse> => {
      const convSnap = await tx.get(convRef);
      if (!convSnap.exists) {
        notFoundError("La conversacion no existe.");
      }

      const conv = convSnap.data() as AIConversation;
      customerId = conv.customerId;
      const now = new Date();
      const nextControlMode = data.returnToAiActive ? "AI_ACTIVE" : conv.controlMode;
      const nextControlVersion = conv.controlVersion + 1;

      const updates: Record<string, unknown> = {
        status: targetStatus,
        controlMode: nextControlMode,
        controlVersion: nextControlVersion,
        unreadByAdmin: 0,
        pendingSuggestion: null,
        updatedAt: now,
      };

      if (typeof data.resolutionSummary === "string" && data.resolutionSummary.trim()) {
        updates.summary = data.resolutionSummary.trim().slice(0, 1000);
      }

      tx.update(convRef, updates);

      const sysMsgId = `msg_status_${nextControlVersion}_${Date.now()}`;
      tx.set(paths.messages(businessId, conversationId).doc(sysMsgId), {
        id: sysMsgId,
        conversationId,
        businessId,
        senderId: member.uid,
        senderName: member.name || "Admin",
        senderType: "SYSTEM",
        content: `Estado de conversacion actualizado a: ${targetStatus.toUpperCase()}`,
        contentType: "system_event",
        createdAt: now,
        status: "sent",
        metadata: {
          controlVersion: nextControlVersion,
        },
        replyTo: null,
        requestId: sysMsgId,
      });

      return {
        conversationId,
        status: targetStatus,
        controlMode: nextControlMode,
        controlVersion: nextControlVersion,
      };
    });

    await Promise.all([
      targetStatus === "resolved" || targetStatus === "closed"
        ? dispatchChatNotification({
            businessId,
            conversationId,
            eventType: "CHAT_CONVERSATION_RESOLVED",
            title: "Conversacion actualizada",
            body: `Tu conversacion fue marcada como ${targetStatus}.`,
            targetAudience: "CUSTOMER",
            targetUserId: customerId,
          })
        : Promise.resolve(),
      writeAuditEvent({
        businessId,
        actorUid: member.uid,
        actorType: "ADMIN",
        action: "CONVERSATION_STATUS_CHANGED",
        conversationId,
        metadata: {
          targetStatus,
          controlMode: result.controlMode,
          controlVersion: result.controlVersion,
        },
      }),
    ]);

    return result;
  }
);
