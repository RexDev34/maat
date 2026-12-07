import {
  PlanTierSchema,
  type Entitlements,
  type PlanTier,
} from './schemas';
import { getRewardsEntitlements } from '@maat/plans';
 
/**
 * Entitlements de Recompensas por plan. Se derivan de la tabla unica de @maat/plans
 * (docs/planes/especificacion-planes.md). Free es el respaldo seguro ante metadata invalida.
 */
export function entitlementsForPlan(plan: PlanTier): Entitlements {
  return { ...getRewardsEntitlements(plan) };
}

export const DEFAULT_FREE: Readonly<Entitlements> = Object.freeze(entitlementsForPlan('free'));

export const PLAN_TIER_ORDER: Readonly<Record<PlanTier, number>> = Object.freeze({
  free: 0,
  starter: 1,
  pro: 2,
  enterprise: 3,
});
 
function parsePlanTier(raw: unknown): PlanTier | null {
  if (typeof raw !== 'string') return null;
  const normalized = raw.trim().toLowerCase();
  const parsed = PlanTierSchema.safeParse(normalized);
  return parsed.success ? parsed.data : null;
}
 
function parseNonNegativeInt(raw: unknown): number | null {
  if (typeof raw === 'number') {
    return Number.isInteger(raw) && raw >= 0 ? raw : null;
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!/^\d+$/.test(trimmed)) return null;
    const n = Number(trimmed);
    return Number.isSafeInteger(n) && n >= 0 ? n : null;
  }
  return null;
}
 
function parseStrictBoolean(raw: unknown): boolean | null {
  if (typeof raw === 'boolean') return raw;
  if (typeof raw === 'string') {
    const lower = raw.trim().toLowerCase();
    if (lower === 'true') return true;
    if (lower === 'false') return false;
  }
  return null;
}
 
/**
 * Parses Stripe Product metadata (or Firestore entitlement maps) into strictly typed Entitlements.
 * Missing or invalid fields safely fall back per-field to DEFAULT_FREE and emit a warning.
 */
export function parseEntitlements(
  metadata: Record<string, unknown> | null | undefined,
  onWarning?: (message: string) => void
): Entitlements {
  const warn = (msg: string) => {
    if (onWarning) onWarning(msg);
  };
 
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
    warn('Missing or invalid entitlements metadata; falling back to DEFAULT_FREE.');
    return { ...DEFAULT_FREE };
  }
 
  const paletteTier = parsePlanTier(metadata.rewards_palette_tier);
  if (paletteTier === null) {
    warn('Invalid or missing rewards_palette_tier; using DEFAULT_FREE.');
  }
 
  const featuredBadges = parseNonNegativeInt(metadata.rewards_featured_badges);
  if (featuredBadges === null) {
    warn('Invalid or missing rewards_featured_badges; using DEFAULT_FREE.');
  }
 
  const ticketBadges = parseNonNegativeInt(metadata.rewards_ticket_badges);
  if (ticketBadges === null) {
    warn('Invalid or missing rewards_ticket_badges; using DEFAULT_FREE.');
  }
 
  const rankingTrophy = parseStrictBoolean(metadata.rewards_ranking_trophy);
  if (rankingTrophy === null) {
    warn('Invalid or missing rewards_ranking_trophy; using DEFAULT_FREE.');
  }
 
  const shareUnbranded = parseStrictBoolean(metadata.rewards_share_unbranded);
  if (shareUnbranded === null) {
    warn('Invalid or missing rewards_share_unbranded; using DEFAULT_FREE.');
  }
 
  return {
    rewards_palette_tier: paletteTier ?? DEFAULT_FREE.rewards_palette_tier,
    rewards_featured_badges: featuredBadges ?? DEFAULT_FREE.rewards_featured_badges,
    rewards_ticket_badges: ticketBadges ?? DEFAULT_FREE.rewards_ticket_badges,
    rewards_ranking_trophy: rankingTrophy ?? DEFAULT_FREE.rewards_ranking_trophy,
    rewards_share_unbranded: shareUnbranded ?? DEFAULT_FREE.rewards_share_unbranded,
  };
}
 
export function isPaletteAllowed(minPlan: PlanTier, currentTier: PlanTier): boolean {
  return PLAN_TIER_ORDER[minPlan] <= PLAN_TIER_ORDER[currentTier];
}
 
/**
 * Resolves the effective palette applied at runtime without erasing the owner's saved choice (Invariant 8).
 */
export function resolveEffectivePaletteId(
  paletteId: string | null | undefined,
  paletteMinPlan: PlanTier | null | undefined,
  currentTier: PlanTier,
  fallbackPaletteId = 'original'
): string {
  if (!paletteId || !paletteMinPlan) return fallbackPaletteId;
  return isPaletteAllowed(paletteMinPlan, currentTier) ? paletteId : fallbackPaletteId;
}
 
/**
 * Returns the visible subset of featured badges for the public profile without mutating input (Invariant 8).
 */
export function clampFeaturedBadges(
  featured: readonly string[],
  entitlements: Entitlements
): string[] {
  const limit = Math.max(0, entitlements.rewards_featured_badges);
  return featured.slice(0, limit);
}
 
/**
 * Returns the visible subset of featured badges for tickets without mutating input (Invariant 8).
 */
export function clampTicketBadges(
  featured: readonly string[],
  entitlements: Entitlements
): string[] {
  const limit = Math.max(0, entitlements.rewards_ticket_badges);
  return featured.slice(0, limit);
}
 