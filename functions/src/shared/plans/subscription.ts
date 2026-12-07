// GENERADO desde packages/plans/src por scripts/sync-to-functions.mjs. NO EDITAR A MANO.
import type { PlanId } from './plans';

export const TRIAL_DAYS = 14;
export const GRACE_PERIOD_DAYS = 7;
export const BILLING_TIME_ZONE = 'America/Mexico_City';

const DAY_MS = 24 * 60 * 60 * 1000;

export const SUBSCRIPTION_STATUSES = ['trialing', 'active', 'past_due', 'canceled', 'free'] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

// ---------------------------------------------------------------------------
// Periodo de uso (contadores mensuales: ordenes de servicio y consultas de IA)
// ---------------------------------------------------------------------------

export interface UsagePeriod {
  /** 'm-YYYY-MM' (mes calendario en CDMX) o 'c-<inicio ISO>' (ciclo de Stripe). */
  key: string;
  start: Date;
  end: Date;
}

function zonedParts(date: Date, timeZone: string): { year: number; month: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(date);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return { year: get('year'), month: get('month') };
}

/** Offset (ms) de la zona respecto a UTC en el instante dado. */
function zoneOffsetMs(date: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(date);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

function zonedMonthStart(year: number, month: number, timeZone: string): Date {
  const guess = new Date(Date.UTC(year, month - 1, 1));
  const offset = zoneOffsetMs(guess, timeZone);
  return new Date(guess.getTime() - offset);
}

/**
 * Free (o sin ciclo vigente): mes calendario en America/Mexico_City (reinicio el dia 1).
 * Planes de pago: ciclo de Stripe [currentPeriodStart, currentPeriodEnd).
 */
export function usagePeriod(now: Date, billingCycle?: { start: Date; end: Date } | null): UsagePeriod {
  if (
    billingCycle &&
    billingCycle.start instanceof Date &&
    billingCycle.end instanceof Date &&
    now.getTime() >= billingCycle.start.getTime() &&
    now.getTime() < billingCycle.end.getTime()
  ) {
    return { key: `c-${billingCycle.start.toISOString()}`, start: billingCycle.start, end: billingCycle.end };
  }
  const { year, month } = zonedParts(now, BILLING_TIME_ZONE);
  const start = zonedMonthStart(year, month, BILLING_TIME_ZONE);
  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  const end = zonedMonthStart(nextYear, nextMonth, BILLING_TIME_ZONE);
  return { key: `m-${year}-${String(month).padStart(2, '0')}`, start, end };
}

// ---------------------------------------------------------------------------
// Prueba de Pro
// ---------------------------------------------------------------------------

export function trialEndsAtFrom(start: Date): Date {
  return new Date(start.getTime() + TRIAL_DAYS * DAY_MS);
}

export function trialDaysRemaining(trialEndsAt: Date, now: Date): number {
  const ms = trialEndsAt.getTime() - now.getTime();
  return ms <= 0 ? 0 : Math.ceil(ms / DAY_MS);
}

export type TrialNotice = 'day10' | 'day13';

/**
 * Avisos el dia 10 y el dia 13 de la prueba. Se devuelve una ventana (no un instante) para que
 * un job atrasado no pierda el aviso; quien envia debe registrar cuales ya mando.
 */
export function trialNoticeDue(trialEndsAt: Date, now: Date): TrialNotice | null {
  const start = trialEndsAt.getTime() - TRIAL_DAYS * DAY_MS;
  const elapsedDays = (now.getTime() - start) / DAY_MS;
  if (elapsedDays >= TRIAL_DAYS || elapsedDays < 9) return null;
  return elapsedDays >= 12 ? 'day13' : 'day10';
}

// ---------------------------------------------------------------------------
// Estado de suscripcion (subir, bajar, falta de pago)
// ---------------------------------------------------------------------------

export type StripeSubscriptionStatus =
  | 'trialing'
  | 'active'
  | 'past_due'
  | 'canceled'
  | 'unpaid'
  | 'incomplete'
  | 'incomplete_expired'
  | 'paused';

export interface SubscriptionStateInput {
  now: Date;
  stripeStatus?: StripeSubscriptionStatus | null;
  /** Plan que corresponde al precio de la suscripcion. */
  planId?: PlanId | null;
  /** Primera falla de cobro del ciclo actual. */
  paymentFailedAt?: Date | null;
}

export interface SubscriptionState {
  planId: PlanId;
  subscriptionStatus: SubscriptionStatus;
  graceEndsAt: Date | null;
}

/**
 * Fecha de la PRIMERA falla de cobro del ciclo. Stripe reintenta el cobro varias veces (semanas);
 * cada reintento no debe reiniciar la gracia de 7 dias.
 */
export function firstPaymentFailure(input: {
  stripeStatus: StripeSubscriptionStatus | null | undefined;
  previousStatus: string | null | undefined;
  previousFailedAt: Date | null | undefined;
  eventFailedAt?: Date | null;
  now: Date;
}): Date | null {
  if (input.stripeStatus !== 'past_due') return null;
  if (input.previousStatus === 'past_due' && input.previousFailedAt) return input.previousFailedAt;
  return input.eventFailedAt ?? input.now;
}

export function resolveSubscriptionState(input: SubscriptionStateInput): SubscriptionState {
  const plan = input.planId ?? 'free';
  switch (input.stripeStatus) {
    case 'trialing':
      return { planId: plan, subscriptionStatus: 'trialing', graceEndsAt: null };
    case 'active':
      return { planId: plan, subscriptionStatus: 'active', graceEndsAt: null };
    case 'past_due': {
      const failedAt = input.paymentFailedAt ?? input.now;
      const graceEndsAt = new Date(failedAt.getTime() + GRACE_PERIOD_DAYS * DAY_MS);
      const inGrace = input.now.getTime() < graceEndsAt.getTime();
      return { planId: inGrace ? plan : 'free', subscriptionStatus: 'past_due', graceEndsAt };
    }
    case 'canceled':
    case 'unpaid':
    case 'incomplete_expired':
    case 'paused':
      return { planId: 'free', subscriptionStatus: 'canceled', graceEndsAt: null };
    case 'incomplete':
    default:
      return { planId: 'free', subscriptionStatus: 'free', graceEndsAt: null };
  }
}

// ---------------------------------------------------------------------------
// Bajar de plan: seleccion de registros en solo lectura (nunca se borra nada)
// ---------------------------------------------------------------------------

export interface LimitedRecord {
  id: string;
  createdAt: number | Date;
  /** El dueno y la sucursal principal nunca quedan en solo lectura. */
  protected?: boolean;
}

function toMillis(value: number | Date): number {
  return value instanceof Date ? value.getTime() : Number(value) || 0;
}

/**
 * Devuelve que registros exceden el limite, empezando por los mas recientes.
 * `overLimit` va ordenado del mas reciente al mas antiguo.
 */
export function selectOverLimit(
  records: readonly LimitedRecord[],
  limit: number
): { overLimit: string[]; withinLimit: string[] } {
  const protectedIds = records.filter((r) => r.protected).map((r) => r.id);
  const candidates = records
    .filter((r) => !r.protected)
    .sort((a, b) => toMillis(a.createdAt) - toMillis(b.createdAt) || a.id.localeCompare(b.id));

  if (limit === -1) {
    return { overLimit: [], withinLimit: [...protectedIds, ...candidates.map((r) => r.id)] };
  }
  const slots = Math.max(0, limit - protectedIds.length);
  const kept = candidates.slice(0, slots).map((r) => r.id);
  const over = candidates.slice(slots).map((r) => r.id).reverse();
  return { overLimit: over, withinLimit: [...protectedIds, ...kept] };
}
