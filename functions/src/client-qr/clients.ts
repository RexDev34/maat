import type { Transaction } from "firebase-admin/firestore";
import { db, FieldValue } from "../shared/firestore";
import {
  isValidToken,
  maskPhone,
  normalizeEmail,
  normalizeShortCode,
  phoneDigits,
  phoneKey,
} from "../shared/client-qr";
import { evaluateLimit } from "../shared/plans";
import { notFoundError, resourceExhaustedError, failedPreconditionError } from "../shared/errors";
import { enforceRateLimit } from "../security/rateLimits";
import { currentUsage } from "../plans/usage";
import { isPlanManaged, limitsOf, loadTenant, tenantIdOf, usageRef, businessRef, type DocData } from "../plans/tenant";

export const INVALID_CODE_MESSAGE = "Código no válido";
const LOOKUPS_PER_MINUTE = 30;
const MAX_INVALID_SHORT_CODES = 5;
const LOCK_MS = 15 * 60_000;

export interface QrInput {
  businessId: string;
  actorUid: string;
  token?: unknown;
  shortCode?: unknown;
  /** Solo para pruebas. */
  now?: number;
}

// ---------------------------------------------------------------- resolucion y limites de frecuencia

const guardRef = (uid: string) => db.collection("rateLimits").doc(`${uid}_client_qr_invalid`);

async function assertNotLocked(uid: string, now: number) {
  const snap = await guardRef(uid).get();
  const lockedUntil = snap.exists ? Number((snap.data() as DocData).lockedUntil || 0) : 0;
  if (lockedUntil > now) {
    resourceExhaustedError("Demasiados códigos incorrectos. Intenta de nuevo en unos minutos.", {
      code: "QR_LOCKED",
      retryAfterMs: lockedUntil - now,
    });
  }
}

async function recordShortCodeResult(uid: string, ok: boolean, now: number) {
  const ref = guardRef(uid);
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const prev = snap.exists ? Number((snap.data() as DocData).consecutiveInvalid || 0) : 0;
    if (ok) {
      if (snap.exists) tx.delete(ref);
      return;
    }
    const count = prev + 1;
    const locked = count >= MAX_INVALID_SHORT_CODES;
    tx.set(ref, {
      actorUid: uid,
      consecutiveInvalid: locked ? 0 : count,
      lockedUntil: locked ? now + LOCK_MS : 0,
      updatedAt: new Date(now),
      expiresAt: new Date(now + 24 * 3600_000),
    });
  });
}

/** Aplica el limite de consultas y resuelve token o codigo corto a `userId`. Error generico si no existe. */
export async function resolveQr(input: QrInput): Promise<string> {
  const now = input.now ?? Date.now();
  await enforceRateLimit({
    businessId: input.businessId,
    actorUid: input.actorUid,
    bucket: "client_qr_lookup",
    maxRequests: LOOKUPS_PER_MINUTE,
    windowMs: 60_000,
  });

  if (typeof input.token === "string" && input.token) {
    if (!isValidToken(input.token)) notFoundError(INVALID_CODE_MESSAGE);
    const snap = await db.doc(`clientQrTokens/${input.token}`).get();
    if (!snap.exists) notFoundError(INVALID_CODE_MESSAGE);
    return String((snap.data() as DocData).userId);
  }

  if (typeof input.shortCode === "string" && input.shortCode) {
    await assertNotLocked(input.actorUid, now);
    const code = normalizeShortCode(input.shortCode);
    const snap = code ? await db.doc(`clientQrShortCodes/${code}`).get() : null;
    if (!snap || !snap.exists) {
      await recordShortCodeResult(input.actorUid, false, now);
      notFoundError(INVALID_CODE_MESSAGE);
    }
    await recordShortCodeResult(input.actorUid, true, now);
    return String((snap.data() as DocData).userId);
  }

  notFoundError(INVALID_CODE_MESSAGE);
}

// ---------------------------------------------------------------- perfil compartido

interface SharedProfile {
  displayName: string;
  photoURL: string | null;
  phone: string | null;
  email: string | null;
}

/** Solo lo que el usuario permite compartir: nombre y foto siempre, telefono (por defecto si) y correo (por defecto no). */
async function loadSharedProfile(uid: string): Promise<SharedProfile> {
  const [userSnap, sharingSnap] = await Promise.all([
    db.doc(`users/${uid}`).get(),
    db.doc(`users/${uid}/clientSettings/sharing`).get(),
  ]);
  if (!userSnap.exists) notFoundError(INVALID_CODE_MESSAGE);
  const u = userSnap.data() as DocData;
  const s = (sharingSnap.data() ?? {}) as DocData;
  const sharePhone = s.sharePhone !== false;
  const shareEmail = s.shareEmail === true;
  const phone = typeof u.phone === "string" && u.phone.trim() ? u.phone.trim() : null;
  const email = normalizeEmail(u.contactEmail) ?? normalizeEmail(u.email);
  return {
    displayName: (typeof u.displayName === "string" && u.displayName.trim()) || "Cliente MAAT",
    photoURL: typeof u.photoURL === "string" && u.photoURL ? u.photoURL : null,
    phone: sharePhone ? phone : null,
    email: shareEmail ? email : null,
  };
}

