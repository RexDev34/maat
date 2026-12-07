import { onCall } from "firebase-functions/v2/https";
import { CALLABLE_OPTIONS } from "../shared/constants";
import { db, FieldValue } from "../shared/firestore";
import { verifyAuthenticated } from "../security/authorization";
import { failedPreconditionError, invalidArgumentError } from "../shared/errors";

function normalizeDigits(phone: string): string {
  return phone.replace(/[^0-9]/g, "");
}

/**
 * Reconciles a customer's authenticated UID with existing counter customer records
 * and service orders across MAAT businesses using EXCLUSIVELY the Firebase Auth
 * OTP-verified phone number (`request.auth.token.phone_number`).
 * Never trusts client-supplied phone numbers and never overwrites an existing linkedUserId.
 */
export const customersLinkByPhone = onCall(
  CALLABLE_OPTIONS,
  async (request) => {
    const actor = verifyAuthenticated(request);

    // Strictly require OTP-verified phone number from Firebase Auth ID token
    const verifiedPhone =
      typeof request.auth?.token?.phone_number === "string"
        ? request.auth.token.phone_number.trim()
        : "";

    if (!verifiedPhone) {
      failedPreconditionError(
        "Debes verificar tu número telefónico mediante SMS (Firebase Phone Auth) antes de vincular órdenes."
      );
    }

    const digits = normalizeDigits(verifiedPhone);
    if (digits.length < 7) {
      invalidArgumentError("Número telefónico verificado inválido.");
    }

    const candidates = Array.from(
      new Set([verifiedPhone, digits, `+52${digits.slice(-10)}`, digits.slice(-10)].filter(Boolean))
    );

    // Persist verified phone on user profile
    await db
      .collection("users")
      .doc(actor.uid)
      .set(
        {
          phone: verifiedPhone,
          phoneDigits: digits,
          phoneVerified: true,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

    let linkedCustomers = 0;
    let linkedOrders = 0;
    const batch = db.batch();
    const seenPaths = new Set<string>();

    for (const candidate of candidates) {
      const [custSnap, orderSnap] = await Promise.all([
        db.collectionGroup("customers").where("phone", "==", candidate).limit(20).get().catch(() => null),
        db.collectionGroup("serviceOrders").where("customerPhone", "==", candidate).limit(40).get().catch(() => null),
      ]);

      if (custSnap) {
        for (const doc of custSnap.docs) {
          if (seenPaths.has(doc.ref.path)) continue;
          seenPaths.add(doc.ref.path);
          const existingLinkedUid = doc.data().linkedUserId;
          // Only link unclaimed records — never hijack a record already linked to another user
          if (!existingLinkedUid) {
            batch.update(doc.ref, {
              linkedUserId: actor.uid,
              updatedAt: FieldValue.serverTimestamp(),
            });
            linkedCustomers++;
          }
        }
      }

      if (orderSnap) {
        for (const doc of orderSnap.docs) {
          if (seenPaths.has(doc.ref.path)) continue;
          seenPaths.add(doc.ref.path);
          const existingLinkedUid = doc.data().linkedUserId;
          if (!existingLinkedUid) {
            batch.update(doc.ref, {
              linkedUserId: actor.uid,
              updatedAt: FieldValue.serverTimestamp(),
            });
            linkedOrders++;
          }
        }
      }
    }

    if (linkedCustomers > 0 || linkedOrders > 0) {
      await batch.commit();
    }

    return {
      success: true,
      linkedCustomers,
      linkedOrders,
    };
  }
);
