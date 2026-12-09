import { onSchedule } from "firebase-functions/v2/scheduler";
import * as logger from "firebase-functions/logger";
import { db, FieldValue, Timestamp } from "../shared/firestore";

/**
 * Retira el detalle de las notas de venta vencidas (30 dias). La entrada resumida (negocio, fecha,
 * folio, total) se queda en "Mis compras". Idempotente (`noteExpiresAt` pasa a null) y por lotes.
 * No toca `businesses/*` (las ventas del negocio nunca se borran ni se modifican).
 * El indice `ticketQrTokens` se conserva: es solo un puntero sin datos personales y el personal del
 * negocio puede abrir la venta desde el QR del ticket en cualquier momento.
 */
export async function runRetention(opts: { now?: number; batchSize?: number; maxBatches?: number } = {}) {
  const now = opts.now ?? Date.now();
  const batchSize = opts.batchSize ?? 300;
  const maxBatches = opts.maxBatches ?? 100;
  let notesRetired = 0;

  for (let i = 0; i < maxBatches; i++) {
    const snap = await db
      .collectionGroup("purchases")
      .where("noteExpiresAt", "<=", Timestamp.fromMillis(now))
      .limit(batchSize)
      .get();
    if (snap.empty) break;
    const batch = db.batch();
    for (const doc of snap.docs) {
      batch.update(doc.ref, {
        note: FieldValue.delete(),
        noteExpiresAt: null,
        noteRetiredAt: FieldValue.serverTimestamp(),
      });
    }
    await batch.commit();
    notesRetired += snap.size;
    if (snap.size < batchSize) break;
  }
  return { notesRetired };
}

export const clientQrDailyRetention = onSchedule(
  {
    schedule: "every day 04:00",
    timeZone: "America/Mexico_City",
    region: "us-central1",
    memory: "512MiB",
    maxInstances: 1,
    timeoutSeconds: 540,
  },
  async () => {
    const result = await runRetention();
    logger.info("clientQr.retention", result);
  }
);
