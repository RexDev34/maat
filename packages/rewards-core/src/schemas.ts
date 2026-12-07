import { z } from 'zod';

export const REWARD_LEVEL_ORDER = ['bronze', 'silver', 'gold', 'platinum', 'diamond'] as const;
export const RewardLevelSchema = z.enum(REWARD_LEVEL_ORDER);
export type RewardLevel = z.infer<typeof RewardLevelSchema>;

export const PLAN_TIER_LIST = ['free', 'starter', 'pro', 'enterprise'] as const;
export const PlanTierSchema = z.enum(PLAN_TIER_LIST);
export type PlanTier = z.infer<typeof PlanTierSchema>;

export const AggregationSchema = z.enum(['count', 'ratio', 'streak', 'rank']);
export type Aggregation = z.infer<typeof AggregationSchema>;

export const AchievementPeriodSchema = z.enum(['cumulative', 'monthly', 'daily']);
export type AchievementPeriod = z.infer<typeof AchievementPeriodSchema>;

export const AchievementStatusSchema = z.enum(['draft', 'active', 'retired']);
export type AchievementStatus = z.infer<typeof AchievementStatusSchema>;

const SAFE_KEY_RE = /^[a-z0-9][a-z0-9_-]{0,127}$/;
const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

export const TierSchema = z.object({
  level: RewardLevelSchema,
  threshold: z.number().finite(),
  minSamples: z.number().int().nonnegative().optional(),
  assetId: z.string().min(1).max(128).optional(),
});
export type Tier = z.infer<typeof TierSchema>;

export const AchievementDefinitionSchema = z.object({
  key: z.string().regex(SAFE_KEY_RE, 'Invalid achievement key'),
  name: z.string().min(1).max(120),
  description: z.string().min(1).max(500),
  category: z.string().min(1).max(64),
  metric: z.string().min(1).max(128),
  aggregation: AggregationSchema,
  period: AchievementPeriodSchema.default('cumulative'),
  denominatorMetric: z.string().min(1).max(128).optional(),
  minSamples: z.number().int().nonnegative().optional(),
  rankTargets: z.array(z.number().int().positive()).optional(),
  tiers: z
    .array(TierSchema)
    .min(1)
    .refine(
      (tiers) => new Set(tiers.map((t) => t.level)).size === tiers.length,
      'Duplicate tier levels are not allowed'
    ),
  trophyLevels: z.array(RewardLevelSchema).optional(),
  isTrophy: z.boolean().optional(),
  status: AchievementStatusSchema.default('draft'),
  version: z.number().int().positive().default(1),
  season: z.string().min(1).max(64).nullable().optional(),
});
export type AchievementDefinition = z.infer<typeof AchievementDefinitionSchema>;

export const RewardAssetSchema = z.object({
  assetId: z.string().min(1).max(128).optional(),
  key: z.string().regex(SAFE_KEY_RE).optional(),
  level: RewardLevelSchema.optional(),
  storagePath: z.string().min(1).max(512),
  kind: z.enum(['svg', 'png']),
  sha256: z.string().regex(/^[a-fA-F0-9]{64}$/),
  sizes: z.array(z.number().int().positive()).default([]),
});
export type RewardAsset = z.infer<typeof RewardAssetSchema>;

const hex = () => z.string().regex(HEX_COLOR_RE);

export const PaletteTokensSchema = z.object({
  background: hex(),
  surface: hex(),
  surfaceVariant: hex(),
  border: hex(),
  text: hex(),
  textMuted: hex(),
  success: hex(),
  warning: hex(),
  danger: hex(),
  primary: hex(),
  primaryHover: hex(),
  onPrimary: hex(),
  primaryContainer: hex(),
  onPrimaryContainer: hex(),
  secondary: hex(),
  secondaryHover: hex(),
  onSecondary: hex(),
  accent: hex(),
  onAccent: hex(),
});
export type PaletteTokens = z.infer<typeof PaletteTokensSchema>;

export const PaletteStatusSchema = z.enum(['approved', 'retired', 'pending_review', 'rejected', 'draft']);
export type PaletteStatus = z.infer<typeof PaletteStatusSchema>;

export const PaletteCatalogEntrySchema = z.object({
  id: z.string().regex(SAFE_KEY_RE).optional(),
  name: z.string().min(1).max(80),
  minPlan: PlanTierSchema,
  defaultMode: z.enum(['light', 'dark']).default('light'),
  light: PaletteTokensSchema,
  dark: PaletteTokensSchema,
  status: PaletteStatusSchema,
  version: z.number().int().positive().default(1),
  publishedAt: z.string().datetime().optional(),
});
export type PaletteCatalogEntry = z.infer<typeof PaletteCatalogEntrySchema>;

export const RankingWeightsSchema = z
  .object({
    rating: z.number().min(0).max(1),
    services: z.number().min(0).max(1),
    onTime: z.number().min(0).max(1),
    recurring: z.number().min(0).max(1),
  })
  .refine(
    (w) => w.rating + w.services + w.onTime + w.recurring > 0,
    'Ranking weights must sum to a positive number'
  );
export type RankingWeights = z.infer<typeof RankingWeightsSchema>;

export const RankingConfigSchema = z.object({
  weights: RankingWeightsSchema,
  priorWeight: z.number().positive().default(20),
  minReviews: z.number().int().nonnegative().default(10),
  minServices: z.number().int().nonnegative().default(20),
  minEligibleBusinessesPerCity: z.number().int().positive().default(5),
  dailyServicesCap: z.number().int().positive().default(200),
  spikeMultiplier: z.number().positive().default(10),
  niches: z.array(z.string().min(1).max(64)).default([]),
});
export type RankingConfig = z.infer<typeof RankingConfigSchema>;

