import { onCall } from "firebase-functions/v2/https";
import { CALLABLE_OPTIONS } from "../shared/constants";
import { db, FieldValue } from "../shared/firestore";
import { verifyAuthenticated } from "../security/authorization";
import { invalidArgumentError, notFoundError, failedPreconditionError, resourceExhaustedError } from "../shared/errors";
import { evaluateLimit, limitReachedMessage } from "../shared/plans";
import { currentUsage } from "../plans/usage";
import { isPlanManaged, limitsOf, loadTenant, planIdOf, usageRef } from "../plans/tenant";

export interface AcceptInviteRequest {
  code: string;
}

export const acceptInvite = onCall(
  CALLABLE_OPTIONS,
  async (request) => {
    const actor = verifyAuthenticated(request);
    const data = (request.data || {}) as AcceptInviteRequest;

    if (!data.code || typeof data.code !== "string") {
      invalidArgumentError("Se requiere un código de confirmación válido.");
    }

    let searchCode = data.code.trim().toUpperCase();
    const clean = searchCode.replace(/[^A-Z0-9]/g, "");
    if (clean.length === 12 && !searchCode.includes("-")) {
      searchCode = `${clean.substring(0, 4)}-${clean.substring(4, 8)}-${clean.substring(8, 12)}`;
    } else if (clean.length === 6 && !searchCode.includes("-")) {
      searchCode = `${clean.substring(0, 3)}-${clean.substring(3, 6)}`;
    }

    // Query active invite by code
    let invitesSnap = await db
      .collection("invites")
      .where("code", "==", searchCode)
      .where("status", "==", "active")
      .limit(1)
      .get();

    if (invitesSnap.empty && searchCode !== data.code.trim().toUpperCase()) {
      invitesSnap = await db
        .collection("invites")
        .where("code", "==", data.code.trim().toUpperCase())
        .where("status", "==", "active")
        .limit(1)
        .get();
    }

    if (invitesSnap.empty) {
      notFoundError("Este código de confirmación es inválido, ya fue utilizado o ha expirado.");
    }

    const inviteDoc = invitesSnap.docs[0];
    const inviteData = inviteDoc.data();

    // Check expiration
    const expiresAt = inviteData.expiresAt?.toDate?.() || new Date(inviteData.expiresAt);
    if (expiresAt < new Date()) {
      failedPreconditionError("Este código de confirmación ha expirado.");
    }

    const userId = actor.uid;
    const businessId = inviteData.businessId;
    const businessName = inviteData.businessName || "MAAT Business";
    const role = inviteData.role || "CASHIER";

    // Check if user is already an active member of this business
    const canonicalMemberRef = db
      .collection("businessMembers")
      .doc(`${businessId}_${userId}`);
    const existingMemberSnap = await canonicalMemberRef.get();

    if (existingMemberSnap.exists && existingMemberSnap.data()?.status === "active") {
      failedPreconditionError("Ya eres colaborador registrado en este espacio de trabajo.");
    }

    const userRef = db.collection("users").doc(userId);
    const userSnap = await userRef.get();
    const userData = userSnap.data() || {};
    const currentMemberships = userData.memberships || [];

    const isAlreadyMember = currentMemberships.some((m: any) => m.businessId === businessId);
    if (isAlreadyMember) {
      failedPreconditionError("Ya eres colaborador registrado en este espacio de trabajo.");
    }

    // Limite de usuarios del plan y roles permitidos (Starter: solo cajero; Pro+: roles personalizados)
    const { tenantId, data: tenant } = await loadTenant(businessId);
    const limits = limitsOf(tenant);
    if (isPlanManaged(tenant) && !limits.customRoles && String(role).toUpperCase() !== "CASHIER") {
      failedPreconditionError("Tu plan solo permite agregar colaboradores con rol de cajero. Los roles personalizados están disponibles desde Pro.", {
        code: "PLAN_FEATURE_LOCKED",
        feature: "roles.custom",
      });
    }
    const usageSnap = await usageRef(tenantId).get();
    const { counters } = currentUsage(usageSnap.data() ?? {}, tenant, new Date());
    if (isPlanManaged(tenant) && !evaluateLimit(limits.users, Math.max(1, counters.users)).allowed) {
      resourceExhaustedError(limitReachedMessage("users", planIdOf(tenant), limits.users), {
        code: "PLAN_LIMIT_REACHED",
        limitKey: "users",
        limit: limits.users,
      });
    }

    const now = new Date();
    const displayName =
      userData.displayName ||
      actor.name ||
      actor.email?.split("@")[0] ||
      "Colaborador";

    const membershipData = {
      businessId,
      businessName,
      role,
    };

    const batch = db.batch();

    // 1. Add canonical businessMember record
    batch.set(canonicalMemberRef, {
      businessId,
      userId,
      email: actor.email || "",
      displayName,
      phone: userData.phone || "",
      role,
      status: "active",
      joinedAt: now,
      createdAt: now,
      updatedAt: now,
    });

    // 2. Update user doc with memberships and active business
    batch.set(
      userRef,
      {
        email: actor.email || userData.email || "",
        displayName,
        memberships: FieldValue.arrayUnion(membershipData),
        currentBusinessId: businessId,
        updatedAt: now,
      },
      { merge: true }
    );

    // 3. Mark invite as used (strictly single-use)
    batch.update(inviteDoc.ref, {
      status: "used",
      usedBy: userId,
      usedAt: now,
    });

    await batch.commit();

    return {
      success: true,
      businessId,
      businessName,
      role,
    };
  }
);
