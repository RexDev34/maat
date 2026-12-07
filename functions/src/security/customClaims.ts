import { getAuth } from "firebase-admin/auth";
import { onDocumentWritten } from "firebase-functions/v2/firestore";
import { onCall } from "firebase-functions/v2/https";
import { db } from "../shared/firestore";
import { CALLABLE_OPTIONS } from "../shared/constants";
import { requireAuthError } from "../shared/errors";

const MAX_TENANT_CLAIMS = 15;
const VALID_ROLES = new Set(["OWNER", "ADMIN", "MANAGER", "CASHIER", "STAFF"]);
// Miembro que excede el limite de usuarios del plan: puede leer y vender, no editar (overLimit).
const READONLY_ROLE = "READONLY";

function normalizeClaimRole(rawRole: unknown): string | null {
  if (typeof rawRole !== "string") return null;
  const upper = rawRole.trim().toUpperCase();
  if (!upper || upper === "SUPER_ADMIN") return null;
  if (VALID_ROLES.has(upper)) return upper;
  return "STAFF";
}

function stableTenantsEqual(
  a: Record<string, string> | undefined,
  b: Record<string, string>
): boolean {
  if (!a || typeof a !== "object") {
    return Object.keys(b).length === 0;
  }
  const aKeys = Object.keys(a).sort();
  const bKeys = Object.keys(b).sort();
  if (aKeys.length !== bKeys.length) return false;
  for (let i = 0; i < aKeys.length; i++) {
    if (aKeys[i] !== bKeys[i] || a[aKeys[i]] !== b[bKeys[i]]) {
      return false;
    }
  }
  return true;
}

/**
 * Rebuilds and persists the compact `tenants` custom claim map (`{ [businessId]: ROLE }`)
 * for a Firebase Auth user. Keeps payload well below Firebase's 1000-byte custom claim limit.
 */
export async function syncUserTenantClaims(
  uid: string,
  options?: { revokeTokens?: boolean }
): Promise<Record<string, string>> {
  if (!uid) return {};

  const auth = getAuth();
  let userRecord;
  try {
    userRecord = await auth.getUser(uid);
  } catch (err) {
    console.warn(`syncUserTenantClaims: user ${uid} not found in Auth`, err);
    return {};
  }

  const [ownedSnap, membersSnap] = await Promise.all([
    db
      .collection("businesses")
      .where("ownerId", "==", uid)
      .select("ownerId")
      .limit(MAX_TENANT_CLAIMS)
      .get(),
    db
      .collection("businessMembers")
      .where("userId", "==", uid)
      .where("status", "==", "active")
      .select("businessId", "role", "overLimit")
      .limit(MAX_TENANT_CLAIMS)
      .get(),
  ]);

  const tenants: Record<string, string> = {};

  for (const docSnap of ownedSnap.docs) {
    if (Object.keys(tenants).length >= MAX_TENANT_CLAIMS) break;
    tenants[docSnap.id] = "OWNER";
  }

  for (const docSnap of membersSnap.docs) {
    const data = docSnap.data();
    const bid = typeof data.businessId === "string" ? data.businessId.trim() : "";
    if (!bid || tenants[bid] === "OWNER") continue;
    if (Object.keys(tenants).length >= MAX_TENANT_CLAIMS) break;
    const role = data.overLimit === true ? READONLY_ROLE : normalizeClaimRole(data.role);
    if (role) {
      tenants[bid] = role;
    }
  }

  const existingClaims = (userRecord.customClaims || {}) as Record<string, unknown>;
  const existingTenants =
    existingClaims.tenants && typeof existingClaims.tenants === "object"
      ? (existingClaims.tenants as Record<string, string>)
      : undefined;

  const claimsChanged = !stableTenantsEqual(existingTenants, tenants);

  if (claimsChanged) {
    const nextClaims: Record<string, unknown> = { ...existingClaims };
    if (Object.keys(tenants).length > 0) {
      nextClaims.tenants = tenants;
    } else {
      delete nextClaims.tenants;
    }
    await auth.setCustomUserClaims(uid, nextClaims);
  }

  if (options?.revokeTokens) {
    await auth.revokeRefreshTokens(uid).catch((err) => {
      console.warn(`syncUserTenantClaims: revokeRefreshTokens failed for ${uid}:`, err);
    });
  }

  return tenants;
}

/**
 * Syncs custom claims whenever a user's businessMembers record is created, updated, or deleted.
 */
export const onBusinessMemberClaimsSync = onDocumentWritten(
  {
    document: "businessMembers/{memberId}",
    region: "us-central1",
  },
  async (event) => {
    const before = event.data?.before?.data();
    const after = event.data?.after?.data();

    const beforeUid = typeof before?.userId === "string" ? before.userId : null;
    const afterUid = typeof after?.userId === "string" ? after.userId : null;
    const uid = afterUid || beforeUid;
    if (!uid) return;

    const beforeRole = normalizeClaimRole(before?.role);
    const afterRole = normalizeClaimRole(after?.role);
    const beforeActive = before?.status === "active";
    const afterActive = after?.status === "active";

    const beforeReadOnly = before?.overLimit === true;
    const afterReadOnly = after?.overLimit === true;

    // Diff-guard: skip if neither membership status, role nor plan read-only flag changed
    if (
      before &&
      after &&
      beforeRole === afterRole &&
      beforeActive === afterActive &&
      beforeReadOnly === afterReadOnly
    ) {
      return;
    }

    const wasRevokedOrDowngraded =
      (beforeActive && !afterActive) ||
      (!after && Boolean(beforeActive)) ||
      (beforeRole !== afterRole && beforeActive) ||
      (!beforeReadOnly && afterReadOnly);

    await syncUserTenantClaims(uid, { revokeTokens: wasRevokedOrDowngraded });
  }
);

/**
 * Syncs custom claims ONLY when a business is created or its ownerId changes.
 * Ignores all regular business profile/settings updates via strict diff-guard.
 */
export const onBusinessOwnerClaimsSync = onDocumentWritten(
  {
    document: "businesses/{businessId}",
    region: "us-central1",
  },
  async (event) => {
    const beforeOwner = event.data?.before?.data()?.ownerId;
    const afterOwner = event.data?.after?.data()?.ownerId;

    if (beforeOwner === afterOwner) {
      return;
    }

    const tasks: Promise<unknown>[] = [];
    if (typeof beforeOwner === "string" && beforeOwner) {
      tasks.push(syncUserTenantClaims(beforeOwner, { revokeTokens: true }));
    }
    if (typeof afterOwner === "string" && afterOwner) {
      tasks.push(syncUserTenantClaims(afterOwner));
    }
    await Promise.all(tasks);
  }
);

/**
 * Callable allowing an authenticated user to hydrate their own `tenants` custom claim
 * on demand (e.g. first sign-in after rollout so Security Rules use the 0-read fast path).
 */
export const authSyncTenantClaims = onCall(CALLABLE_OPTIONS, async (request) => {
  if (!request.auth?.uid) {
    requireAuthError();
  }
  const tenants = await syncUserTenantClaims(request.auth.uid);
  return {
    ok: true,
    tenants,
  };
});
