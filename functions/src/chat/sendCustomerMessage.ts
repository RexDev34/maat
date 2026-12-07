import { onCall } from "firebase-functions/v2/https";
import {
  AIConfig,
  AIConversation,
  AIMessage,
  SendCustomerMessageRequest,
  SendCustomerMessageResponse,
} from "../shared/types";
import { CALLABLE_OPTIONS } from "../shared/constants";
import { db, paths } from "../shared/firestore";
import { recordAIUsageMetrics } from "../shared/usage";
import { verifyConversationAccess } from "../security/ownership";
import { enforceRateLimit } from "../security/rateLimits";
import {
  requireNonEmptyString,
  validateMessageContent,
  validateRequestId,
} from "../security/validation";
import { failedPreconditionError } from "../shared/errors";
import { dispatchChatNotification } from "../notifications/fcm";

export const sendCustomerMessage = onCall(
  CALLABLE_OPTIONS,
  async (request): Promise<SendCustomerMessageResponse> => {
    const data = (request.data || {}) as SendCustomerMessageRequest;
    const businessId = requireNonEmptyString(data.businessId, "businessId", 128);
    const conversationId = requireNonEmptyString(data.conversationId, "conversationId", 128);
    const content = validateMessageContent(data.content);
    const requestId = validateRequestId(data.requestId);

    const access = await verifyConversationAccess(request, businessId, conversationId, false);
    await enforceRateLimit({
      businessId,
      actorUid: access.actorUid,
      bucket: "customer_message",
    });

    const convRef = paths.conversation(businessId, conversationId);
    const msgId = `msg_cust_${requestId}`;
    const msgRef = paths.messages(businessId, conversationId).doc(msgId);
    const aiConfigRef = paths.aiConfig(businessId);

    let isNewMessage = false;
    const txResult = await db.runTransaction(async (tx) => {
      const [convSnap, existingMsgSnap, aiConfigSnap] = await Promise.all([
        tx.get(convRef),
        tx.get(msgRef),
        tx.get(aiConfigRef),
      ]);

      const convData = convSnap.data() as AIConversation;
      if (convData.status === "closed") {
        failedPreconditionError("No se pueden enviar mensajes a una conversacion cerrada.");
      }

      const aiConfig = aiConfigSnap.exists ? (aiConfigSnap.data() as AIConfig) : null;
      const aiEnabled = aiConfig ? aiConfig.enabled !== false : true;
      const aiShouldRespond =
        aiEnabled &&
        (convData.controlMode === "AI_ACTIVE" || convData.controlMode === "AI_ASSISTED");

      if (existingMsgSnap.exists) {
        return {
          message: {
            id: existingMsgSnap.id,
            ...(existingMsgSnap.data() as Omit<AIMessage, "id">),
          } as AIMessage,
          conversation: {
            id: conversationId,
            status: convData.status,
            controlMode: convData.controlMode,
            controlVersion: convData.controlVersion,
            aiShouldRespond,
          },
        };
      }

      isNewMessage = true;
      const now = new Date();
      const nextStatus = convData.status === "resolved" ? "open" : convData.status;

      const newMessage: AIMessage = {
        id: msgId,
        conversationId,
        businessId,
        senderId: convData.customerId,
        senderName: convData.customerName || access.actorName,
        senderType: "CUSTOMER",
        content,
        contentType: data.contentType || "text",
        createdAt: now,
        status: "sent",
        metadata: {
          requestId,
          controlVersion: convData.controlVersion,
        },
        replyTo: data.replyTo || null,
        requestId,
      };

      tx.set(msgRef, newMessage);
      tx.update(convRef, {
        status: nextStatus,
        lastMessage: content.slice(0, 240),
        lastMessageAt: now,
        lastMessageSenderType: "CUSTOMER",
        unreadByAdmin: (convData.unreadByAdmin || 0) + 1,
        updatedAt: now,
      });

      return {
        message: newMessage,
        conversation: {
          id: conversationId,
          status: nextStatus,
          controlMode: convData.controlMode,
          controlVersion: convData.controlVersion,
          aiShouldRespond,
        },
      };
    });

    if (isNewMessage) {
      await Promise.all([
        recordAIUsageMetrics({
          businessId,
          customerMessageCount: 1,
        }),
        dispatchChatNotification({
          businessId,
          conversationId,
          eventType: "CHAT_NEW_CUSTOMER_MESSAGE",
          title: `Mensaje de ${access.conversation.customerName || "Cliente"}`,
          body: content,
          targetAudience: access.conversation.assignedAdminId
            ? "ASSIGNED_ADMIN"
            : "BUSINESS_STAFF",
          targetUserId: access.conversation.assignedAdminId,
          customerId: access.conversation.customerId,
        }),
      ]);
    }

    return txResult;
  }
);
