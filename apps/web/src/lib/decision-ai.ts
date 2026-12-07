import { db, functions } from './firebase';
import { doc, getDoc } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { getCachedData, setCachedData } from './cache';

export interface ReorderRecommendation {
  productId: string;
  name: string;
  sku: string;
  currentStock: number;
  monthlySalesQty: number;
  dailyVelocity: number;
  daysUntilStockout: number;
  suggestedReorderQty: number;
  urgency: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
  reason: string;
}

export interface PricingRecommendation {
  productId: string;
  name: string;
  currentPrice: number;
  suggestedPrice: number;
  type: 'MARKUP_OPPORTUNITY' | 'DISCOUNT_PROMOTION';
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

const DECISION_AI_CACHE_TTL_MS = 30 * 60 * 1000;

export async function fetchDecisionAIReport(
  businessId: string,
  forceRefresh = false
): Promise<DecisionAIReport> {
  if (!businessId) {
    throw new Error('Business ID is required.');
  }

  const cacheKey = `decision_ai_${businessId}`;

  if (!forceRefresh) {
    return getCachedData(
      cacheKey,
      async () => {
        try {
          const snap = await getDoc(doc(db, `businesses/${businessId}/aiInsights/latest`));
          if (snap.exists()) {
            const data = snap.data();
            return {
              generatedAt: data.generatedAt || new Date().toISOString(),
              businessHealthScore: data.businessHealthScore || 75,
              executiveSummary: data.executiveSummary || '',
              reorderRecommendations: data.reorderRecommendations || [],
              pricingRecommendations: data.pricingRecommendations || [],
              topPerformers: data.topPerformers || [],
              stagnantInventory: data.stagnantInventory || [],
            };
          }
        } catch (e) {
          console.warn('Could not read cached AI insights:', e);
        }

        const callable = httpsCallable<{ businessId: string; forceRefresh?: boolean }, DecisionAIReport>(
          functions,
          'aiGetDecisionRecommendations'
        );
        const result = await callable({ businessId, forceRefresh: false });
        return result.data;
      },
      DECISION_AI_CACHE_TTL_MS
    );
  }

  const callable = httpsCallable<{ businessId: string; forceRefresh?: boolean }, DecisionAIReport>(
    functions,
    'aiGetDecisionRecommendations'
  );
  const result = await callable({ businessId, forceRefresh: true });
  setCachedData(cacheKey, result.data);
  return result.data;
}
