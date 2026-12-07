// GENERADO desde packages/plans/src por scripts/sync-to-functions.mjs. NO EDITAR A MANO.
/**
 * Fuente unica de planes y entitlements de MAAT.
 * Especificacion: docs/planes/especificacion-planes.md
 *
 * Precios: NO viven aqui. Se leen de Stripe; en codigo solo existe el mapeo price_id -> planId
 * (ver stripe-catalog.ts, alimentado por variables de entorno).
 */

export const PLAN_IDS = ['free', 'starter', 'pro', 'enterprise'] as const;
export type PlanId = (typeof PLAN_IDS)[number];

/** -1 significa ilimitado. */
export const UNLIMITED = -1;

export type ExportLevel = 'none' | 'csv' | 'xlsx' | 'api';
export type MarketplaceLevel = 'basic' | 'orders' | 'featured' | 'brand';

export interface Entitlements {
  users: number;
  branches: number;
  activeDevices: number;
  catalogItems: number;
  photosPerItem: number;
  serviceOrdersPerMonth: number;
  crmContacts: number;
  reportHistoryDays: number;
  aiQueriesPerMonth: number;
  storageMB: number;
  web: boolean;
  export: ExportLevel;
  customRoles: boolean;
  palettes: number;
  marketplace: MarketplaceLevel;
  brandingWatermark: boolean;
}

export const NUMERIC_LIMIT_KEYS = [
  'users',
  'branches',
  'activeDevices',
  'catalogItems',
  'photosPerItem',
  'serviceOrdersPerMonth',
  'crmContacts',
  'reportHistoryDays',
  'aiQueriesPerMonth',
  'storageMB',
  'palettes',
] as const;
export type NumericLimitKey = (typeof NUMERIC_LIMIT_KEYS)[number];

export const EXPORT_LEVELS: readonly ExportLevel[] = ['none', 'csv', 'xlsx', 'api'];
export const MARKETPLACE_LEVELS: readonly MarketplaceLevel[] = ['basic', 'orders', 'featured', 'brand'];

function freeze<T extends object>(value: T): Readonly<T> {
  return Object.freeze(value);
}

export const PLAN_ENTITLEMENTS: Readonly<Record<PlanId, Readonly<Entitlements>>> = freeze({
  free: freeze({
    users: 1, branches: 1, activeDevices: 1, catalogItems: 100, photosPerItem: 1,
    serviceOrdersPerMonth: 20, crmContacts: 200, reportHistoryDays: 30, aiQueriesPerMonth: 10,
    storageMB: 200, web: false, export: 'none', customRoles: false, palettes: 1,
    marketplace: 'basic', brandingWatermark: true,
  } satisfies Entitlements),
  starter: freeze({
    users: 3, branches: 1, activeDevices: 2, catalogItems: 1000, photosPerItem: 3,
    serviceOrdersPerMonth: 200, crmContacts: 2000, reportHistoryDays: 365, aiQueriesPerMonth: 100,
    storageMB: 2048, web: true, export: 'csv', customRoles: false, palettes: 3,
    marketplace: 'orders', brandingWatermark: false,
  } satisfies Entitlements),
  pro: freeze({
    users: 10, branches: 3, activeDevices: 6, catalogItems: 10000, photosPerItem: 7,
    serviceOrdersPerMonth: -1, crmContacts: -1, reportHistoryDays: -1, aiQueriesPerMonth: 500,
    storageMB: 10240, web: true, export: 'xlsx', customRoles: true, palettes: -1,
    marketplace: 'featured', brandingWatermark: false,
  } satisfies Entitlements),
  enterprise: freeze({
    users: 25, branches: 10, activeDevices: -1, catalogItems: -1, photosPerItem: 10,
    serviceOrdersPerMonth: -1, crmContacts: -1, reportHistoryDays: -1, aiQueriesPerMonth: 2000,
    storageMB: 51200, web: true, export: 'api', customRoles: true, palettes: -1,
    marketplace: 'brand', brandingWatermark: false,
  } satisfies Entitlements),
});

export const PLAN_NAMES: Readonly<Record<PlanId, string>> = freeze({
  free: 'Free',
  starter: 'Starter',
  pro: 'Pro',
  enterprise: 'Enterprise',
});

const PLAN_ORDER: Readonly<Record<PlanId, number>> = freeze({ free: 0, starter: 1, pro: 2, enterprise: 3 });

export function isPlanId(value: unknown): value is PlanId {
  return typeof value === 'string' && (PLAN_IDS as readonly string[]).includes(value);
}

/**
 * Normaliza valores guardados (incluye los legados 'FREE', 'PRO', 'TRIAL', 'FREEMIUM').
 * 'TRIAL' (modelo anterior) equivale a la prueba de Pro.
 */
export function normalizePlanId(raw: unknown): PlanId {
  if (typeof raw !== 'string') return 'free';
  const value = raw.trim().toLowerCase();
  if (value === 'trial') return 'pro';
  if (value === 'freemium') return 'free';
  return isPlanId(value) ? value : 'free';
}

export function planRank(planId: PlanId): number {
  return PLAN_ORDER[planId];
}

export function isPlanAtLeast(planId: PlanId, minimum: PlanId): boolean {
  return PLAN_ORDER[planId] >= PLAN_ORDER[minimum];
}