// ---------------------------------------------------------------- preview

export interface PreviewResult {
  displayName: string;
  photoURL: string | null;
  phoneMasked: string;
  alreadyClient: boolean;
  customerId: string | null;
}

export async function previewClient(input: QrInput): Promise<PreviewResult> {
  const uid = await resolveQr(input);
  const profile = await loadSharedProfile(uid);
  const linked = await db
    .collection(`businesses/${input.businessId}/customers`)
    .where("linkedUserId", "==", uid)
    .limit(1)
    .get();
  return {
    displayName: profile.displayName,
    photoURL: profile.photoURL,
    phoneMasked: maskPhone(profile.phone),
    alreadyClient: !linked.empty,
    customerId: linked.empty ? null : linked.docs[0]!.id,
  };
}

// ---------------------------------------------------------------- alta

export type AddStatus = "created" | "linked" | "existing";
export interface AddResult {
  customerId: string;
  customerName: string;
  status: AddStatus;
}

async function findManualMatch(
  tx: Transaction,
  businessId: string,
  profile: SharedProfile
): Promise<FirebaseFirestore.QueryDocumentSnapshot | null> {
  const col = db.collection(`businesses/${businessId}/customers`);
  const key = phoneKey(profile.phone);
  const email = profile.email;
  const candidates: FirebaseFirestore.QueryDocumentSnapshot[] = [];

  if (key && profile.phone) {
    const digits = phoneDigits(profile.phone);
    const variants = Array.from(new Set([profile.phone, digits, key, `+52${key}`, `52${key}`]));
    const snap = await tx.get(col.where("phone", "in", variants).limit(20));
    candidates.push(...snap.docs.filter((d) => phoneKey(d.data().phone) === key));
  }
  if (email) {
    const variants = Array.from(new Set([email, email.toUpperCase(), email.replace(/^./, (c) => c.toUpperCase())]));
    const snap = await tx.get(col.where("email", "in", variants).limit(20));
    candidates.push(...snap.docs.filter((d) => normalizeEmail(d.data().email) === email));
  }
  return candidates.find((d) => !d.data().linkedUserId) ?? null;
}

export async function addClient(input: QrInput): Promise<AddResult> {
  const uid = await resolveQr(input);
  return addClientForUser({ businessId: input.businessId, uid, now: input.now });
}

