import {
  REWARD_LEVEL_ORDER,
  type AchievementDefinition,
  type AchievementProgress,
  type RewardLevel,
  type Tier,
  type UnlockedTier,
} from './schemas';
 
export interface EvaluateMetricInput {
  /** Primary value (count, ratio numerator/value, streak length, or rank position). */
  value: number;
  /** Denominator / sample count for `ratio` aggregations. */
  samples?: number;
  /** True if a ratio input passes raw numerator + samples (value / samples); false if `value` is already the ratio. */
  isSum?: boolean;
  /** For `streak`: true when streak broke and restarts at 0 (or `value`). */
  broken?: boolean;
  /** For `rank`: 1-based position (1 = #1). Null or <= 0 means unranked. */
  rank?: number | null;
}
 
export type EvaluateInput = number | EvaluateMetricInput;
 
export interface EvaluateOptions {
  /** ISO-8601 timestamp assigned to newly unlocked tiers. Defaults to current UTC ISO string. */
  now?: string;
}
 
export interface EvaluateResult {
  newTiers: RewardLevel[];
  progress: AchievementProgress;
}
 
const LEVEL_RANK: Record<RewardLevel, number> = {
  bronze: 0,
  silver: 1,
  gold: 2,
  platinum: 3,
  diamond: 4,
};
 
function sortTiersByLevel(tiers: readonly Tier[]): Tier[] {
  return [...tiers].sort((a, b) => LEVEL_RANK[a.level] - LEVEL_RANK[b.level]);
}
 
function highestUnlockedTier(unlocked: readonly UnlockedTier[]): RewardLevel | null {
  const first = unlocked[0];
  if (!first) return null;
  let best = first.level;
  for (const item of unlocked) {
    if (LEVEL_RANK[item.level] > LEVEL_RANK[best]) {
      best = item.level;
    }
  }
  return best;
}
 
function normalizeInput(input: EvaluateInput): EvaluateMetricInput {
  if (typeof input === 'number') {
    return { value: input };
  }
  return input;
}
 
function isValidNumber(n: unknown): n is number {
  return typeof n === 'number' && Number.isFinite(n);
}
 
/**
 * Pure achievement evaluator supporting count, ratio, streak, and rank aggregations.
 * Invariants:
 * - Crosses multiple thresholds in canonical level order (bronze -> diamond).
 * - Never returns already unlocked tiers.
 * - Never revokes unlocked tiers when values decrease or streaks break.
 * - Records `defVersion` on every newly unlocked tier.
 */
export function evaluate(
  def: AchievementDefinition,
  rawInput: EvaluateInput,
  currentProgress?: AchievementProgress | null,
  options?: EvaluateOptions
): EvaluateResult {
  const existingUnlocked: UnlockedTier[] = currentProgress
    ? currentProgress.unlocked.map((u) => ({ ...u }))
    : [];
  const unlockedLevels = new Set<RewardLevel>(existingUnlocked.map((u) => u.level));
 
  const input = normalizeInput(rawInput);
  const now = options?.now ?? new Date().toISOString();
 
  let measuredValue = 0;
 
  if (def.aggregation === 'ratio') {
    const samples = isValidNumber(input.samples) ? input.samples : 0;
    if (samples <= 0 || !isValidNumber(input.value)) {
      measuredValue = 0;
    } else {
      measuredValue = input.isSum ? input.value / samples : input.value;
    }
  } else if (def.aggregation === 'streak') {
    if (input.broken) {
      measuredValue = 0;
    } else {
      measuredValue = isValidNumber(input.value) ? Math.max(0, input.value) : 0;
    }
  } else if (def.aggregation === 'rank') {
    const rankPos = input.rank !== undefined ? input.rank : input.value;
    measuredValue = isValidNumber(rankPos) && rankPos > 0 ? Math.floor(rankPos) : 0;
  } else {
    // count
    measuredValue = isValidNumber(input.value) ? Math.max(0, input.value) : 0;
  }
 
  // Only active definitions can unlock new tiers; retired/draft preserve existing unlocks.
  const newTiers: RewardLevel[] = [];
  if (def.status === 'active') {
    const orderedTiers = sortTiersByLevel(def.tiers);
    for (const tier of orderedTiers) {
      if (unlockedLevels.has(tier.level)) continue;
 
      let qualifies = false;
 
      if (def.aggregation === 'ratio') {
        const samples = isValidNumber(input.samples) ? input.samples : 0;
        const requiredSamples = tier.minSamples ?? def.minSamples ?? 0;
        qualifies = samples > 0 && samples >= requiredSamples && measuredValue >= tier.threshold;
      } else if (def.aggregation === 'rank') {
        qualifies = measuredValue > 0 && measuredValue <= tier.threshold;
      } else {
        // count or streak
        qualifies = measuredValue >= tier.threshold;
      }
 
      if (qualifies) {
        unlockedLevels.add(tier.level);
        newTiers.push(tier.level);
        existingUnlocked.push({
          level: tier.level,
          at: now,
          defVersion: def.version,
        });
      }
    }
  }
 
  // Sort unlocked canonically for stable persistence
  existingUnlocked.sort((a, b) => LEVEL_RANK[a.level] - LEVEL_RANK[b.level]);
 
  const progress: AchievementProgress = {
    ...(currentProgress?.defId ? { defId: currentProgress.defId } : { defId: def.key }),
    value: measuredValue,
    tier: highestUnlockedTier(existingUnlocked),
    unlocked: existingUnlocked,
  };
 
  return { newTiers, progress };
}
 
export { REWARD_LEVEL_ORDER };
 