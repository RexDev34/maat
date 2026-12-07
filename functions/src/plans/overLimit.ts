import type { DocumentReference, QueryDocumentSnapshot } from "firebase-admin/firestore";
import { logger } from "firebase-functions/v2";
import { db, FieldValue, Timestamp } from "../shared/firestore";
import { selectOverLimit, type Entitlements, type LimitedRecord, type NumericLimitKey } from "../shared/plans";
import { branchIdsOf, businessRef, limitsOf, toDate, usageRef, type DocData } from "./tenant";

interface Candidate extends LimitedRecord {
  ref: DocumentReference;
  overLimit: boolean;
}

function candidateOf(doc: QueryDocumentSnapshot, isProtected = false): Candidate {
  const data = doc.data();
  const created = toDate(data.createdAt) ?? toDate(data.joinedAt) ?? new Date(0);
  return {
    id: doc.ref.path,
    ref: doc.ref,
    createdAt: created.getTime(),
    protected: isProtected,
    overLimit: data.overLimit === true,
  };
}

async function applyFlags(candidates: Candidate[], limit: number, reason: NumericLimitKey): Promise<number> {
  const { overLimit } = selectOverLimit(candidates, limit);
  const over = new Set(overLimit);
  const writer = db.bulkWriter();
  let changed = 0;
  for (const c of candidates) {
    const shouldBeOver = over.has(c.id);
    if (shouldBeOver === c.overLimit) continue;
    changed++;
    writer.update(
      c.ref,
      shouldBeOver
        ? { overLimit: true, overLimitReason: reason, overLimitAt: Timestamp.now() }
        : { overLimit: FieldValue.delete(), overLimitReason: FieldValue.delete(), overLimitAt: FieldValue.delete() }
    );
  }
  await writer.close();
  return changed;
}

interface TenantRecords {
  branches: Candidate[];
  catalog: Candidate[];
  customers: Candidate[];
  /** Miembros activos que no son el dueno. */
  members: Candidate[];
}

/** Lee todo lo que cuenta contra los limites del tenant (sin escribir nada). */
async function loadTenantRecords(tenantId: string, ownerId: string, branchIds: string[]): Promise<TenantRecords> {
  const branchDocs = await Promise.all(branchIds.map((id) => businessRef(id).get()));
  const branches: Candidate[] = branchDocs
    .filter((d) => d.exists)
    .map((d) => candidateOf(d as QueryDocumentSnapshot, d.id === tenantId));

  // Catalogo (productos + servicios), clientes y miembros de todas las sucursales
  const catalog: Candidate[] = [];
  const customers: Candidate[] = [];
  for (const bid of branchIds) {
    const [products, services, crm] = await Promise.all([
      businessRef(bid).collection("products").select("createdAt", "overLimit").get(),
      businessRef(bid).collection("services").select("createdAt", "overLimit").get(),
      businessRef(bid).collection("customers").select("createdAt", "overLimit").get(),
    ]);
    products.docs.forEach((d) => catalog.push(candidateOf(d)));
    services.docs.forEach((d) => catalog.push(candidateOf(d)));
    crm.docs.forEach((d) => customers.push(candidateOf(d)));
  }

  const members: Candidate[] = [];
  for (let i = 0; i < branchIds.length; i += 30) {
    const chunk = branchIds.slice(i, i + 30);
    const snap = await db
      .collection("businessMembers")
      .where("businessId", "in", chunk)
      .where("status", "==", "active")
      .get();
    snap.docs.forEach((d) => {
      const data = d.data();
      const isOwner = data.userId === ownerId || String(data.role || "").toUpperCase() === "OWNER";
      if (!isOwner) members.push(candidateOf(d));
    });
  }
  return { branches, catalog, customers, members };
}

/** El dueno cuenta una sola vez, aunque tenga membresia en varias sucursales, y siempre esta protegido. */
function withOwnerSeat(tenantId: string, members: Candidate[]): Candidate[] {
  return [...members, { id: "owner", ref: businessRef(tenantId), createdAt: 0, protected: true, overLimit: false }];
}

export interface OverLimitImpact {
  branches: number;
  catalogItems: number;
  crmContacts: number;
  users: number;
}

/** Cuantos registros quedarian en solo lectura con esos limites. No escribe (usado por la migracion --dry-run). */
export async function previewOverLimit(
  tenantId: string,
  ownerId: string,
  branchIds: string[],
  limits: Entitlements
): Promise<OverLimitImpact> {
  const records = await loadTenantRecords(tenantId, ownerId, branchIds);
  const count = (c: Candidate[], limit: number) => selectOverLimit(c, limit).overLimit.length;
  return {
    branches: count(records.branches, limits.branches),
    catalogItems: count(records.catalog, limits.catalogItems),
    crmContacts: count(records.customers, limits.crmContacts),
    users: count(withOwnerSeat(tenantId, records.members), limits.users),
  };
}

/**
 * Recalcula que registros del tenant quedan en solo lectura segun sus limites actuales y deja los
 * contadores de uso alineados con la realidad. Nunca borra nada. Dueno y sucursal principal protegidos.
 */
export async function reconcileOverLimit(tenantId: string): Promise<Record<string, number>> {
  const rootSnap = await businessRef(tenantId).get();
  if (!rootSnap.exists) return {};
  const tenant = (rootSnap.data() ?? {}) as DocData;
  const limits = limitsOf(tenant);
  const ownerId = typeof tenant.ownerId === "string" ? tenant.ownerId : "";
  const { branches, catalog, customers, members } = await loadTenantRecords(tenantId, ownerId, await branchIdsOf(tenantId));

  const changed = {
    branches: await applyFlags(branches, limits.branches, "branches"),
    catalogItems: await applyFlags(catalog, limits.catalogItems, "catalogItems"),
    crmContacts: await applyFlags(customers, limits.crmContacts, "crmContacts"),
    users: await applyFlags(withOwnerSeat(tenantId, members), limits.users, "users"),
  };

  const openShifts = await Promise.all(
    branches.map((b) => b.ref.collection("cashShifts").where("status", "==", "OPEN").count().get())
  );

  await usageRef(tenantId).set(
    {
      activeDevices: openShifts.reduce((n, snap) => n + snap.data().count, 0),
      tenantId,
      branches: branches.length,
      catalogItems: catalog.length,
      crmContacts: customers.length,
      users: members.length + 1,
      reconciledAt: Timestamp.now(),
    },
    { merge: true }
  );
  logger.info("plans.reconcileOverLimit", { tenantId, changed });
  return changed;
}
