import { onDocumentCreated } from "firebase-functions/v2/firestore";
import { onCall } from "firebase-functions/v2/https";
import { CALLABLE_OPTIONS } from "../shared/constants";
import { db, FieldValue } from "../shared/firestore";
import { verifyBusinessMember } from "../security/authorization";
import { requireNonEmptyString } from "../security/validation";

/**
 * Automatically updates daily and summary sales statistics when a sale is created.
 */
export const onSaleCreated = onDocumentCreated(
  {
    document: "businesses/{businessId}/sales/{saleId}",
    region: "us-central1",
  },
  async (event) => {
    const snap = event.data;
    if (!snap) return;

    const { businessId } = event.params;
    const sale = snap.data();

    const total = Number(sale.total || 0);
    const paymentMethod = String(sale.paymentMethod || "CASH");
    const isCash = paymentMethod === "CASH";
    const isCard = paymentMethod === "CARD";
    const isTransfer = paymentMethod === "TRANSFER";
    const isOffline = sale.syncedFrom === "offline";

    // Format date key (YYYY-MM-DD)
    const saleDate = sale.createdAt?.toDate ? sale.createdAt.toDate() : new Date();
    const dateStr = saleDate.toISOString().split("T")[0];

    // Compute gross margin if cost was tracked
    let totalCost = 0;
    if (Array.isArray(sale.items)) {
      for (const item of sale.items) {
        totalCost += (Number(item.cost || 0) * Number(item.quantity || 1));
      }
    }
    const estimatedProfit = Math.max(0, total - totalCost);

    const summaryRef = db.collection("businesses").doc(businessId).collection("stats").doc("summary");
    const dailyRef = db.collection("businesses").doc(businessId).collection("stats").doc(`daily_${dateStr}`);

    const batch = db.batch();

    // 1. Update overall summary
    batch.set(
      summaryRef,
      {
        totalSalesCount: FieldValue.increment(1),
        totalRevenue: FieldValue.increment(total),
        cashRevenue: FieldValue.increment(isCash ? total : 0),
        cardRevenue: FieldValue.increment(isCard ? total : 0),
        transferRevenue: FieldValue.increment(isTransfer ? total : 0),
        offlineSalesCount: FieldValue.increment(isOffline ? 1 : 0),
        estimatedProfit: FieldValue.increment(estimatedProfit),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    // 2. Update daily statistics
    batch.set(
      dailyRef,
      {
        date: dateStr,
        salesCount: FieldValue.increment(1),
        revenue: FieldValue.increment(total),
        cashRevenue: FieldValue.increment(isCash ? total : 0),
        cardRevenue: FieldValue.increment(isCard ? total : 0),
        transferRevenue: FieldValue.increment(isTransfer ? total : 0),
        offlineSalesCount: FieldValue.increment(isOffline ? 1 : 0),
        estimatedProfit: FieldValue.increment(estimatedProfit),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    await batch.commit();
  }
);

/**
 * Callable endpoint to retrieve summary and recent daily stats for Dashboard graphs.
 */
export const analyticsGetBusinessStats = onCall(CALLABLE_OPTIONS, async (request) => {
  const data = request.data || {};
  const businessId = requireNonEmptyString(data.businessId, "businessId", 128);
  const days = Math.min(Math.max(Number(data.days || 14), 1), 60);

  await verifyBusinessMember(request, businessId);

  // Fetch summary
  const summarySnap = await db
    .collection("businesses")
    .doc(businessId)
    .collection("stats")
    .doc("summary")
    .get();

  // Fetch recent daily documents
  const statsCol = db.collection("businesses").doc(businessId).collection("stats");
  const dailySnaps = await statsCol
    .where("date", ">=", "")
    .orderBy("date", "desc")
    .limit(days)
    .get();

  const dailyHistory = dailySnaps.docs
    .map((doc) => ({ id: doc.id, ...doc.data() }))
    .reverse();

  return {
    summary: summarySnap.exists ? summarySnap.data() : { totalSalesCount: 0, totalRevenue: 0 },
    dailyHistory,
  };
});
