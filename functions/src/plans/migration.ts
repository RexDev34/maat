import type { Firestore, QueryDocumentSnapshot } from "firebase-admin/firestore";
import { Timestamp } from "firebase-admin/firestore";
import {
  TRIAL_DAYS,
  getEffectiveLimits,
  normalizePlanId,
  trialEndsAtFrom,
  type AddOns,
  type LimitOverrides,
  type PlanId,
} from "../shared/plans";
import { previewOverLimit, reconcileOverLimit, type OverLimitImpact } from "./overLimit";
import { branchIdsOf, limitsOf, toDate, type DocData } from "./tenant";

const DAY_MS = 24 * 60 * 60 * 1000;
const PAID_STATUSES = new Set(["active", "trialing", "past_due"]);

export interface MigrationAction {
  businessId: string;
  ownerId: string;
  role: "tenant" | "branch";
  tenantId: string;
  planId: PlanId;
  subscriptionStatus: string;
  startTrial: boolean;
  review?: string;
  /** Solo en --dry-run: registros que quedarian en solo lectura al aplicar el plan. */
  readOnly?: OverLimitImpact;
  /** Solo en --dry-run para pruebas de Pro: registros en solo lectura cuando termine (Free). */
  readOnlyAfterTrial?: OverLimitImpact;
}

export interface MigrationReport {
  actions: MigrationAction[];
  skipped: Array<{ businessId: string; reason: string }>;
  reviews: Array<{ businessId: string; reason: string }>;
}

function hasLiveSubscription(d: DocData): boolean {
  return typeof d.stripeSubscriptionId === "string" &&
    d.stripeSubscriptionId.startsWith("sub_") &&
    PAID_STATUSES.has(String(d.subscriptionStatus ?? "").toLowerCase());
}

function createdMs(doc: QueryDocumentSnapshot): number {
  return toDate(doc.data().createdAt)?.getTime() ?? doc.createTime.toMillis();
}

/**
 * Migracion idempotente al modelo de planes:
 * - Agrupa los negocios de cada dueno: uno es el tenant (respeta un tenantId ya asignado; si no, el que
 *   tenga suscripcion de pago, si no el mas antiguo) y el resto pasan a sucursales.
 * - Negocios con suscripcion propia de pago se quedan como tenant aparte (no se rompe un cobro vigente).
 * - Sin plan pagado -> Free, o prueba de Pro si el tenant tiene menos de 14 dias y la CUENTA del dueno no
 *   uso la prueba (marca users/{uid}.trialUsed).
 * - Nunca borra datos. Lo que exceda queda overLimit (reconcileOverLimit).
 */