export const UnlockedTierSchema = z.object({
  level: RewardLevelSchema,
  at: z.string().datetime(),
  defVersion: z.number().int().positive(),
  seenAt: z.string().datetime().nullable().optional(),
});
export type UnlockedTier = z.infer<typeof UnlockedTierSchema>;

export const AchievementProgressSchema = z.object({
  defId: z.string().min(1).max(128).optional(),
  value: z.number().finite(),
  tier: RewardLevelSchema.nullable(),
  unlocked: z.array(UnlockedTierSchema),
});
export type AchievementProgress = z.infer<typeof AchievementProgressSchema>;

const DomainEventBaseSchema = z.object({
  eventId: z.string().min(1).max(200),
  businessId: z.string().min(1).max(128),
  sourceId: z.string().min(1).max(128),
  version: z.number().int().positive().default(1),
  occurredAt: z.string().datetime(),
});

export const ServiceCompletedEventSchema = DomainEventBaseSchema.extend({
  type: z.literal('service.completed'),
  payload: z.object({
    onTime: z.boolean().default(false),
    hasEstimatedDelivery: z.boolean().default(true),
  }),
});

export const OrderDeliveredEventSchema = DomainEventBaseSchema.extend({
  type: z.literal('order.delivered'),
  payload: z.object({}).strict().default({}),
});

export const SaleCompletedEventSchema = DomainEventBaseSchema.extend({
  type: z.literal('sale.completed'),
  payload: z.object({ quantity: z.number().int().nonnegative() }),
});

export const CustomerCreatedEventSchema = DomainEventBaseSchema.extend({
  type: z.literal('customer.created'),
  payload: z.object({}).strict().default({}),
});

export const CustomerReturnedEventSchema = DomainEventBaseSchema.extend({
  type: z.literal('customer.returned'),
  payload: z.object({}).strict().default({}),
});

export const ReviewCreatedEventSchema = DomainEventBaseSchema.extend({
  type: z.literal('review.created'),
  payload: z.object({
    orderId: z.string().min(1).max(128),
    rating: z.number().int().min(1).max(5),
  }),
});

export const InventoryAdjustedEventSchema = DomainEventBaseSchema.extend({
  type: z.literal('inventory.adjusted'),
  payload: z.object({
    productsInStock: z.number().int().nonnegative(),
    isStockoutDay: z.boolean().optional(),
  }),
});

export const ModuleConfiguredEventSchema = DomainEventBaseSchema.extend({
  type: z.literal('module.configured'),
  payload: z.object({ moduleKey: z.string().min(1).max(64) }),
});

export const OrderCancelledEventSchema = DomainEventBaseSchema.extend({
  type: z.literal('order.cancelled'),
  payload: z.object({
    cancelledEventType: z.enum(['service.completed', 'order.delivered', 'sale.completed']),
    wasOnTime: z.boolean().optional(),
    hadEstimatedDelivery: z.boolean().optional(),
    quantity: z.number().int().nonnegative().optional(),
  }),
});

export const ActivityDayEventSchema = DomainEventBaseSchema.extend({
  type: z.literal('activity.day'),
  payload: z.object({
    dateKey: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    active: z.boolean().default(true),
  }),
});

export const DomainEventSchema = z.discriminatedUnion('type', [
  ServiceCompletedEventSchema,
  OrderDeliveredEventSchema,
  SaleCompletedEventSchema,
  CustomerCreatedEventSchema,
  CustomerReturnedEventSchema,
  ReviewCreatedEventSchema,
  InventoryAdjustedEventSchema,
  ModuleConfiguredEventSchema,
  OrderCancelledEventSchema,
  ActivityDayEventSchema,
]);
export type DomainEvent = z.infer<typeof DomainEventSchema>;
export type DomainEventType = DomainEvent['type'];

export const EntitlementsSchema = z.object({
  rewards_palette_tier: PlanTierSchema,
  rewards_featured_badges: z.number().int().nonnegative(),
  rewards_ticket_badges: z.number().int().nonnegative(),
  rewards_ranking_trophy: z.boolean(),
  rewards_share_unbranded: z.boolean(),
});
export type Entitlements = z.infer<typeof EntitlementsSchema>;

export const ShowcaseSchema = z.object({
  featured: z.array(z.string().regex(SAFE_KEY_RE)),
});
export type Showcase = z.infer<typeof ShowcaseSchema>;

export const BrandingSchema = z.object({
  paletteId: z.string().regex(SAFE_KEY_RE),
  lastAllowedPaletteId: z.string().regex(SAFE_KEY_RE).optional(),
  mode: z.enum(['light', 'dark', 'system']).default('system'),
});
export type Branding = z.infer<typeof BrandingSchema>;

export const RewardsStatsSchema = z.object({
  date: z.string().regex(/^\d{8}$/),
  unlocksByDefAndLevel: z.record(
    z.string(),
    z.record(RewardLevelSchema, z.number().int().nonnegative())
  ),
  activeOwnersInModule: z.number().int().nonnegative(),
  tenantsByPlan: z.record(PlanTierSchema, z.number().int().nonnegative()),
  trialAccepted: z.number().int().nonnegative(),
  trialConverted: z.number().int().nonnegative(),
  citiesWithRanking: z.number().int().nonnegative(),
});
export type RewardsStats = z.infer<typeof RewardsStatsSchema>;
