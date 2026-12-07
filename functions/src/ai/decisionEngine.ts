import { onCall } from "firebase-functions/v2/https";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { CALLABLE_OPTIONS } from "../shared/constants";
import { db, FieldValue } from "../shared/firestore";
import { verifyBusinessMember } from "../security/authorization";
import { requireNonEmptyString } from "../security/validation";

export interface ReorderRecommendation {
  productId: string;
  name: string;
  sku: string;
  currentStock: number;
  monthlySalesQty: number;
  dailyVelocity: number;
  daysUntilStockout: number;
  suggestedReorderQty: number;
  urgency: "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";
  reason: string;
}

export interface PricingRecommendation {
  productId: string;
  name: string;
  currentPrice: number;
  suggestedPrice: number;
  type: "MARKUP_OPPORTUNITY" | "DISCOUNT_PROMOTION";
  rationale: string;
}

export interface DecisionAIReport {
  generatedAt: string;
  businessHealthScore: number;
  executiveSummary: string;
  reorderRecommendations: ReorderRecommendation[];
  pricingRecommendations: PricingRecommendation[];
  topPerformers: Array<{ name: string; sku: string; unitsSold: number; revenue: number }>;
  stagnantInventory: Array<{ name: string; sku: string; stock: number; costTiedUp: number }>;
}

const CALLABLE_REPORT_COOLDOWN_MS = 15 * 60_000;
const SCHEDULED_IDLE_REBUILD_MS = 7 * 24 * 3600 * 1000;

function toEpochMs(val: any): number {
  if (!val) return 0;
  if (typeof val.toMillis === "function") return val.toMillis();
  if (val instanceof Date) return val.getTime();
  if (typeof val === "string" || typeof val === "number") {
    const ms = new Date(val).getTime();
    return Number.isNaN(ms) ? 0 : ms;
  }
  return 0;
}

