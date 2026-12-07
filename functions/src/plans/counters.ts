import { onDocumentCreated, onDocumentDeleted, onDocumentWritten } from "firebase-functions/v2/firestore";
import { onObjectDeleted, onObjectFinalized } from "firebase-functions/v2/storage";
import { logger } from "firebase-functions/v2";
import { db, Timestamp } from "../shared/firestore";
import { adjustUsage, markOverLimit, type UsageCounter } from "./usage";
import { USAGE_COUNTERS } from "./usage";
import { businessRef, isPlanManaged, limitsOf, loadTenant, tenantIdOf, usageRef, type DocData } from "./tenant";

/**
 * Contadores de uso por tenant. Las reglas de Firestore bloquean el registro N+1 en el caso normal;
 * estos triggers mantienen los contadores y, si dos altas simultaneas rebasan el limite, marcan la
 * mas reciente como `overLimit` (solo lectura). Nunca se borra nada.
 *
 * Ventas y cobros NO tienen trigger de limites (principio no negociable).
 */

async function countCreate(bid: string, counter: UsageCounter, ref: FirebaseFirestore.DocumentReference) {
  const result = await adjustUsage(bid, counter, 1);
  if (result.exceeded) {
    await markOverLimit(ref, USAGE_COUNTERS[counter]);
    logger.warn("plans.overLimitOnCreate", { bid, counter, value: result.value, limit: result.limit });
  }
}

// Catalogo = productos + servicios
export const plansOnProductCreated = onDocumentCreated("businesses/{bid}/products/{id}", (event) =>
  event.data ? countCreate(event.params.bid, "catalogItems", event.data.ref) : undefined
);
export const plansOnProductDeleted = onDocumentDeleted("businesses/{bid}/products/{id}", (event) =>
  adjustUsage(event.params.bid, "catalogItems", -1).then(() => undefined)
);
export const plansOnServiceCreated = onDocumentCreated("businesses/{bid}/services/{id}", (event) =>
  event.data ? countCreate(event.params.bid, "catalogItems", event.data.ref) : undefined
);
export const plansOnServiceDeleted = onDocumentDeleted("businesses/{bid}/services/{id}", (event) =>
  adjustUsage(event.params.bid, "catalogItems", -1).then(() => undefined)
);

// CRM
export const plansOnCustomerCreated = onDocumentCreated("businesses/{bid}/customers/{id}", (event) =>
  event.data ? countCreate(event.params.bid, "crmContacts", event.data.ref) : undefined
);
export const plansOnCustomerDeleted = onDocumentDeleted("businesses/{bid}/customers/{id}", (event) =>
  adjustUsage(event.params.bid, "crmContacts", -1).then(() => undefined)
);

// Ordenes de servicio del periodo (no se descuentan al borrar: el limite es de altas por mes)
export const plansOnServiceOrderCreated = onDocumentCreated("businesses/{bid}/serviceOrders/{id}", (event) =>
  adjustUsage(event.params.bid, "serviceOrders", 1).then(() => undefined)
);

// Cajas abiertas = dispositivos activos
const isOpenShift = (data: DocData | undefined) => String(data?.status ?? "").toUpperCase() === "OPEN";
export const plansOnCashShiftWritten = onDocumentWritten("businesses/{bid}/cashShifts/{id}", async (event) => {
  const before = isOpenShift(event.data?.before.data());
  const after = isOpenShift(event.data?.after.data());
  if (before === after) return;
  await adjustUsage(event.params.bid, "activeDevices", after ? 1 : -1);
});

// Usuarios: dueno + membresias activas no-dueno
async function isCountedMember(data: DocData | undefined): Promise<boolean> {
  if (!data || data.status !== "active" || typeof data.businessId !== "string") return false;
  if (String(data.role ?? "").toUpperCase() === "OWNER") return false;
  const { data: tenant } = await loadTenant(data.businessId);
  return data.userId !== tenant.ownerId;
}

export const plansOnMemberWritten = onDocumentWritten("businessMembers/{memberId}", async (event) => {
  const beforeData = event.data?.before.data() as DocData | undefined;
  const afterData = event.data?.after.data() as DocData | undefined;
  const [before, after] = await Promise.all([isCountedMember(beforeData), isCountedMember(afterData)]);
  if (before === after) return;
  // Mover un colaborador entre sucursales (baja + alta en un mismo lote) no cambia el total de usuarios.
  if (after && !beforeData && afterData?.transferredFrom) return;
  if (!after && !afterData && beforeData) {
    const moved = await db
      .collection("businessMembers")
      .where("userId", "==", beforeData.userId)
      .where("transferredFrom", "==", beforeData.businessId)
      .limit(1)
      .get();
    if (!moved.empty) return;
  }
  const bid = String((afterData ?? beforeData)?.businessId);
  const result = await adjustUsage(bid, "users", after ? 1 : -1);
  if (after && result.exceeded && event.data?.after.exists) {
    await markOverLimit(event.data.after.ref, "users");
  }
});

// Sucursales
export const plansOnBusinessCreated = onDocumentCreated("businesses/{bid}", async (event) => {
  const data = event.data?.data() as DocData | undefined;
  const bid = event.params.bid;
  const tenantId = tenantIdOf(bid, data);
  if (tenantId === bid || !event.data) return;
  const result = await adjustUsage(bid, "branches", 1);
  if (result.exceeded) await markOverLimit(event.data.ref, "branches");
});

export const plansOnBusinessDeleted = onDocumentDeleted("businesses/{bid}", async (event) => {
  const data = event.data?.data() as DocData | undefined;
  const bid = event.params.bid;
  const tenantId = tenantIdOf(bid, data);
  if (tenantId === bid) return;
  await adjustUsage(tenantId, "branches", -1);
});

// Almacenamiento (Storage): bytes por tenant y bandera storageBlocked en cada sucursal
const STORAGE_PATH_RE = /^businesses\/([A-Za-z0-9_-]{1,128})\//;

async function adjustStorage(objectName: string | undefined, sizeDelta: number) {
  const match = objectName ? STORAGE_PATH_RE.exec(objectName) : null;
  if (!match || !sizeDelta) return;
  const bid = match[1]!;
  const { tenantId, data: tenant } = await loadTenant(bid);
  const ref = usageRef(tenantId);
  const used = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const current = Number(snap.data()?.storageBytes) || 0;
    const next = Math.max(0, current + sizeDelta);
    tx.set(ref, { storageBytes: next, tenantId, updatedAt: Timestamp.now() }, { merge: true });
    return next;
  });
  const limitMB = limitsOf(tenant).storageMB;
  const blocked = isPlanManaged(tenant) && limitMB !== -1 && used >= limitMB * 1024 * 1024;
  if (Boolean(tenant.storageBlocked) !== blocked) {
    // El trigger de propagacion replica storageBlocked a las sucursales.
    await businessRef(tenantId).set({ storageBlocked: blocked }, { merge: true });
  }
}

// Un trigger de Storage debe vivir en la misma region que el bucket (el de produccion esta en us-east1).
const STORAGE_TRIGGER_OPTIONS = { region: "us-east1" };

export const plansOnStorageFinalized = onObjectFinalized(STORAGE_TRIGGER_OPTIONS, (event) =>
  adjustStorage(event.data.name, Number(event.data.size) || 0)
);
export const plansOnStorageDeleted = onObjectDeleted(STORAGE_TRIGGER_OPTIONS, (event) =>
  adjustStorage(event.data.name, -(Number(event.data.size) || 0))
);
