import { onCall } from "firebase-functions/v2/https";
import {
  AIConversation,
  AIMessage,
  CreateConversationRequest,
  CreateConversationResponse,
} from "../shared/types";
import { CALLABLE_OPTIONS } from "../shared/constants";
import { db, paths } from "../shared/firestore";
import { recordAIUsageMetrics } from "../shared/usage";
import {
  verifyAuthenticated,
  verifyBusinessMember,
  writeAuditEvent,
} from "../security/authorization";
import {
  requireNonEmptyString,
  validateMessageContent,
  validateRequestId,
} from "../security/validation";
import { dispatchChatNotification } from "../notifications/fcm";
import { notFoundError, permissionDeniedError } from "../shared/errors";

export const createConversation = onCall(
  CALLABLE_OPTIONS,
  async (request): Promise<CreateConversationResponse> => {
    const actor = verifyAuthenticated(request);
    const data = (request.data || {}) as CreateConversationRequest;

    const businessId = requireNonEmptyString(data.businessId, "businessId", 128);
    const requestId = validateRequestId(data.requestId);
    const customerName = requireNonEmptyString(
      data.customerName || actor.name || "Cliente",
      "customerName",
      120
    );

    const bizSnap = await paths.business(businessId).get();
    if (!bizSnap.exists) {
      notFoundError("El negocio especificado no existe.");
    }

    // If customerId differs from actor.uid, caller must be an active member of the business
    let resolvedCustomerId = actor.uid;
    if (data.customerId && data.customerId !== actor.uid) {
      await verifyBusinessMember(request, businessId);
      resolvedCustomerId = requireNonEmptyString(data.customerId, "customerId", 128);
    }

    const channel =
      data.channel && ["web", "mobile", "storefront"].includes(data.channel)
        ? data.channel
        : "web";

    const initialMessageText =
      typeof data.initialMessage === "string" && data.initialMessage.trim().length > 0
        ? validateMessageContent(data.initialMessage)
        : null;

    const convId = `conv_${requestId}`;
    const convRef = paths.conversation(businessId, convId);
    const callerIsStaff = resolvedCustomerId !== actor.uid;

    let createdNew = false;
    const result = await db.runTransaction(async (tx) => {
      const existingSnap = await tx.get(convRef);
      if (existingSnap.exists) {
        const existingData = existingSnap.data() as Omit<AIConversation, "id">;
        if (existingData.customerId !== actor.uid && !callerIsStaff) {
          permissionDeniedError(
            "El identificador de solicitud ya pertenece a otra conversación."
          );
        }
        return {
          conversation: {
            id: existingSnap.id,
            ...existingData,
          } as AIConversation,
        };
      }

      createdNew = true;
      const now = new Date();
      const conversation: AIConversation = {
        id: convId,
        businessId,
        customerId: resolvedCustomerId,
        customerName,
        customerEmail: data.customerEmail ? String(data.customerEmail).trim() : actor.email || "",
        customerPhone: data.customerPhone ? String(data.customerPhone).trim() : "",
        channel,
        status: "open",
        controlMode: "AI_ACTIVE",
        controlVersion: 1,
        assignedAdminId: null,
        assignedAdminName: null,
        lastMessage: initialMessageText || "Conversacion iniciada",
        lastMessageAt: now,
        lastMessageSenderType: initialMessageText ? "CUSTOMER" : "SYSTEM",
        unreadByAdmin: initialMessageText ? 1 : 0,
        unreadByCustomer: 0,
        handoffReason: null,
        handoffRequestedAt: null,
        pendingSuggestion: null,
        summary: null,
        tags: [],
        createdAt: now,
        updatedAt: now,
      };

      tx.set(convRef, conversation);

      let initialMessageDoc: AIMessage | undefined;
      if (initialMessageText) {
        const msgId = `msg_${requestId}`;
        const msgRef = paths.messages(businessId, convId).doc(msgId);
        initialMessageDoc = {
          id: msgId,
          conversationId: convId,
          businessId,
          senderId: resolvedCustomerId,
          senderName: customerName,
          senderType: "CUSTOMER",
          content: initialMessageText,
          contentType: "text",
          createdAt: now,
          status: "sent",
          metadata: {
            requestId,
            controlVersion: 1,
          },
          replyTo: null,
          requestId,
        };
        tx.set(msgRef, initialMessageDoc);
      }

      return { conversation, initialMessageDoc };
    });

    if (createdNew) {
      await Promise.all([
        recordAIUsageMetrics({
          businessId,
          newConversation: true,
          customerMessageCount: initialMessageText ? 1 : 0,
        }),
        writeAuditEvent({
          businessId,
          actorUid: actor.uid,
          actorType: resolvedCustomerId === actor.uid ? "CUSTOMER" : "ADMIN",
          action: "CONVERSATION_CREATED",
          conversationId: convId,
          metadata: { channel, requestId },
        }),
        initialMessageText
          ? dispatchChatNotification({
              businessId,
              conversationId: convId,
              eventType: "CHAT_NEW_CUSTOMER_MESSAGE",
              title: `Nuevo mensaje de ${customerName}`,
              body: initialMessageText,
              targetAudience: "BUSINESS_STAFF",
              customerId: resolvedCustomerId,
            })
          : Promise.resolve(),
      ]);
    }

    return result;
  }
);
