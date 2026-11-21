import { onSchedule } from "firebase-functions/v2/scheduler";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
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
export const checkPdfRetention = onSchedule("every 72 hours", async () => {
  const db = getFirestore();
  const bucket = getStorage().bucket();

  const ordersSnap = await db
    .collectionGroup("serviceOrders")
    .where("remissionPdfUrl", "!=", null)
    .get();

  const now = new Date();
  let deletedCount = 0;
  let extendedCount = 0;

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
        const filePath = `businesses/${order.businessId}/serviceOrders/${doc.id}/remission.pdf`;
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

        await doc.ref.update({
          remissionPdfUrl: null,
          pdfDeletedAt: FieldValue.serverTimestamp(),
          history,
        });

        deletedCount++;
      } catch (err) {
        console.error(`Error deleting PDF for order ${doc.id}:`, err);
      }
    } else if (retentionCheck.extendReason) {
      await doc.ref.update({
        pdfRetentionExtendedAt: FieldValue.serverTimestamp(),
        pdfRetentionExtendReason: retentionCheck.extendReason,
      });
      extendedCount++;
    }
  }

  console.log(`PDF Retention check finished. Deleted: ${deletedCount}, Extended: ${extendedCount}`);
});