export async function computeDecisionReportForBusiness(
  businessId: string
): Promise<DecisionAIReport> {
  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

  const [productsSnap, salesSnap] = await Promise.all([
    db
      .collection("businesses")
      .doc(businessId)
      .collection("products")
      .where("isActive", "==", true)
      .select("name", "sku", "stock", "minStockAlert", "cost", "price")
      .limit(500)
      .get(),
    db
      .collection("businesses")
      .doc(businessId)
      .collection("sales")
      .where("createdAt", ">=", thirtyDaysAgo)
      .select("items")
      .limit(500)
      .get(),
  ]);

  const products = productsSnap.docs.map((doc) => ({
    id: doc.id,
    ...doc.data(),
  })) as any[];

  const salesByProduct = new Map<string, { unitsSold: number; totalRevenue: number }>();

  for (const doc of salesSnap.docs) {
    const sale = doc.data();
    if (Array.isArray(sale.items)) {
      for (const item of sale.items) {
        const pId = item.productId || item.name;
        const current = salesByProduct.get(pId) || { unitsSold: 0, totalRevenue: 0 };
        current.unitsSold += Number(item.quantity || 1);
        current.totalRevenue += Number(item.total || item.price * (item.quantity || 1));
        salesByProduct.set(pId, current);
      }
    }
  }

  const reorderRecommendations: ReorderRecommendation[] = [];
  const pricingRecommendations: PricingRecommendation[] = [];
  const topPerformers: Array<{ name: string; sku: string; unitsSold: number; revenue: number }> = [];
  const stagnantInventory: Array<{ name: string; sku: string; stock: number; costTiedUp: number }> = [];

  let stockoutRisksCount = 0;
  let healthyProductsCount = 0;

  for (const product of products) {
    const pId = product.id;
    const stock = Number(product.stock || 0);
    const minAlert = Number(product.minStockAlert || 5);
    const salesData = salesByProduct.get(pId) || { unitsSold: 0, totalRevenue: 0 };
    const unitsSold = salesData.unitsSold;
    const dailyVelocity = unitsSold / 30;

    if (unitsSold > 0) {
      topPerformers.push({
        name: product.name,
        sku: product.sku || "",
        unitsSold,
        revenue: salesData.totalRevenue,
      });
    }

    if (stock > 5 && unitsSold === 0) {
      stagnantInventory.push({
        name: product.name,
        sku: product.sku || "",
        stock,
        costTiedUp: stock * Number(product.cost || 0),
      });

      pricingRecommendations.push({
        productId: pId,
        name: product.name,
        currentPrice: Number(product.price || 0),
        suggestedPrice: Math.round(Number(product.price || 0) * 0.85),
        type: "DISCOUNT_PROMOTION",
        rationale: `Sin ventas en los últimos 30 días y cuenta con ${stock} unidades en almacén. Un descuento del 15% o paquete promocional liberará liquidez.`,
      });
    }

    if (dailyVelocity > 0) {
      const daysUntilStockout = Math.round(stock / dailyVelocity);

      if (daysUntilStockout <= 7 || stock <= minAlert) {
        stockoutRisksCount++;
        const urgency =
          stock <= 0 ? "CRITICAL" : daysUntilStockout <= 3 ? "CRITICAL" : daysUntilStockout <= 7 ? "HIGH" : "MEDIUM";
        const suggestedReorderQty = Math.max(minAlert * 2, Math.round(dailyVelocity * 21));

        reorderRecommendations.push({
          productId: pId,
          name: product.name,
          sku: product.sku || "",
          currentStock: stock,
          monthlySalesQty: unitsSold,
          dailyVelocity: Math.round(dailyVelocity * 10) / 10,
          daysUntilStockout: Math.max(0, daysUntilStockout),
          suggestedReorderQty,
          urgency,
          reason:
            stock <= 0
              ? "Agotado totalmente con demanda activa."
              : `Ritmo de venta de ${dailyVelocity.toFixed(1)} u/día. El inventario actual se agotará en aprox. ${daysUntilStockout} días.`,
        });
      } else {
        healthyProductsCount++;
      }
    } else if (stock > 0) {
      healthyProductsCount++;
    }
  }

  topPerformers.sort((a, b) => b.revenue - a.revenue);
  reorderRecommendations.sort((a, b) => (a.daysUntilStockout || 0) - (b.daysUntilStockout || 0));

  const totalAnalyzed = Math.max(1, products.length);
  const healthRatio = healthyProductsCount / totalAnalyzed;
  const businessHealthScore = Math.min(
    100,
    Math.max(20, Math.round(healthRatio * 85 + (topPerformers.length > 0 ? 15 : 0)))
  );

  const executiveSummary =
    stockoutRisksCount > 0
      ? `Se detectaron ${stockoutRisksCount} productos en riesgo de desabasto a corto plazo con demanda activa. Se recomienda emitir órdenes de compra prioritarias para evitar ventas perdidas. Hay ${stagnantInventory.length} artículos estancados que podrían liquidarse con promociones.`
      : `El inventario se encuentra balanceado. Hay ${healthyProductsCount} productos con cobertura adecuada de stock y ventas estables. Continúe monitoreando la rotación semanal.`;

  const report: DecisionAIReport = {
    generatedAt: new Date().toISOString(),
    businessHealthScore,
    executiveSummary,
    reorderRecommendations: reorderRecommendations.slice(0, 10),
    pricingRecommendations: pricingRecommendations.slice(0, 5),
    topPerformers: topPerformers.slice(0, 5),
    stagnantInventory: stagnantInventory.slice(0, 5),
  };

  await db
    .collection("businesses")
    .doc(businessId)
    .collection("aiInsights")
    .doc("latest")
    .set(
      {
        ...report,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

  return report;
}

export const aiGetDecisionRecommendations = onCall(CALLABLE_OPTIONS, async (request) => {
  const data = request.data || {};
  const businessId = requireNonEmptyString(data.businessId, "businessId", 128);
  const forceRefresh = Boolean(data.forceRefresh);

  await verifyBusinessMember(request, businessId);

  if (!forceRefresh) {
    const latestSnap = await db
      .collection("businesses")
      .doc(businessId)
      .collection("aiInsights")
      .doc("latest")
      .get();
    if (latestSnap.exists) {
      const cached = latestSnap.data() as DecisionAIReport & { updatedAt?: any };
      const generatedMs = toEpochMs(cached.generatedAt || cached.updatedAt);
      if (generatedMs > 0 && Date.now() - generatedMs < CALLABLE_REPORT_COOLDOWN_MS) {
        return {
          generatedAt: cached.generatedAt || new Date(generatedMs).toISOString(),
          businessHealthScore: cached.businessHealthScore ?? 75,
          executiveSummary: cached.executiveSummary || "",
          reorderRecommendations: cached.reorderRecommendations || [],
          pricingRecommendations: cached.pricingRecommendations || [],
          topPerformers: cached.topPerformers || [],
          stagnantInventory: cached.stagnantInventory || [],
        };
      }
    }
  }

  return await computeDecisionReportForBusiness(businessId);
});

async function shouldSkipScheduledRecompute(businessId: string, nowMs: number): Promise<boolean> {
  const [statsSnap, latestSnap] = await Promise.all([
    db.doc(`businesses/${businessId}/stats/summary`).get(),
    db.doc(`businesses/${businessId}/aiInsights/latest`).get(),
  ]);

  if (!latestSnap.exists) return false;
  const latestData = latestSnap.data() || {};
  const latestMs = toEpochMs(latestData.updatedAt || latestData.generatedAt);
  if (latestMs <= 0 || nowMs - latestMs >= SCHEDULED_IDLE_REBUILD_MS) {
    return false;
  }

  if (!statsSnap.exists) {
    return true;
  }
  const statsMs = toEpochMs(statsSnap.data()?.updatedAt);
  return statsMs > 0 && latestMs >= statsMs;
}

/**
 * Weekly scheduled Decision AI job that recalculates reorder/pricing insights
 * proactively for active businesses (on-demand refreshes remain available via callable).
 */
export const scheduledDecisionAI = onSchedule(
  {
    schedule: "every monday 06:00",
    timeZone: "America/Mexico_City",
    region: "us-central1",
    memory: "256MiB",
    maxInstances: 1,
    timeoutSeconds: 120,
  },
  async () => {
    const bizSnap = await db
      .collection("businesses")
      .select("status", "subscriptionStatus")
      .limit(100)
      .get();
    const activeBizDocs = bizSnap.docs.filter((doc) => {
      const data = doc.data() || {};
      const status = String(data.status || "active").toLowerCase();
      const subStatus = String(data.subscriptionStatus || "active").toLowerCase();
      return status !== "inactive" && status !== "suspended" && subStatus !== "canceled";
    });
    const nowMs = Date.now();
    const concurrency = 5;

    for (let i = 0; i < activeBizDocs.length; i += concurrency) {
      const chunk = activeBizDocs.slice(i, i + concurrency);
      await Promise.all(
        chunk.map(async (doc) => {
          try {
            if (await shouldSkipScheduledRecompute(doc.id, nowMs)) {
              return;
            }
            await computeDecisionReportForBusiness(doc.id);
          } catch (err) {
            console.warn(`scheduledDecisionAI failed for ${doc.id}:`, err);
          }
        })
      );
    }
  }
);
