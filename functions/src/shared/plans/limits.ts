// GENERADO desde packages/plans/src por scripts/sync-to-functions.mjs. NO EDITAR A MANO.
import {
  EXPORT_LEVELS,
  MARKETPLACE_LEVELS,
  NUMERIC_LIMIT_KEYS,
  PLAN_ENTITLEMENTS,
  PLAN_IDS,
  UNLIMITED,
  isPlanAtLeast,
  normalizePlanId,
  type Entitlements,
  type NumericLimitKey,
  type PlanId,
} from './plans';

export const ADD_ON_IDS = ['extraUser', 'extraBranch', 'aiQueries200', 'storage10GB'] as const;
export type AddOnId = (typeof ADD_ON_IDS)[number];
export type AddOns = Partial<Record<AddOnId, number>>;
export type LimitOverrides = Partial<Entitlements>;

export interface AddOnDefinition {
  name: string;
  plans: readonly PlanId[];
  effect: Readonly<Partial<Record<NumericLimitKey, number>>>;
}

export const ADD_ONS: Readonly<Record<AddOnId, Readonly<AddOnDefinition>>> = Object.freeze({
  extraUser: Object.freeze({
    name: 'Usuario adicional',
    plans: ['starter', 'pro'] as const,
    effect: Object.freeze({ users: 1 }),
  }),
  extraBranch: Object.freeze({
    name: 'Sucursal adicional',
    plans: ['pro', 'enterprise'] as const,
    effect: Object.freeze({ branches: 1, activeDevices: 2 }),
  }),
  aiQueries200: Object.freeze({
    name: '200 consultas de IA',
    plans: ['starter', 'pro'] as const,
    effect: Object.freeze({ aiQueriesPerMonth: 200 }),
  }),
  storage10GB: Object.freeze({
    name: '10 GB de almacenamiento',
    plans: ['starter', 'pro', 'enterprise'] as const,
    effect: Object.freeze({ storageMB: 10240 }),
  }),
});

export function isAddOnId(value: unknown): value is AddOnId {
  return typeof value === 'string' && (ADD_ON_IDS as readonly string[]).includes(value);
}

export function isUnlimited(limit: number): boolean {
  return limit === UNLIMITED;
}

function isValidLimitNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= UNLIMITED;
}

function isValidQuantity(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}

/** Limpia add-ons: solo ids conocidos, cantidades enteras positivas y permitidas para el plan. */
export function sanitizeAddOns(planId: PlanId, addOns: unknown): AddOns {
  const out: AddOns = {};
  if (!addOns || typeof addOns !== 'object' || Array.isArray(addOns)) return out;
  for (const [key, qty] of Object.entries(addOns as Record<string, unknown>)) {
    if (!isAddOnId(key) || !isValidQuantity(qty)) continue;
    if (!ADD_ONS[key].plans.includes(planId)) continue;
    out[key] = qty;
  }
  return out;
}

function applyOverrides(base: Entitlements, overrides: unknown): Entitlements {
  if (!overrides || typeof overrides !== 'object' || Array.isArray(overrides)) return base;
  const o = overrides as Record<string, unknown>;
  const next: Entitlements = { ...base };
  for (const key of NUMERIC_LIMIT_KEYS) {
    if (key in o && isValidLimitNumber(o[key])) next[key] = o[key] as number;
  }
  if (typeof o.web === 'boolean') next.web = o.web;
  if (typeof o.customRoles === 'boolean') next.customRoles = o.customRoles;
  if (typeof o.brandingWatermark === 'boolean') next.brandingWatermark = o.brandingWatermark;
  if (EXPORT_LEVELS.includes(o.export as never)) next.export = o.export as Entitlements['export'];
  if (MARKETPLACE_LEVELS.includes(o.marketplace as never)) {
    next.marketplace = o.marketplace as Entitlements['marketplace'];
  }
  return next;
}