export async function migratePlans(
  db: Firestore,
  opts: {
    dryRun: boolean;
    now?: Date;
    /** Bytes que ya ocupa en Storage la carpeta businesses/{bid}/ (lo provee el CLI). */
    measureStorage?: (businessId: string) => Promise<number>;
  }
): Promise<MigrationReport> {
  const now = opts.now ?? new Date();
  const report: MigrationReport = { actions: [], skipped: [], reviews: [] };
  const snap = await db.collection("businesses").get();

  const byOwner = new Map<string, QueryDocumentSnapshot[]>();
  for (const doc of snap.docs) {
    const ownerId = doc.data().ownerId;
    if (typeof ownerId !== "string" || !ownerId) {
      report.skipped.push({ businessId: doc.id, reason: "sin ownerId" });
      continue;
    }
    byOwner.set(ownerId, [...(byOwner.get(ownerId) ?? []), doc]);
  }

  const touchedTenants = new Set<string>();

  for (const [ownerId, docs] of byOwner) {
    docs.sort((a, b) => createdMs(a) - createdMs(b) || a.id.localeCompare(b.id));
    const paid = docs.filter((d) => hasLiveSubscription(d.data()));
    const existingRoot = docs.find((d) => d.data().isMainBranch === true && d.data().tenantId === d.id);
    const mainRoot = existingRoot ?? paid[0] ?? docs[0]!;
    // Cada negocio con su propia suscripcion de pago sigue siendo tenant propio.
    const roots = new Set<string>([mainRoot.id, ...paid.map((d) => d.id)]);
    if (paid.length > 1) {
      for (const d of paid) report.reviews.push({ businessId: d.id, reason: "el dueno tiene varias suscripciones de pago" });
    }

    const ownerRef = db.collection("users").doc(ownerId);
    const owner = (await ownerRef.get()).data() ?? {};
    let trialAvailable = owner.trialUsed !== true;

    for (const doc of docs) {
      const data = doc.data();
      const isRoot = roots.has(doc.id);
      if (!isRoot) {
        report.actions.push({
          businessId: doc.id, ownerId, role: "branch", tenantId: mainRoot.id,
          planId: normalizePlanId(mainRoot.data().planId ?? mainRoot.data().plan),
          subscriptionStatus: "branch", startTrial: false,
        });
        if (!opts.dryRun) {
          await doc.ref.set({ tenantId: mainRoot.id, isMainBranch: false }, { merge: true });
        }
        continue;
      }

      const legacy = normalizePlanId(data.planId ?? data.plan);
      let planId: PlanId = "free";
      let status = "free";
      let startTrial = false;
      let review: string | undefined;

      if (hasLiveSubscription(data)) {
        planId = legacy === "free" ? "pro" : legacy;
        status = String(data.subscriptionStatus).toLowerCase();
        if (legacy === "free") review = "suscripcion de pago con plan free; se asumio pro, el webhook lo corrige";
      } else if (data.subscriptionStatus === "trialing" && toDate(data.trialEndsAt)) {
        // Ya migrado y en prueba: se conserva.
        planId = "pro";
        status = "trialing";
      } else if (legacy !== "free" && String(data.plan ?? "").toUpperCase() !== "TRIAL") {
        // Plan de pago sin suscripcion verificable (asignado a mano o de pruebas): no se degrada solo.
        planId = legacy;
        status = "active";
        review = "plan de pago sin suscripcion de Stripe";
      } else if (trialAvailable && now.getTime() - createdMs(doc) < TRIAL_DAYS * DAY_MS) {
        planId = "pro";
        status = "trialing";
        startTrial = true;
        trialAvailable = false;
      }

      if (review) report.reviews.push({ businessId: doc.id, reason: review });
      const action: MigrationAction = { businessId: doc.id, ownerId, role: "tenant", tenantId: doc.id, planId, subscriptionStatus: status, startTrial, review };
      report.actions.push(action);
      if (opts.dryRun) {
        // Sucursales que quedaran bajo este tenant (aun no escritas).
        const branchIds = [doc.id, ...(doc.id === mainRoot.id ? docs.filter((d) => !roots.has(d.id)).map((d) => d.id) : [])];
        const limits = getEffectiveLimits(planId, data.addOns as AddOns, data.limitOverrides as LimitOverrides);
        action.readOnly = await previewOverLimit(doc.id, ownerId, branchIds, limits);
        if (status === "trialing") {
          action.readOnlyAfterTrial = await previewOverLimit(doc.id, ownerId, branchIds, getEffectiveLimits("free"));
        }
        continue;
      }

      const patch: DocData = {
        tenantId: doc.id,
        isMainBranch: true,
        planId,
        plan: planId.toUpperCase(),
        subscriptionStatus: status,
        addOns: (data.addOns as AddOns | undefined) ?? {},
        effectiveLimits: getEffectiveLimits(planId, data.addOns as AddOns, data.limitOverrides as LimitOverrides),
        planMigratedAt: Timestamp.fromDate(now),
      };
      if (review) patch.migrationReview = review;
      if (startTrial) {
        const endsAt = trialEndsAtFrom(new Date(createdMs(doc)));
        patch.trialEndsAt = Timestamp.fromDate(endsAt);
        patch.trialNoticesSent = [];
        await ownerRef.set(
          { trialUsed: true, trial: { planId: "pro", businessId: doc.id, startedAt: Timestamp.fromMillis(createdMs(doc)), endsAt: Timestamp.fromDate(endsAt) } },
          { merge: true }
        );
      }
      await doc.ref.set(patch, { merge: true });
      touchedTenants.add(doc.id);
    }
  }

  if (!opts.dryRun) {
    for (const tenantId of touchedTenants) {
      await reconcileOverLimit(tenantId);
      if (!opts.measureStorage) continue;
      let bytes = 0;
      for (const bid of await branchIdsOf(tenantId)) bytes += await opts.measureStorage(bid);
      const ref = db.collection("businesses").doc(tenantId);
      const limitMB = limitsOf((await ref.get()).data() as DocData).storageMB;
      await ref.collection("usage").doc("current").set({ storageBytes: bytes }, { merge: true });
      await ref.set({ storageBlocked: limitMB !== -1 && bytes >= limitMB * 1024 * 1024 }, { merge: true });
    }
  }
  return report;
}
