import { CallableRequest } from "firebase-functions/v2/https";
import { AIConversation } from "../shared/types";
import { paths } from "../shared/firestore";
import {
  notFoundError,
  permissionDeniedError,
} from "../shared/errors";
import {
  verifyAuthenticated,
  verifyBusinessMember,
} from "./authorization";

/**
 * Verifies that the caller either owns the conversation as its customerId
 * or is an active member of the business that owns the conversation.
 */
export async function verifyConversationAccess(
  request: CallableRequest<any>,
  businessId: string,
  conversationId: string,
  requireAdmin = false
): Promise<{
  actorUid: string;
  actorName: string;
  isBusinessStaff: boolean;
  staffRole?: "OWNER" | "ADMIN" | "MANAGER" | "CASHIER";
  conversation: AIConversation;
}> {
  const actor = verifyAuthenticated(request);
  const convRef = paths.conversation(businessId, conversationId);
  const convSnap = await convRef.get();

  if (!convSnap.exists) {
    notFoundError("La conversacion solicitada no existe.");
  }

  const conversation = {
    id: convSnap.id,
    ...(convSnap.data() as Omit<AIConversation, "id">),
  } as AIConversation;

  if (conversation.businessId !== businessId) {
    permissionDeniedError("Inconsistencia de aislamiento multi-tenant en la conversacion.");
  }

  if (requireAdmin) {
    const member = await verifyBusinessMember(request, businessId);
    return {
      actorUid: member.uid,
      actorName: member.name || "Admin",
      isBusinessStaff: true,
      staffRole: member.role,
      conversation,
    };
  }

  // If the caller is the conversation's customer
  if (conversation.customerId === actor.uid) {
    return {
      actorUid: actor.uid,
      actorName: conversation.customerName || actor.name || "Cliente",
      isBusinessStaff: false,
      conversation,
    };
  }

  // Otherwise, the caller must be an active member of the business
  const member = await verifyBusinessMember(request, businessId);
  return {
    actorUid: member.uid,
    actorName: member.name || "Staff",
    isBusinessStaff: true,
    staffRole: member.role,
    conversation,
  };
}
