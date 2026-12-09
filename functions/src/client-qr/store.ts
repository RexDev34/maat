import { randomBytes } from "node:crypto";
import { db, FieldValue } from "../shared/firestore";
import {
  RandomBytesSource,
  generateShortCode,
  generateToken,
} from "../shared/client-qr";

const MAX_ATTEMPTS = 6;

const nodeRandom: RandomBytesSource = (n) => new Uint8Array(randomBytes(n));

export interface UserQr {
  token: string;
  shortCode: string;
  created: boolean;
}

/**
 * Genera (una sola vez) el QR personal del usuario. Idempotente y seguro ante llamadas simultaneas:
 * todo ocurre en una transaccion que solo escribe si `users/{uid}/clientQr/current` no existe.
 * No toca `users/{uid}` (el cliente lo crea con `setDoc` y lo pisaria).
 */
export async function ensureUserClientQr(
  uid: string,
  random: RandomBytesSource = nodeRandom
): Promise<UserQr> {
  const currentRef = db.doc(`users/${uid}/clientQr/current`);
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const token = generateToken(random);
    const shortCode = generateShortCode(random);
    const result = await db.runTransaction(async (tx) => {
      const [current, codeDoc, tokenDoc] = await Promise.all([
        tx.get(currentRef),
        tx.get(db.doc(`clientQrShortCodes/${shortCode}`)),
        tx.get(db.doc(`clientQrTokens/${token}`)),
      ]);
      if (current.exists) {
        const d = current.data() as { token: string; shortCode: string };
        return { token: d.token, shortCode: d.shortCode, created: false } as UserQr;
      }
      if (codeDoc.exists || tokenDoc.exists) return null; // colision: otro intento
      const createdAt = FieldValue.serverTimestamp();
      tx.create(db.doc(`clientQrTokens/${token}`), { userId: uid, shortCode, createdAt });
      tx.create(db.doc(`clientQrShortCodes/${shortCode}`), { userId: uid, token, createdAt });
      tx.create(currentRef, { token, shortCode, createdAt });
      return { token, shortCode, created: true } as UserQr;
    });
    if (result) return result;
  }
  throw new Error("No se pudo generar un codigo unico.");
}

export interface BusinessQr {
  token: string;
  created: boolean;
}

/** QR de una sucursal (cada `businesses/{bid}` es una sucursal). Devuelve null si el negocio no existe. */
export async function ensureBusinessQr(
  businessId: string,
  random: RandomBytesSource = nodeRandom
): Promise<BusinessQr | null> {
  const businessRef = db.doc(`businesses/${businessId}`);
  const currentRef = db.doc(`businesses/${businessId}/qr/current`);
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const token = generateToken(random);
    const result = await db.runTransaction(async (tx) => {
      const [business, current, tokenDoc] = await Promise.all([
        tx.get(businessRef),
        tx.get(currentRef),
        tx.get(db.doc(`branchQrTokens/${token}`)),
      ]);
      if (!business.exists) return "missing" as const;
      if (current.exists) {
        return { token: (current.data() as { token: string }).token, created: false } as BusinessQr;
      }
      if (tokenDoc.exists) return null;
      const data = business.data() as { tenantId?: string };
      const createdAt = FieldValue.serverTimestamp();
      tx.create(db.doc(`branchQrTokens/${token}`), {
        businessId,
        tenantId: data.tenantId || businessId,
        createdAt,
      });
      tx.create(currentRef, { token, createdAt });
      return { token, created: true } as BusinessQr;
    });
    if (result === "missing") return null;
    if (result) return result;
  }
  throw new Error("No se pudo generar un token unico.");
}
