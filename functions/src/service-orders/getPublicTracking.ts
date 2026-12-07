import { onCall } from "firebase-functions/v2/https";
import * as crypto from "crypto";
import { CALLABLE_OPTIONS } from "../shared/constants";
import { db, FieldValue } from "../shared/firestore";
import {
  failedPreconditionError,
  invalidArgumentError,
  notFoundError,
  permissionDeniedError,
} from "../shared/errors";
import { verifyAuthenticated, verifyBusinessMember } from "../security/authorization";
import { enforceRateLimit } from "../security/rateLimits";

const SAFE_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
const SAFE_RASTER_SIGNATURE_RE = /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]{20,}$/;
const SAFE_STROKE_SIGNATURE_RE =
  /^stroke:-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?(?:;-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?){4,1999}$/;
const MAX_SIGNATURE_CHARS = 250_000;
const TERMINAL_ORDER_STATUSES = new Set(["ENTREGADO", "CANCELADO", "ABANDONADO"]);
const ALLOWED_STORAGE_HOSTS = new Set([
  "firebasestorage.googleapis.com",
  "storage.googleapis.com",
]);

function timingSafeStringEqual(a: string, b: string): boolean {
  if (!a || !b) return false;
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function isValidSignaturePayload(signature: string): boolean {
  if (!signature || signature.length > MAX_SIGNATURE_CHARS) return false;
  return SAFE_RASTER_SIGNATURE_RE.test(signature) || SAFE_STROKE_SIGNATURE_RE.test(signature);
}

function isValidEvidencePhotoUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return false;
    return ALLOWED_STORAGE_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export interface GetPublicTrackingRequest {
  businessId?: string;
  orderId?: string;
  token?: string;
  folio?: string;
}

function toMillisSafe(val: any): number | null {
  if (!val) return null;
  if (typeof val === "number") return val;
  if (typeof val.toMillis === "function") return val.toMillis();
  if (typeof val === "string") {
    const parsed = Date.parse(val);
    return isNaN(parsed) ? null : parsed;
  }
  return null;
}

function normalizePhone(phone?: string | null): string {
  if (!phone) return "";
  return phone.replace(/[^0-9]/g, "");
}

function formatServiceOrderForMobile(
  orderId: string,
  businessId: string,
  businessName: string,
  orderData: Record<string, any>,
  includeSensitive = false
) {
  const device = orderData.device || {};
  const assetBrand = device.brand || orderData.assetBrand || "";
  const assetModel = device.model || orderData.assetModel || "";
  const asset = `${assetBrand} ${assetModel}`.trim() || device.type || "Dispositivo";

  // Web stores amounts in pesos (e.g. 950.00); Flutter expects integer centavos (95000).
  const isAlreadyCents = orderData.amountUnit === "cents";
  const mult = isAlreadyCents ? 1 : 100;

  const total = Math.round(Number(orderData.totalQuoted ?? orderData.total ?? 0) * mult);
  const paid = Math.round(Number(orderData.amountPaid ?? orderData.paid ?? 0) * mult);
  const balanceDue =
    orderData.balanceDue != null
      ? Math.round(Number(orderData.balanceDue) * mult)
      : Math.max(0, total - paid);

  const receivedAt =
    toMillisSafe(orderData.createdAt) ??
    toMillisSafe(orderData.receivedAt) ??
    Date.now();
  const deliveredAt = toMillisSafe(orderData.deliveredAt);
  const warrantyExpiresAt =
    toMillisSafe(orderData.warrantyEndsAt) ??
    toMillisSafe(orderData.warrantyExpiresAt);

  const rawSteps = Array.isArray(orderData.statusHistory)
    ? orderData.statusHistory
    : Array.isArray(orderData.timeline)
    ? orderData.timeline
    : [];

  const steps = rawSteps.map((s: any) => ({
    status: s.status || s.toStatus || "RECIBIDO",
    at: toMillisSafe(s.at ?? s.timestamp ?? s.changedAt) ?? receivedAt,
  }));

  if (steps.length === 0) {
    steps.push({
      status: orderData.status || "RECIBIDO",
      at: receivedAt,
    });
  }

  const rawAcc = device.accessories ?? orderData.accessories;
  const accessories = Array.isArray(rawAcc)
    ? rawAcc.map(String)
    : typeof rawAcc === "string" && rawAcc.trim()
    ? rawAcc.split(",").map((x: string) => x.trim()).filter(Boolean)
    : [];

  const folio = orderData.folio
    ? typeof orderData.folio === "number"
      ? `OS-${String(orderData.folio).padStart(6, "0")}`
      : String(orderData.folio)
    : `OS-${orderId.slice(-6).toUpperCase()}`;

  return {
    orderId,
    businessId,
    businessName,
    folio,
    status: orderData.status || "RECIBIDO",
    asset,
    assetBrand: assetBrand || asset,
    assetModel,
    // Never expose IMEI/serial or tracking token on unauthenticated public responses
    assetSerial: includeSensitive
      ? device.imeiOrSerial || device.serial || orderData.assetSerial || null
      : null,
    problem:
      device.problemDescription || orderData.problem || orderData.notes || "Revisión y servicio técnico",
    accessories,
    total,
    paid,
    balanceDue,
    currency: orderData.currency || "MXN",
    receivedAt,
    deliveredAt,
    warrantyDays: Number(orderData.warrantyDays || 30),
    warrantyExpiresAt,
    token: includeSensitive ? orderData.publicTrackingToken || "" : "",
    signed: Boolean(orderData.customerSignature || orderData.signedAt),
    signedAt: toMillisSafe(orderData.signedAt),
    signedByUserName: orderData.signedByUserName || null,
    evidencePhotos: Array.isArray(orderData.evidencePhotos) ? orderData.evidencePhotos : [],
    steps,
  };
}

export const serviceOrdersGetPublicTracking = onCall(
  CALLABLE_OPTIONS,
  async (request) => {
    const data = (request.data || {}) as GetPublicTrackingRequest;
    const token = data.token ? String(data.token).trim() : "";
    const folio = data.folio ? String(data.folio).trim().toUpperCase() : "";

    let businessId = data.businessId ? String(data.businessId).trim() : "";
    let orderId = data.orderId ? String(data.orderId).trim() : "";

    // Folio-only lookup is restricted to authenticated order owners or business staff
    // to prevent unauthenticated sequential folio enumeration.
    if (!token && folio) {
      const actor = verifyAuthenticated(request);
      await enforceRateLimit({
        businessId: businessId || "global",
        actorUid: actor.uid,
        bucket: "tracking_lookup",
        maxRequests: 15,
        windowMs: 60_000,
      });

      const snap = await db
        .collectionGroup("serviceOrders")
        .where("folio", "==", folio)
        .limit(5)
        .get();
      if (snap.empty) {
        notFoundError("No se encontró ninguna orden autorizada con ese folio.");
      }

      for (const orderDoc of snap.docs) {
        const candidateBid = orderDoc.ref.parent.parent?.id || "";
        const candidateData = orderDoc.data();
        const isOwner =
          candidateData.customerId === actor.uid || candidateData.linkedUserId === actor.uid;
        let isStaff = false;
        if (!isOwner && candidateBid) {
          try {
            await verifyBusinessMember(request, candidateBid);
            isStaff = true;
          } catch {
            isStaff = false;
          }
        }
        if (isOwner || isStaff) {
          let businessName = "Taller MAAT";
          if (candidateBid) {
            const bizSnap = await db.collection("businesses").doc(candidateBid).get();
            if (bizSnap.exists) businessName = bizSnap.data()?.name || businessName;
          }
          return formatServiceOrderForMobile(orderDoc.id, candidateBid, businessName, candidateData, true);
        }
      }

      notFoundError("No se encontró ninguna orden autorizada con ese folio.");
    }

    if (!token || !SAFE_ID_RE.test(token)) {
      invalidArgumentError("Se requiere un token de seguimiento público válido.");
    }

    // Resolve businessId/orderId via publicTracking/{token}
    if (!businessId || !orderId) {
      const lookupSnap = await db.collection("publicTracking").doc(token).get();
      if (lookupSnap.exists) {
        const lookupData = lookupSnap.data() as { businessId: string; orderId: string };
        businessId = lookupData.businessId;
        orderId = lookupData.orderId;
      } else {
        const groupSnap = await db
          .collectionGroup("serviceOrders")
          .where("publicTrackingToken", "==", token)
          .limit(1)
          .get();
        if (groupSnap.empty) {
          notFoundError("La orden de servicio no fue encontrada o el enlace no es válido.");
        }
        orderId = groupSnap.docs[0].id;
        businessId = groupSnap.docs[0].ref.parent.parent?.id || "";
      }
    }

    if (!SAFE_ID_RE.test(businessId) || !SAFE_ID_RE.test(orderId)) {
      notFoundError("La orden de servicio no fue encontrada o el enlace no es válido.");
    }

    const orderRef = db
      .collection("businesses")
      .doc(businessId)
      .collection("serviceOrders")
      .doc(orderId);
    const orderSnap = await orderRef.get();

    if (!orderSnap.exists) {
      notFoundError("La orden de servicio no fue encontrada o el enlace no es válido.");
    }

    const orderData = orderSnap.data() || {};
    const storedToken =
      typeof orderData.publicTrackingToken === "string" ? orderData.publicTrackingToken.trim() : "";

    // Fail closed if stored token is missing or does not match
    if (!storedToken || !timingSafeStringEqual(storedToken, token)) {
      notFoundError("La orden de servicio no fue encontrada o el enlace no es válido.");
    }

    const callerUid = request.auth?.uid;
    const isOwner = Boolean(
      callerUid && (orderData.customerId === callerUid || orderData.linkedUserId === callerUid)
    );

    let businessName = "Taller MAAT";
    try {
      const bizSnap = await db.collection("businesses").doc(businessId).get();
      if (bizSnap.exists) {
        businessName = bizSnap.data()?.name || businessName;
      }
    } catch {
      // ignore
    }

    return formatServiceOrderForMobile(orderId, businessId, businessName, orderData, isOwner);
  }
);

/**
 * Returns all service orders linked to the authenticated customer strictly by
 * their verified UID or Firebase Auth OTP-verified phone_number claim.
 */
export const serviceOrdersGetMyOrders = onCall(
  CALLABLE_OPTIONS,
  async (request) => {
    const actor = verifyAuthenticated(request);

    // Strictly use OTP-verified phone from Firebase Auth token — NEVER trust client-supplied phone
    const verifiedPhone =
      typeof request.auth?.token?.phone_number === "string"
        ? request.auth.token.phone_number.trim()
        : "";
    const cleanPhone = normalizePhone(verifiedPhone);

    const foundDocs = new Map<string, { orderId: string; businessId: string; data: Record<string, any> }>();

    // 1. Orders directly linked by linkedUserId or customerId
    const [byUidSnap, byCustomerIdSnap] = await Promise.all([
      db
        .collectionGroup("serviceOrders")
        .where("linkedUserId", "==", actor.uid)
        .limit(40)
        .get()
        .catch(() => null),
      db
        .collectionGroup("serviceOrders")
        .where("customerId", "==", actor.uid)
        .limit(40)
        .get()
        .catch(() => null),
    ]);

    if (byUidSnap) {
      for (const doc of byUidSnap.docs) {
        const bid = doc.ref.parent.parent?.id || "";
        if (bid) foundDocs.set(`${bid}_${doc.id}`, { orderId: doc.id, businessId: bid, data: doc.data() });
      }
    }

    if (byCustomerIdSnap) {
      for (const doc of byCustomerIdSnap.docs) {
        const bid = doc.ref.parent.parent?.id || "";
        if (bid) foundDocs.set(`${bid}_${doc.id}`, { orderId: doc.id, businessId: bid, data: doc.data() });
      }
    }

    // 2. Orders matching OTP-verified phone number (only unclaimed or owned by this actor)
    if (cleanPhone.length >= 7) {
      const candidates = Array.from(
        new Set([verifiedPhone, cleanPhone, `+52${cleanPhone.slice(-10)}`, cleanPhone.slice(-10)].filter(Boolean))
      );
      for (const candidate of candidates) {
        const snap = await db
          .collectionGroup("serviceOrders")
          .where("customerPhone", "==", candidate)
          .limit(30)
          .get()
          .catch(() => null);
        if (snap) {
          for (const doc of snap.docs) {
            const d = doc.data();
            if (d.linkedUserId && d.linkedUserId !== actor.uid) continue;
            const bid = doc.ref.parent.parent?.id || "";
            if (bid) foundDocs.set(`${bid}_${doc.id}`, { orderId: doc.id, businessId: bid, data: d });
          }
        }
      }
    }

    // Resolve business names
    const businessIds = Array.from(new Set(Array.from(foundDocs.values()).map((x) => x.businessId)));
    const businessNameMap = new Map<string, string>();
    await Promise.all(
      businessIds.map(async (bid) => {
        const bSnap = await db.collection("businesses").doc(bid).get();
        if (bSnap.exists) {
          businessNameMap.set(bid, String(bSnap.data()?.name || "Taller MAAT"));
        }
      })
    );

    const orders = Array.from(foundDocs.values())
      .map((item) =>
        formatServiceOrderForMobile(
          item.orderId,
          item.businessId,
          businessNameMap.get(item.businessId) || "Taller MAAT",
          item.data,
          true
        )
      )
      .sort((a, b) => b.receivedAt - a.receivedAt);

    return { orders };
  }
);

/**
 * Allows a customer to digitally sign their service order / remission note from Maat Mobile.
 * Enforces fail-closed token verification, strict raster/stroke signature validation,
 * single-use immutability (cannot overwrite existing signatures), and non-terminal order state.
 */
export const serviceOrdersSignOrder = onCall(
  CALLABLE_OPTIONS,
  async (request) => {
    const data = (request.data || {}) as {
      businessId?: string;
      orderId?: string;
      token?: string;
      signatureBase64?: string;
      signerName?: string;
    };

    const businessId = (data.businessId || "").trim();
    const orderId = (data.orderId || "").trim();
    const token = (data.token || "").trim();
    const signatureBase64 = (data.signatureBase64 || "").trim();
    const signerName = (data.signerName || "").trim().slice(0, 120);

    if (!SAFE_ID_RE.test(businessId) || !SAFE_ID_RE.test(orderId)) {
      invalidArgumentError("Se requieren businessId y orderId válidos.");
    }
    if (signerName.length < 2) {
      invalidArgumentError("El nombre del firmante es obligatorio.");
    }
    if (!isValidSignaturePayload(signatureBase64)) {
      invalidArgumentError("Formato de firma digital inválido. Se requiere PNG/JPEG o trazo seguro.");
    }

    const orderRef = db
      .collection("businesses")
      .doc(businessId)
      .collection("serviceOrders")
      .doc(orderId);

    const nowMs = Date.now();

    await db.runTransaction(async (tx) => {
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists) {
        notFoundError("Orden de servicio no encontrada.");
      }

      const orderData = orderSnap.data() || {};
      const callerUid = request.auth?.uid;
      const isOwnerOfOrder = Boolean(
        callerUid && (orderData.customerId === callerUid || orderData.linkedUserId === callerUid)
      );
      const storedToken =
        typeof orderData.publicTrackingToken === "string"
          ? orderData.publicTrackingToken.trim()
          : "";
      const hasValidToken = Boolean(storedToken && token && timingSafeStringEqual(storedToken, token));

      // Fail closed: require either verified owner or exact non-empty tracking token match
      if (!isOwnerOfOrder && !hasValidToken) {
        permissionDeniedError("No autorizado para firmar esta orden.");
      }

      const status = String(orderData.status || "RECIBIDO").toUpperCase();
      if (TERMINAL_ORDER_STATUSES.has(status)) {
        failedPreconditionError("No se puede firmar una orden entregada, cancelada o abandonada.");
      }

      if (orderData.termsAccepted === true || orderData.signedAt) {
        failedPreconditionError("Esta nota de remisión ya fue firmada previamente.");
      }

      const updates: Record<string, any> = {
        customerSignature: signatureBase64,
        signedAt: FieldValue.serverTimestamp(),
        signedByUserName: signerName,
        termsAccepted: true,
        termsAcceptedAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      };

      // Only bind linkedUserId if unclaimed — never overwrite another user's ownership
      if (callerUid && !orderData.linkedUserId) {
        updates.linkedUserId = callerUid;
      }

      tx.update(orderRef, updates);
    });

    return {
      success: true,
      signedAt: nowMs,
      signedByUserName: signerName,
    };
  }
);

