import { db, FieldValue, Timestamp } from "../shared/firestore";
import { NOTE_RETENTION_DAYS, isValidToken } from "../shared/client-qr";
import { loadTenant, type DocData } from "../plans/tenant";
import { addClientForUser } from "./clients";

const DAY_MS = 86_400_000;

export type PurchaseStatus = "COMPLETED" | "CANCELLED" | "REFUNDED";

export function normalizeStatus(raw: unknown): PurchaseStatus {
  const s = typeof raw === "string" ? raw.toUpperCase() : "";
  if (s === "CANCELLED" || s === "CANCELED" || s === "CANCELADA") return "CANCELLED";
  if (s === "REFUNDED" || s === "DEVUELTA") return "REFUNDED";
  return "COMPLETED";
}

function toMillis(v: unknown, fallback: number): number {
  const t = v as { toMillis?: () => number } | undefined;
  return t && typeof t.toMillis === "function" ? t.toMillis() : fallback;
}

/** Nota de venta para el cliente: sin costos, sin cajero y sin datos de otras personas. */
function buildNote(sale: DocData) {
  const items = Array.isArray(sale.items) ? sale.items : [];
  return {
    items: items.map((i: DocData) => ({
      name: String(i.name ?? ""),
      quantity: Number(i.quantity ?? 0),
      price: Number(i.price ?? 0),
      total: Number(i.total ?? 0),
      isService: i.isService === true,
    })),
    subtotal: Number(sale.subtotal ?? 0),
    discount: Number(sale.discount ?? 0),
    tax: Number(sale.tax ?? 0),
    total: Number(sale.total ?? 0),
    paymentMethod: String(sale.paymentMethod ?? ""),
  };
}

export interface SaleChange {
  businessId: string;
  saleId: string;
  before: DocData | undefined;
  after: DocData | undefined;
  now?: number;
}

/**
 * Procesa una venta escrita en `businesses/{bid}/sales`. Idempotente: reintentos y reprocesos no duplican.
 * NUNCA modifica importes, folio, forma de pago ni estado de la venta.
 */
export async function processSaleWritten(p: SaleChange): Promise<void> {
  if (!p.after) return;
  if (!p.before) return processNewSale(p, p.after);
  if (normalizeStatus(p.before.status) !== normalizeStatus(p.after.status)) return syncPurchaseStatus(p, p.after);
}

async function linkedUidOf(bid: string, customerId: unknown): Promise<string | null> {
  if (typeof customerId !== "string" || !customerId) return null;
  const snap = await db.doc(`businesses/${bid}/customers/${customerId}`).get();
  const uid = snap.exists ? (snap.data() as DocData).linkedUserId : null;
  return typeof uid === "string" && uid ? uid : null;
}

async function processNewSale(p: SaleChange, sale: DocData): Promise<void> {
  const bid = p.businessId;
  const now = p.now ?? Date.now();
  const saleRef = db.doc(`businesses/${bid}/sales/${p.saleId}`);
  const { tenantId, data: tenant } = await loadTenant(bid);

  // 1) Indice del ticket: permite abrir la venta desde el QR (sin datos personales).
  if (isValidToken(sale.ticketToken)) {
    try {
      await db.doc(`ticketQrTokens/${sale.ticketToken}`).create({
        businessId: bid,
        tenantId,
        saleId: p.saleId,
        createdAt: FieldValue.serverTimestamp(),
      });
    } catch (err) {
      if ((err as { code?: number }).code !== 6) throw err; // 6 = ya existe (reintento)
    }
  }

  // 2) Cliente escaneado sin internet: se resuelve al sincronizar. Nunca bloquea ni cambia la venta.
  let customerId = typeof sale.customerId === "string" && sale.customerId ? sale.customerId : null;
  if (sale.pendingClientQrToken !== undefined) {
    const patch: DocData = { pendingClientQrToken: FieldValue.delete() };
    if (!customerId) {
      const status = await resolvePending(bid, sale.pendingClientQrToken, now);
      patch.clientQrStatus = status.status;
      if (status.customerId) {
        customerId = status.customerId;
        patch.customerId = status.customerId;
        patch.customerName = status.customerName;
      }
    }
    await saleRef.update(patch);
  }

  // 3) Historial del cliente con cuenta.
  const uid = await linkedUidOf(bid, customerId);
  if (!uid) return;
  const createdMs = toMillis(sale.createdAt, now);
  const branchData = (await db.doc(`businesses/${bid}`).get()).data() as DocData | undefined;
  const branchName = typeof branchData?.name === "string" ? branchData.name : "";
  const ref = db.doc(`users/${uid}/purchases/${bid}_${p.saleId}`);
  await db.runTransaction(async (tx) => {
    if ((await tx.get(ref)).exists) return; // no restaura una nota ya retirada
    tx.create(ref, {
      tenantId,
      businessId: bid,
      saleId: p.saleId,
      businessName: typeof tenant.name === "string" ? tenant.name : "",
      branchName,
      folio: Number(sale.folio ?? 0),
      date: Timestamp.fromMillis(createdMs),
      total: Number(sale.total ?? 0),
      ticketToken: isValidToken(sale.ticketToken) ? sale.ticketToken : null,
      status: normalizeStatus(sale.status),
      note: buildNote(sale),
      noteExpiresAt: Timestamp.fromMillis(createdMs + NOTE_RETENTION_DAYS * DAY_MS),
      createdAt: FieldValue.serverTimestamp(),
    });
  });
}

async function resolvePending(
  bid: string,
  token: unknown,
  now: number
): Promise<{ status: "linked" | "invalid" | "limit" | "error"; customerId?: string; customerName?: string }> {
  try {
    if (!isValidToken(token)) return { status: "invalid" };
    const tokenSnap = await db.doc(`clientQrTokens/${token}`).get();
    if (!tokenSnap.exists) return { status: "invalid" };
    const uid = String((tokenSnap.data() as DocData).userId);
    const r = await addClientForUser({ businessId: bid, uid, now });
    const customer = await db.doc(`businesses/${bid}/customers/${r.customerId}`).get();
    return { status: "linked", customerId: r.customerId, customerName: String((customer.data() as DocData)?.name ?? "") };
  } catch (err) {
    const details = (err as { details?: { code?: string } }).details;
    return { status: details?.code === "PLAN_LIMIT_REACHED" ? "limit" : "error" };
  }
}

async function syncPurchaseStatus(p: SaleChange, sale: DocData): Promise<void> {
  const uid = await linkedUidOf(p.businessId, sale.customerId);
  if (!uid) return;
  const ref = db.doc(`users/${uid}/purchases/${p.businessId}_${p.saleId}`);
  const status = normalizeStatus(sale.status);
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (snap.exists && (snap.data() as DocData).status !== status) {
      tx.update(ref, { status, updatedAt: FieldValue.serverTimestamp() });
    }
  });
}
