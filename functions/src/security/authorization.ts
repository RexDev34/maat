import { CallableRequest } from "firebase-functions/v2/https";
import { db, paths } from "../shared/firestore";
import { getServerCached } from "../shared/cache";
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
 * Verifies that the authenticated caller has platform-level SUPER_ADMIN privileges
 * via Firebase Auth custom claims (superAdmin === true || role === "SUPER_ADMIN")
 * or an active server-managed document in superAdmins/{uid}.
 */
export async function verifySuperAdmin(
  request: CallableRequest<any>
): Promise<AuthenticatedActor> {
  const actor = verifyAuthenticated(request);
  const claims = (request.auth?.token || {}) as Record<string, unknown>;

  if (
    claims.superAdmin === true ||
    String(claims.role || "").toUpperCase() === "SUPER_ADMIN"
  ) {
    return actor;
  }

  const superAdminSnap = await db.collection("superAdmins").doc(actor.uid).get();
  if (superAdminSnap.exists && superAdminSnap.data()?.active !== false) {
    return actor;
  }

  permissionDeniedError(
    "Acceso restringido: esta seccion requiere privilegios de Super Administrador (SUPER_ADMIN)."
  );
}

/**
 * Verifies that the authenticated user is an active member/staff of the target business.
 * Checks businesses/{businessId}.ownerId and canonical businessMembers/{businessId}_{uid}.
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

  const tokenClaims = (request.auth?.token || {}) as Record<string, unknown>;
  const tenantsClaim =
    tokenClaims.tenants && typeof tokenClaims.tenants === "object"
      ? (tokenClaims.tenants as Record<string, unknown>)
      : null;
  const claimedRole = tenantsClaim ? normalizeRole(tenantsClaim[businessId]) : null;

  const bizDataCached = await getServerCached<Record<string, any> | null>(
    `biz_auth_meta:${businessId}`,
    async () => {
      const snap = await paths.business(businessId).get();
      return snap.exists ? snap.data() || {} : null;
    },
    2 * 60_000
  );

  if (!bizDataCached) {
    permissionDeniedError("El negocio solicitado no existe.");
  }

  const bizData = bizDataCached;
  let resolvedRole: "OWNER" | "ADMIN" | "MANAGER" | "CASHIER" | null = null;
  let isActive = true;
  let permissions: string[] = [];
  let displayName = actor.name;

  if (bizData.ownerId === actor.uid) {
    resolvedRole = "OWNER";
  } else if (claimedRole) {
    // Zero-read fast path via Firebase Auth Custom Claims (revoked members have tokens revoked)
    resolvedRole = claimedRole;
  } else {
    const topMemberSnap = await paths.businessMember(businessId, actor.uid).get();
    if (topMemberSnap.exists) {
      const data = topMemberSnap.data() || {};
      isActive = data.status === "active";
      resolvedRole = normalizeRole(data.role);
      permissions = Array.isArray(data.permissions) ? data.permissions : [];
      displayName = data.displayName || displayName;
    }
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
    businessData: bizData,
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