/**
 * Allows authenticated business staff to update service order status and attach reception/evidence photos.
 */
export const serviceOrdersUpdateStatus = onCall(
  CALLABLE_OPTIONS,
  async (request) => {
    const data = (request.data || {}) as {
      businessId?: string;
      orderId?: string;
      status?: string;
      notes?: string;
      evidencePhotoUrl?: string;
    };

    const businessId = (data.businessId || "").trim();
    const orderId = (data.orderId || "").trim();
    const newStatus = (data.status || "").trim().toUpperCase();

    if (!SAFE_ID_RE.test(businessId) || !SAFE_ID_RE.test(orderId) || !newStatus) {
      invalidArgumentError("Se requieren businessId, orderId y status válidos.");
    }

    const allowed = ["RECIBIDO", "EN_PROCESO", "LISTO", "ENTREGADO", "CANCELADO", "ABANDONADO"];
    if (!allowed.includes(newStatus)) {
      invalidArgumentError(`Estado inválido: ${newStatus}`);
    }

    if (data.evidencePhotoUrl && !isValidEvidencePhotoUrl(String(data.evidencePhotoUrl).trim())) {
      invalidArgumentError(
        "La URL de evidencia fotográfica debe provenir de Firebase Storage sobre HTTPS."
      );
    }

    const member = await verifyBusinessMember(request, businessId);

    const orderRef = db
      .collection("businesses")
      .doc(businessId)
      .collection("serviceOrders")
      .doc(orderId);
    const orderSnap = await orderRef.get();

    if (!orderSnap.exists) {
      notFoundError("Orden de servicio no encontrada.");
    }

    const orderData = orderSnap.data() || {};
    const nowMs = Date.now();
    const safeNotes = typeof data.notes === "string" ? data.notes.trim().slice(0, 1000) : "";

    const updates: Record<string, any> = {
      status: newStatus,
      updatedBy: member.uid,
      updatedAt: FieldValue.serverTimestamp(),
      statusHistory: FieldValue.arrayUnion({
        status: newStatus,
        at: nowMs,
        by: member.uid,
        notes: safeNotes,
      }),
    };

    if (safeNotes) {
      updates.statusNotes = safeNotes;
    }
    if (newStatus === "LISTO") {
      updates.readyAt = FieldValue.serverTimestamp();
    }
    if (newStatus === "ENTREGADO") {
      updates.deliveredAt = FieldValue.serverTimestamp();
      const warrantyDays = Number(orderData.warrantyDays || 30);
      updates.warrantyEndsAt = new Date(nowMs + warrantyDays * 86400000);
    }
    if (data.evidencePhotoUrl) {
      updates.evidencePhotos = FieldValue.arrayUnion(String(data.evidencePhotoUrl).trim());
    }

    await orderRef.update(updates);

    return {
      success: true,
      orderId,
      status: newStatus,
    };
  }
);
