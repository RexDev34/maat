import { onDocumentWritten } from "firebase-functions/v2/firestore";
import { logger } from "firebase-functions/v2";
import { db, Timestamp } from "../shared/firestore";
import { NUMERIC_LIMIT_KEYS, type Entitlements } from "../shared/plans";
import { reconcileOverLimit } from "./overLimit";
import {
  MIRRORED_PLAN_FIELDS,
  computeLimits,
  rootPlanPatch,
  sameValue,
  isRootBusiness,
  planIdOf,
  tenantIdOf,
  usageRef,
  type DocData,
} from "./tenant";

function limitsChanged(before: Entitlements | undefined, after: Entitlements): boolean {
  if (!before) return true;
  return NUMERIC_LIMIT_KEYS.some((k) => before[k] !== after[k]);
}

/** Copia los campos de plan del negocio principal a sus sucursales. */
export async function mirrorPlanToBranches(tenantId: string, root: DocData): Promise<void> {
  const branches = await db.collection("businesses").where("tenantId", "==", tenantId).get();
  const writer = db.bulkWriter();
  for (const doc of branches.docs) {
    if (doc.id === tenantId) continue;
    const mirror: DocData = {};
    for (const f of MIRRORED_PLAN_FIELDS) if (root[f] !== undefined) mirror[f] = root[f];
    writer.set(doc.ref, mirror, { merge: true });
  }
  await writer.close();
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
  { document: "businesses/{bid}" },
  async (event) => {
    const bid = event.params.bid;
    const after = event.data?.after.data() as DocData | undefined;
    const before = event.data?.before.data() as DocData | undefined;
    if (!after) return;
    // Negocio heredado editado antes de la migracion: no lo toques (la migracion decide su plan).
    if (before && !after.planId && !after.tenantId) return;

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
    const rootPatch = rootPlanPatch(bid, after);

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

    const mirrorChanged = MIRRORED_PLAN_FIELDS.some((f) => !sameValue(before?.[f], after[f]));
    const mustReconcile = Boolean(before) && limitsChanged(before?.effectiveLimits as Entitlements | undefined, limits);
    try {
      if (mirrorChanged) await mirrorPlanToBranches(bid, after);
      if (mustReconcile) {
        logger.info("plans.limitsChanged", { tenantId: bid, planId });
        await reconcileOverLimit(bid);
      }
    } catch (error) {
      // Sin reintentos automaticos (costo): el job diario lo repara.
      logger.error("plans.propagationFailed", { tenantId: bid, error: (error as Error).message });
      await event.data!.after.ref.set({ needsOverLimitReconcile: true }, { merge: true });
    }
  }
);
