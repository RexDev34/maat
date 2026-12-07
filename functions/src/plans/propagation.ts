import { onDocumentWritten } from "firebase-functions/v2/firestore";
import { logger } from "firebase-functions/v2";
import { db, Timestamp } from "../shared/firestore";
import { NUMERIC_LIMIT_KEYS, type Entitlements } from "../shared/plans";
import { reconcileOverLimit } from "./overLimit";
import {
  MIRRORED_PLAN_FIELDS,
  computeLimits,
  isRootBusiness,
  planIdOf,
  tenantIdOf,
  usageRef,
  type DocData,
} from "./tenant";

function sameJson(a: unknown, b: unknown): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

function limitsChanged(before: Entitlements | undefined, after: Entitlements): boolean {
  if (!before) return true;
  return NUMERIC_LIMIT_KEYS.some((k) => before[k] !== after[k]);
}

/**
 * Fuente de verdad del plan = negocio principal. Cuando cambia su plan:
 * 1) recalcula `effectiveLimits` (por si quien escribio no lo hizo),
 * 2) crea el documento de uso si falta,
 * 3) replica los campos de plan en cada sucursal,
 * 4) si cambiaron los limites, recalcula registros `overLimit` (nunca borra).
 * Un negocio nuevo sin plan arranca en Free.
 */
export const onBusinessPlanWritten = onDocumentWritten(
  { document: "businesses/{bid}", retry: true },
  async (event) => {
    const bid = event.params.bid;
    const after = event.data?.after.data() as DocData | undefined;
    const before = event.data?.before.data() as DocData | undefined;
    if (!after) return;

    if (!isRootBusiness(bid, after)) {
      // Sucursal nueva o reasignada: copia el plan del principal.
      if (!before || tenantIdOf(bid, before) !== tenantIdOf(bid, after)) {
        const rootSnap = await db.collection("businesses").doc(tenantIdOf(bid, after)).get();
        const root = (rootSnap.data() ?? {}) as DocData;
        const mirror: DocData = {};
        for (const f of MIRRORED_PLAN_FIELDS) if (root[f] !== undefined) mirror[f] = root[f];
        if (Object.keys(mirror).length) await event.data!.after.ref.set(mirror, { merge: true });
      }
      return;
    }

    const planId = planIdOf(after);
    const limits = computeLimits(after);
    const rootPatch: DocData = {};
    if (after.tenantId !== bid) rootPatch.tenantId = bid;
    if (after.isMainBranch !== true) rootPatch.isMainBranch = true;
    if (after.planId !== planId) rootPatch.planId = planId;
    if (after.plan !== planId.toUpperCase()) rootPatch.plan = planId.toUpperCase();
    if (!after.subscriptionStatus) rootPatch.subscriptionStatus = "free";
    if (!sameJson(after.effectiveLimits, limits)) rootPatch.effectiveLimits = limits;

    if (Object.keys(rootPatch).length) {
      // Este set vuelve a disparar el trigger; la segunda pasada ya no tiene cambios.
      await event.data!.after.ref.set(rootPatch, { merge: true });
      return;
    }

    const usage = await usageRef(bid).get();
    if (!usage.exists) {
      await usageRef(bid).set(
        { tenantId: bid, users: 1, branches: 1, catalogItems: 0, crmContacts: 0, activeDevices: 0, createdAt: Timestamp.now() },
        { merge: true }
      );
    }

    const mirrorChanged = MIRRORED_PLAN_FIELDS.some((f) => !sameJson(before?.[f], after[f]));
    if (mirrorChanged) {
      const branches = await db.collection("businesses").where("tenantId", "==", bid).get();
      const writer = db.bulkWriter();
      for (const doc of branches.docs) {
        if (doc.id === bid) continue;
        const mirror: DocData = {};
        for (const f of MIRRORED_PLAN_FIELDS) if (after[f] !== undefined) mirror[f] = after[f];
        writer.set(doc.ref, mirror, { merge: true });
      }
      await writer.close();
    }

    if (limitsChanged(before?.effectiveLimits as Entitlements | undefined, limits) && before) {
      logger.info("plans.limitsChanged", { tenantId: bid, planId });
      await reconcileOverLimit(bid);
    }
  }
);
