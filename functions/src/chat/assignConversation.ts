import { onCall } from "firebase-functions/v2/https";
import {
  AIConversation,
  AssignConversationRequest,
  AssignConversationResponse,
} from "../shared/types";
import { CALLABLE_OPTIONS } from "../shared/constants";
import { db, paths } from "../shared/firestore";
import {
  verifyBusinessMember,
  writeAuditEvent,
} from "../security/authorization";
import { requireNonEmptyString } from "../security/validation";
import {
  notFoundError,
  permissionDeniedError,
} from "../shared/errors";
import { dispatchChatNotification } from "../notifications/fcm";

export const assignConversation = onCall(
  CALLABLE_OPTIONS,
  async (request): Promise<AssignConversationResponse> => {
    const data = (request.data || {}) as AssignConversationRequest;
    const businessId = requireNonEmptyString(data.businessId, "businessId", 128);
    const conversationId = requireNonEmptyString(data.conversationId, "conversationId", 128);

    const member = await verifyBusinessMember(request, businessId);
    const targetAdminId =
      typeof data.targetAdminId === "string" && data.targetAdminId.trim().length > 0
        ? data.targetAdminId.trim()
        : null;

    // Assigning to someone else requires OWNER, ADMIN, or MANAGER role
    if (
      targetAdminId &&
      targetAdminId !== member.uid &&
      !["OWNER", "ADMIN", "MANAGER"].includes(member.role)
    ) {
      permissionDeniedError(
        "Se requiere rol de Manager, Admin u Owner para asignar conversaciones a otro miembro."
      );
    }

    const convRef = paths.conversation(businessId, conversationId);
    const assignmentRef = paths.supportAssignments().doc();

    const result = await db.runTransaction(async (tx): Promise<AssignConversationResponse> => {
      const convSnap = await tx.get(convRef);
      if (!convSnap.exists) {
        notFoundError("La conversacion no existe.");
      }

      const conv = convSnap.data() as AIConversation;
      const nextControlVersion = conv.controlVersion + 1;
      const now = new Date();
      const targetAdminName = targetAdminId
        ? data.targetAdminName || (targetAdminId === member.uid ? member.name : "Staff") || "Staff"
        : null;

      tx.update(convRef, {
        assignedAdminId: targetAdminId,
        assignedAdminName: targetAdminName,
        controlVersion: nextControlVersion,
        updatedAt: now,
      });

      if (targetAdminId) {
        tx.set(assignmentRef, {
          id: assignmentRef.id,
          businessId,
          conversationId,
          assignedAdminId: targetAdminId,
          assignedAdminName: targetAdminName,
          assignedByAdminId: member.uid,
          assignedByAdminName: member.name || "Admin",
          status: "active",
          notes: data.notes || "",
          createdAt: now,
          updatedAt: now,
        });
      }

      const sysMsgId = `msg_assign_${nextControlVersion}_${Date.now()}`;
      tx.set(paths.messages(businessId, conversationId).doc(sysMsgId), {
        id: sysMsgId,
        conversationId,
        businessId,
        senderId: member.uid,
        senderName: member.name || "Admin",
        senderType: "SYSTEM",
        content: targetAdminId
          ? `Conversacion asignada a ${targetAdminName}`
          : "Conversacion liberada (sin asignacion)",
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
        assignedAdminId: targetAdminId,
        assignedAdminName: targetAdminName,
        assignmentId: targetAdminId ? assignmentRef.id : undefined,
        controlVersion: nextControlVersion,
      };
    });

    await Promise.all([
      targetAdminId
        ? dispatchChatNotification({
            businessId,
            conversationId,
            eventType: "CHAT_CONVERSATION_ASSIGNED",
            title: "Conversacion asignada",
            body: `Se te asigno una conversacion de soporte (${conversationId}).`,
            targetAudience: "ASSIGNED_ADMIN",
            targetUserId: targetAdminId,
          })
        : Promise.resolve(),
      writeAuditEvent({
        businessId,
        actorUid: member.uid,
        actorType: "ADMIN",
        action: "CONVERSATION_ASSIGNED",
        conversationId,
        metadata: {
          assignedAdminId: targetAdminId,
          assignmentId: result.assignmentId || null,
        },
      }),
    ]);

    return result;
  }
);