/**
 * Limites efectivos = tabla del plan -> overrides (solo Enterprise, los edita el super-admin)
 * -> add-ons comprados (cantidad x efecto). Un limite ilimitado (-1) sigue ilimitado.
 * Pura: no lee Firestore ni Stripe.
 */
export function getEffectiveLimits(
  planId: PlanId,
  addOns?: AddOns | null,
  limitOverrides?: LimitOverrides | null
): Entitlements {
  const plan = normalizePlanId(planId);
  let limits: Entitlements = { ...PLAN_ENTITLEMENTS[plan] };

  if (plan === 'enterprise') {
    limits = applyOverrides(limits, limitOverrides);
  }

  const clean = sanitizeAddOns(plan, addOns);
  for (const [id, qty] of Object.entries(clean) as Array<[AddOnId, number]>) {
    for (const [key, perUnit] of Object.entries(ADD_ONS[id].effect) as Array<[NumericLimitKey, number]>) {
      if (isUnlimited(limits[key])) continue;
      limits[key] = limits[key] + perUnit * qty;
    }
  }
  return limits;
}

export type LimitStatus = 'ok' | 'warning' | 'blocked';

export interface LimitEvaluation {
  allowed: boolean;
  status: LimitStatus;
  /** Unidades disponibles (Infinity si es ilimitado). */
  remaining: number;
  /** Uso / limite en [0, ...). 0 si es ilimitado. */
  ratio: number;
}

export const WARNING_RATIO = 0.8;

function safeUsage(used: number): number {
  return typeof used === 'number' && Number.isFinite(used) && used > 0 ? used : 0;
}

export function remaining(limit: number, used: number): number {
  if (isUnlimited(limit)) return Infinity;
  return Math.max(0, limit - safeUsage(used));
}

/**
 * 80%: aviso no bloqueante. 100%: se bloquea solo la creacion del registro que excede.
 * `requested` permite validar la creacion de varias unidades (p. ej. subir 3 fotos).
 */
export function evaluateLimit(limit: number, used: number, requested = 1): LimitEvaluation {
  if (isUnlimited(limit)) {
    return { allowed: true, status: 'ok', remaining: Infinity, ratio: 0 };
  }
  const u = safeUsage(used);
  const left = Math.max(0, limit - u);
  const allowed = u + Math.max(0, requested) <= limit;
  const ratio = limit > 0 ? u / limit : 1;
  const status: LimitStatus = u >= limit ? 'blocked' : ratio >= WARNING_RATIO ? 'warning' : 'ok';
  return { allowed, status, remaining: left, ratio };
}

/** Plan mas barato (sin add-ons) cuyo limite permite `needed` unidades; null si ninguno. */
export function minimumPlanForLimit(key: NumericLimitKey, needed: number, above?: PlanId): PlanId | null {
  for (const plan of PLAN_IDS) {
    if (above && isPlanAtLeast(above, plan)) continue;
    const limit = PLAN_ENTITLEMENTS[plan][key];
    if (isUnlimited(limit) || limit >= needed) return plan;
  }
  return null;
}

/**
 * Recorta un rango de reporte a `reportHistoryDays` (los datos viejos se conservan, solo se ocultan).
 * -1 = historial completo.
 */
export function clampReportRange(
  start: Date,
  end: Date,
  reportHistoryDays: number,
  now: Date = new Date()
): { start: Date; end: Date; clipped: boolean; earliest: Date | null } {
  if (isUnlimited(reportHistoryDays)) return { start, end, clipped: false, earliest: null };
  const earliest = new Date(now.getTime() - Math.max(0, reportHistoryDays) * 24 * 60 * 60 * 1000);
  const clippedStart = start.getTime() < earliest.getTime() ? earliest : start;
  const clippedEnd = end.getTime() < clippedStart.getTime() ? clippedStart : end;
  return { start: clippedStart, end: clippedEnd, clipped: clippedStart !== start, earliest };
}
