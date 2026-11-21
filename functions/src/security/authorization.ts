import { CallableRequest } from "firebase-functions/v2/https";
import { db, paths } from "../shared/firestore";
import {
  permissionDeniedError,
  requireAuthError,
} from "../shared/errors";
import {
  AuthenticatedActor,
  VerifiedBusinessMember,
} from "../shared/types";

export function verifyAuthenticated(request: CallableRequest<any>): AuthenticatedActor {
  if (!request.auth || !request.auth.uid) {
    requireAuthError();
  }

  return {
    uid: request.auth.uid,
    email: request.auth.token?.email,
    name: request.auth.token?.name || request.auth.token?.email?.split("@")[0] || "Usuario",
    appCheckVerified: Boolean(request.app),
  };
}

/**
 * Verifies that the authenticated user is an active member/staff of the target business.
 * Checks canonical businessMembers/{businessId}_{uid}, businesses/{businessId}.ownerId,
 * businesses/{businessId}/employees/{uid}, and businesses/{businessId}/members/{uid}.
 */
export async function verifyBusinessMember(
  request: CallableRequest<any>,
  businessId: string,
  allowedRoles: Array<"OWNER" | "ADMIN" | "MANAGER" | "CASHIER"> = [
    "OWNER",
    "ADMIN",
    "MANAGER",
    "CASHIER",
  ]
): Promise<VerifiedBusinessMember> {
  const actor = verifyAuthenticated(request);

  if (!businessId || typeof businessId !== "string") {
    permissionDeniedError("Identificador de negocio invalido.");
  }

  const [bizSnap, topMemberSnap, empSnap, subMemberSnap] = await Promise.all([
    paths.business(businessId).get(),
    paths.businessMember(businessId, actor.uid).get(),
    paths.employees(businessId).doc(actor.uid).get(),
    paths.members(businessId).doc(actor.uid).get(),
  ]);

  if (!bizSnap.exists) {
    permissionDeniedError("El negocio solicitado no existe.");
  }

  const bizData = bizSnap.data() || {};
  let resolvedRole: "OWNER" | "ADMIN" | "MANAGER" | "CASHIER" | null = null;
  let isActive = true;
  let permissions: string[] = [];
  let displayName = actor.name;

  if (bizData.ownerId === actor.uid) {
    resolvedRole = "OWNER";
  } else if (topMemberSnap.exists) {
    const data = topMemberSnap.data() || {};
    isActive = data.status === "active";
    resolvedRole = normalizeRole(data.role);
    permissions = Array.isArray(data.permissions) ? data.permissions : [];
    displayName = data.displayName || displayName;
  } else if (empSnap.exists) {
    const data = empSnap.data() || {};
    isActive = data.isActive !== false;
    resolvedRole = normalizeRole(data.role);
    displayName = data.displayName || displayName;
  } else if (subMemberSnap.exists) {
    const data = subMemberSnap.data() || {};
    isActive = data.status !== "inactive" && data.status !== "suspended";
    resolvedRole = normalizeRole(data.role);
    permissions = Array.isArray(data.permissions) ? data.permissions : [];
  }

  if (!resolvedRole || !isActive) {
    permissionDeniedError(
      "Acceso denegado: el usuario no es un miembro activo de este negocio."
    );
  }

  if (!allowedRoles.includes(resolvedRole)) {
    permissionDeniedError(
      `Acceso denegado: el rol ${resolvedRole} no cuenta con privilegios para esta operacion.`
    );
  }

  return {
    ...actor,
    name: displayName,
    businessId,
    role: resolvedRole,
    status: "active",
    permissions,
  };
}

function normalizeRole(rawRole: unknown): "OWNER" | "ADMIN" | "MANAGER" | "CASHIER" | null {
  if (typeof rawRole !== "string") return null;
  const upper = rawRole.toUpperCase();
  if (upper === "OWNER") return "OWNER";
  if (upper === "ADMIN") return "ADMIN";
  if (upper === "MANAGER") return "MANAGER";
  if (upper === "CASHIER" || upper === "STAFF") return "CASHIER";
  return null;
}

export async function writeAuditEvent(params: {
  businessId: string;
  actorUid: string;
  actorType: "CUSTOMER" | "ADMIN" | "SYSTEM";
  action: string;
  conversationId?: string;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  await db
    .collection("businesses")
    .doc(params.businessId)
    .collection("auditLogs")
    .add({
      businessId: params.businessId,
      actorUid: params.actorUid,
      actorType: params.actorType,
      action: params.action,
      conversationId: params.conversationId || null,
      metadata: params.metadata || {},
      createdAt: new Date(),
    });
}
