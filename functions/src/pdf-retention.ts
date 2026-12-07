import { onSchedule } from "firebase-functions/v2/scheduler";
import { getFirestore, FieldValue, DocumentReference } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import type { ServiceOrder, ServiceOrderStatus } from "./shared/types";

/**
 * Determina si un PDF de orden de servicio debe ser eliminado según la política de retención.
 */
function shouldRetainPdf(params: {
  orderStatus: ServiceOrderStatus;
  balanceDue: number;
  pdfCreatedAt: Date;
  now?: Date;
  retentionDays?: number;
}): { shouldDelete: boolean; extendReason?: string } {
  const {
    orderStatus,
    balanceDue,
    pdfCreatedAt,
    now = new Date(),
    retentionDays = 30,
  } = params;

  const msInDay = 24 * 60 * 60 * 1000;
  const ageInDays = (now.getTime() - pdfCreatedAt.getTime()) / msInDay;

  if (ageInDays <= retentionDays) {
    return { shouldDelete: false };
  }

  if (orderStatus !== "ENTREGADO" && orderStatus !== "CANCELADO") {
    return {
      shouldDelete: false,
      extendReason: "Plazo extendido: La orden de servicio aún se encuentra abierta.",
    };
  }

  if (balanceDue > 0) {
    return {
      shouldDelete: false,
      extendReason: "Plazo extendido: La orden de servicio aún presenta saldo pendiente.",
    };
  }

  return { shouldDelete: true };
}

/**
 * Tarea automática programada cada 72 horas para verificar la política de retención de PDFs.
 * Regla:
 * - Si la orden sigue abierta o tiene saldo pendiente: extiende el plazo.
 * - Si está cerrada y liquidada tras 30 días: borra el archivo de Cloud Storage
 *   pero conserva el registro de que existió (pdfDeletedAt).
 * - El PDF siempre se puede regenerar bajo demanda.
 */
export const checkPdfRetention = onSchedule(
  {
    schedule: "every 72 hours",
    region: "us-central1",
    memory: "256MiB",
    maxInstances: 1,
    timeoutSeconds: 120,
  },
  async () => {
  const db = getFirestore();
  const bucket = getStorage().bucket();

  const ordersSnap = await db
    .collectionGroup("serviceOrders")
    .where("remissionPdfUrl", "!=", null)
    .select(
      "status",
      "balanceDue",
      "remissionPdfUrl",
      "pdfDeletedAt",
      "pdfGeneratedAt",
      "createdAt",
      "pdfRetentionExtendReason",
      "history"
    )
    .limit(200)
    .get();

  const now = new Date();
  let deletedCount = 0;
  let extendedCount = 0;
  const pendingUpdates: Array<{ ref: DocumentReference; data: Record<string, any> }> = [];

  for (const doc of ordersSnap.docs) {
    const order = doc.data() as ServiceOrder;

    // Si ya fue borrado previamente, saltar
    if (order.pdfDeletedAt) continue;

    const pdfDate = order.pdfGeneratedAt?.toDate
      ? order.pdfGeneratedAt.toDate()
      : order.createdAt?.toDate
      ? order.createdAt.toDate()
      : now;

    const retentionCheck = shouldRetainPdf({
      orderStatus: order.status,
      balanceDue: order.balanceDue || 0,
      pdfCreatedAt: pdfDate,
      now,
      retentionDays: 30,
    });

    if (retentionCheck.shouldDelete) {
      try {
        // Strictly derive businessId from the authoritative Firestore document path,
        // NEVER from the client-writable order.businessId field.
        const pathBusinessId = doc.ref.parent.parent?.id || "";
        const safeIdRe = /^[A-Za-z0-9_-]{1,128}$/;
        if (!safeIdRe.test(pathBusinessId) || !safeIdRe.test(doc.id)) {
          console.warn(`Skipping PDF deletion due to invalid path identifiers: ${doc.ref.path}`);
          continue;
        }
        const filePath = `businesses/${pathBusinessId}/serviceOrders/${doc.id}/remission.pdf`;
        const file = bucket.file(filePath);
        const [exists] = await file.exists();
        if (exists) {
          await file.delete();
        }

        const history = order.history || [];
        history.push({
          id: `evt_${Date.now()}_pdf_del`,
          type: "PDF_RETENTION_CLEANUP" as any,
          description: "Archivo PDF de nota de remisión depurado por retención de 30 días",
          byUserId: "system-retention",
          byUserName: "Tarea de Retención",
          timestamp: new Date(),
        });

        pendingUpdates.push({
          ref: doc.ref,
          data: {
            remissionPdfUrl: null,
            pdfDeletedAt: FieldValue.serverTimestamp(),
            history,
          },
        });

        deletedCount++;
      } catch (err) {
        console.error(`Error deleting PDF for order ${doc.id}:`, err);
      }
    } else if (
      retentionCheck.extendReason &&
      order.pdfRetentionExtendReason !== retentionCheck.extendReason
    ) {
      pendingUpdates.push({
        ref: doc.ref,
        data: {
          pdfRetentionExtendedAt: FieldValue.serverTimestamp(),
          pdfRetentionExtendReason: retentionCheck.extendReason,
        },
      });
      extendedCount++;
    }
  }

  for (let i = 0; i < pendingUpdates.length; i += 400) {
    const batch = db.batch();
    const slice = pendingUpdates.slice(i, i + 400);
    for (const item of slice) {
      batch.update(item.ref, item.data);
    }
    await batch.commit();
  }

  console.log(`PDF Retention check finished. Deleted: ${deletedCount}, Extended: ${extendedCount}`);
});
