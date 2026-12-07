import type { RankingWeights } from './schemas';
 
export interface RankingBreakdown {
  /** Bayesian average rating on a 0..5 scale. */
  bayesianRating: number;
  /** Services completed normalized against group max (0..1). */
  servicesNormalized: number;
  /** On-time delivery ratio (0..1). */
  onTimeRatio: number;
  /** Recurring customers normalized against group max (0..1). */
  recurringNormalized: number;
}
 
const clamp01 = (x: number): number => {
  if (!Number.isFinite(x)) return 0;
  return Math.min(1, Math.max(0, x));
};
 
/**
 * Bayesian average rating: (C * m + n * avg) / (C + n).
 * Prevents small sample sizes (e.g. 3 x 5.0) from outranking high-volume ratings (e.g. 300 x 4.8).
 */
export function bayesianRating(
  avg: number,
  n: number,
  priorMean: number,
  priorWeight: number
): number {
  const safeN = Number.isFinite(n) && n > 0 ? n : 0;
  const safeC = Number.isFinite(priorWeight) && priorWeight > 0 ? priorWeight : 0;
  const denom = safeC + safeN;
  if (denom <= 0) return 0;
 
  const safeAvg = Number.isFinite(avg) ? Math.min(5, Math.max(0, avg)) : 0;
  const safePrior = Number.isFinite(priorMean) ? Math.min(5, Math.max(0, priorMean)) : 0;
 
  return (safeC * safePrior + safeN * safeAvg) / denom;
}
 
/**
 * Normalizes a non-negative metric against the group maximum into [0, 1].
 */
export function normalizeMetric(value: number, groupMax: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(groupMax) || groupMax <= 0 || value <= 0) {
    return 0;
  }
  return clamp01(value / groupMax);
}
 
/**
 * Weighted city-ranking score on a [0, 1] scale (when weights sum to 1).
 * `bayesianRating` (0..5) is normalized by dividing by 5 so all 4 factors share the [0, 1] scale.
 */
export function score(breakdown: RankingBreakdown, weights: RankingWeights): number {
  const ratingNorm = clamp01(breakdown.bayesianRating / 5);
  const servicesNorm = clamp01(breakdown.servicesNormalized);
  const onTimeNorm = clamp01(breakdown.onTimeRatio);
  const recurringNorm = clamp01(breakdown.recurringNormalized);
 
  return (
    weights.rating * ratingNorm +
    weights.services * servicesNorm +
    weights.onTime * onTimeNorm +
    weights.recurring * recurringNorm
  );
}
 
function slugPart(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}
 
/**
 * Builds a canonical city+state slug (e.g. "Tijuana", "B.C." -> "tijuana-bc").
 * Returns null if either city or state is empty after normalization.
 */
export function normalizeCitySlug(city: string, state: string): string | null {
  const c = slugPart(city || '');
  const s = slugPart((state || '').replace(/\./g, ''));
  if (!c || !s) return null;
  return `${c}-${s}`;
}
 