/** Alta/vinculo de una cuenta ya resuelta (lo usa tambien el trigger de ventas con `pendingClientQrToken`). */
export async function addClientForUser(p: { businessId: string; uid: string; now?: number }): Promise<AddResult> {
  const uid = p.uid;
  const bid = p.businessId;
  const now = p.now ?? Date.now();

  const profile = await loadSharedProfile(uid);
  const { tenantId, data: tenant } = await loadTenant(bid);
  const bizSnap = await businessRef(bid).get();
  if ((bizSnap.data() as DocData | undefined)?.overLimit === true) {
    failedPreconditionError("Esta sucursal excede el límite de tu plan y está en solo lectura.", {
      code: "BRANCH_OVER_LIMIT",
    });
  }

  const customers = db.collection(`businesses/${bid}/customers`);
  const result = await db.runTransaction(async (tx): Promise<AddResult> => {
    // 1) Lecturas
    const linked = await tx.get(customers.where("linkedUserId", "==", uid).limit(1));
    if (!linked.empty) {
      return { customerId: linked.docs[0]!.id, customerName: String(linked.docs[0]!.data().name ?? ""), status: "existing" };
    }

    const manual = await findManualMatch(tx, bid, profile);
    let quota: { limit: number; used: number; planManaged: boolean } | null = null;
    if (!manual) {
      const usageSnap = await tx.get(usageRef(tenantId));
      const { counters } = currentUsage((usageSnap.data() ?? {}) as DocData, tenant, new Date(now));
      quota = { limit: limitsOf(tenant).crmContacts, used: counters.crmContacts, planManaged: isPlanManaged(tenant) };
    }

    // 2) Decision y escrituras
    if (manual) {
      const d = manual.data();
      const patch: DocData = {
        linkedUserId: uid,
        linkedAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      };
      // Solo completa campos vacios; nunca pisa lo que el negocio ya capturo.
      if (!d.phone && profile.phone) patch.phone = profile.phone;
      if (!d.email && profile.email) patch.email = profile.email;
      if (!d.photoURL && profile.photoURL) patch.photoURL = profile.photoURL;
      tx.update(manual.ref, patch);
      return { customerId: manual.id, customerName: String(d.name ?? profile.displayName), status: "linked" };
    }

    if (quota && quota.planManaged && !evaluateLimit(quota.limit, quota.used).allowed) {
      resourceExhaustedError("Alcanzaste el límite de clientes de tu plan.", {
        code: "PLAN_LIMIT_REACHED",
        limitKey: "crmContacts",
        limit: quota.limit,
        used: quota.used,
      });
    }
    const ref = customers.doc();
    tx.create(ref, {
      name: profile.displayName,
      ...(profile.phone ? { phone: profile.phone } : {}),
      ...(profile.email ? { email: profile.email } : {}),
      ...(profile.photoURL ? { photoURL: profile.photoURL } : {}),
      linkedUserId: uid,
      source: "qr",
      linkedAt: FieldValue.serverTimestamp(),
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    return { customerId: ref.id, customerName: profile.displayName, status: "created" };
  });

  if (result.status !== "existing") {
    const businessName = typeof tenant.name === "string" && tenant.name ? tenant.name : "Un negocio";
    await db.collection(`users/${uid}/notifications`).add({
      title: `${businessName} te agregó como cliente`,
      body: "Ahora tus compras en este negocio aparecerán en tu cuenta.",
      type: "BUSINESS_LINKED",
      isRead: false,
      businessId: tenantId,
      createdAt: FieldValue.serverTimestamp(),
    });
  }
  return result;
}

// ---------------------------------------------------------------- businessLinks y desvinculacion

type LinkSnapshot = { linkedUserId?: unknown } | undefined;

/**
 * Mantiene `users/{uid}/businessLinks/{tenantId}` a partir de los cambios de `linkedUserId` en los
 * clientes (tambien los vinculados por telefono con customers-linkByPhone). Idempotente.
 */
export async function syncBusinessLink(p: {
  businessId: string;
  customerId: string;
  before: LinkSnapshot;
  after: LinkSnapshot;
}): Promise<void> {
  const beforeUid = typeof p.before?.linkedUserId === "string" ? p.before.linkedUserId : null;
  const afterUid = typeof p.after?.linkedUserId === "string" ? p.after.linkedUserId : null;
  if (beforeUid === afterUid) return;

  const { tenantId, data: tenant } = await loadTenant(p.businessId);
  const linkRef = (uid: string) => db.doc(`users/${uid}/businessLinks/${tenantId}`);

  if (beforeUid) {
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(linkRef(beforeUid));
      if (!snap.exists) return;
      const branches = { ...((snap.data() as DocData).branches as Record<string, string> | undefined) };
      if (branches[p.businessId] === p.customerId) delete branches[p.businessId];
      if (Object.keys(branches).length === 0) tx.delete(snap.ref);
      else tx.update(snap.ref, { branches, updatedAt: FieldValue.serverTimestamp() }); // reemplaza el mapa completo
    });
  }
  if (afterUid) {
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(linkRef(afterUid));
      tx.set(
        linkRef(afterUid),
        {
          tenantId,
          businessName: typeof tenant.name === "string" ? tenant.name : "",
          branches: { [p.businessId]: p.customerId },
          ...(snap.exists ? {} : { linkedAt: FieldValue.serverTimestamp() }),
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
    });
  }
}

/**
 * El cliente se desvincula de un negocio: se suelta `linkedUserId` en sus clientes (el cliente, su
 * historial, fiado y ventas se quedan con el negocio) y desaparecen sus compras de ese negocio de
 * "Mis compras". Nunca modifica ventas del negocio.
 */
export async function unlinkBusiness(p: { uid: string; tenantId: string }): Promise<{ unlinkedCustomers: number }> {
  const linkSnap = await db.doc(`users/${p.uid}/businessLinks/${p.tenantId}`).get();
  const branches = (linkSnap.exists ? ((linkSnap.data() as DocData).branches as Record<string, string>) : {}) ?? {};

  let unlinked = 0;
  for (const [bid, customerId] of Object.entries(branches)) {
    if (tenantIdOf(bid, ((await businessRef(bid).get()).data() ?? {}) as DocData) !== p.tenantId) continue;
    const ref = db.doc(`businesses/${bid}/customers/${customerId}`);
    const ok = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists || (snap.data() as DocData).linkedUserId !== p.uid) return false;
      tx.update(ref, {
        linkedUserId: null,
        unlinkedAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      return true;
    });
    if (ok) unlinked++;
  }

  if (linkSnap.exists) await linkSnap.ref.delete();

  // Compras de ese negocio en "Mis compras" (copias del usuario; las ventas del negocio no se tocan).
  for (;;) {
    const purchases = await db
      .collection(`users/${p.uid}/purchases`)
      .where("tenantId", "==", p.tenantId)
      .limit(400)
      .get();
    if (purchases.empty) break;
    const batch = db.batch();
    purchases.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
    if (purchases.size < 400) break;
  }
  return { unlinkedCustomers: unlinked };
}
