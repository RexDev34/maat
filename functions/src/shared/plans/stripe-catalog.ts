// GENERADO desde packages/plans/src por scripts/sync-to-functions.mjs. NO EDITAR A MANO.
import type { AddOnId, AddOns } from './limits';
import type { PlanId } from './plans';

export type BillingInterval = 'monthly' | 'annual';
export type PaidPlanId = Exclude<PlanId, 'free'>;

/** Variables de entorno (o secretos de Functions) que contienen los price_id de Stripe. */
export const STRIPE_PLAN_PRICE_ENV: Readonly<Record<PaidPlanId, Record<BillingInterval, string>>> = Object.freeze({
  starter: { monthly: 'STRIPE_PRICE_STARTER_MONTHLY', annual: 'STRIPE_PRICE_STARTER_ANNUAL' },
  pro: { monthly: 'STRIPE_PRICE_PRO_MONTHLY', annual: 'STRIPE_PRICE_PRO_ANNUAL' },
  enterprise: { monthly: 'STRIPE_PRICE_ENTERPRISE_MONTHLY', annual: 'STRIPE_PRICE_ENTERPRISE_ANNUAL' },
});

export const STRIPE_ADDON_PRICE_ENV: Readonly<Record<AddOnId, string>> = Object.freeze({
  extraUser: 'STRIPE_PRICE_ADDON_USER',
  extraBranch: 'STRIPE_PRICE_ADDON_BRANCH',
  aiQueries200: 'STRIPE_PRICE_ADDON_AI200',
  storage10GB: 'STRIPE_PRICE_ADDON_STORAGE10GB',
});

export interface SubscriptionItemInput {
  priceId: string;
  quantity?: number | null;
}

export interface ParsedSubscriptionItems {
  planId: PaidPlanId | null;
  interval: BillingInterval | null;
  addOns: AddOns;
  unknownPriceIds: string[];
}

export interface PriceCatalog {
  planByPrice: Record<string, { planId: PaidPlanId; interval: BillingInterval }>;
  addOnByPrice: Record<string, AddOnId>;
  priceFor(planId: PaidPlanId, interval: BillingInterval): string | null;
  priceForAddOn(addOn: AddOnId): string | null;
  parseItems(items: readonly SubscriptionItemInput[]): ParsedSubscriptionItems;
}

function readEnv(env: Record<string, string | undefined>, key: string): string | null {
  const value = env[key];
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return /^price_[A-Za-z0-9]+$/.test(trimmed) ? trimmed : null;
}

/** Construye el mapeo price_id -> planId / addOnId. Los precios (montos) se leen de Stripe. */
export function buildPriceCatalog(env: Record<string, string | undefined>): PriceCatalog {
  const planByPrice: PriceCatalog['planByPrice'] = {};
  const addOnByPrice: PriceCatalog['addOnByPrice'] = {};
  const planPrices: Partial<Record<PaidPlanId, Partial<Record<BillingInterval, string>>>> = {};
  const addOnPrices: Partial<Record<AddOnId, string>> = {};

  for (const [planId, byInterval] of Object.entries(STRIPE_PLAN_PRICE_ENV) as Array<
    [PaidPlanId, Record<BillingInterval, string>]
  >) {
    for (const [interval, envKey] of Object.entries(byInterval) as Array<[BillingInterval, string]>) {
      const price = readEnv(env, envKey);
      if (!price) continue;
      planByPrice[price] = { planId, interval };
      (planPrices[planId] ??= {})[interval] = price;
    }
  }
  // Precios heredados (suscripciones existentes antes de esta tabla): solo para reconocer el plan,
  // nunca para vender. Formato: STRIPE_PRICE_LEGACY_MAP="price_a:starter,price_b:pro:annual".
  for (const entry of (env.STRIPE_PRICE_LEGACY_MAP ?? '').split(',')) {
    const [price, plan, interval] = entry.trim().split(':');
    if (!price || !/^price_[A-Za-z0-9]+$/.test(price) || planByPrice[price]) continue;
    if (plan !== 'starter' && plan !== 'pro' && plan !== 'enterprise') continue;
    planByPrice[price] = { planId: plan, interval: interval === 'annual' ? 'annual' : 'monthly' };
  }
  for (const [addOn, envKey] of Object.entries(STRIPE_ADDON_PRICE_ENV) as Array<[AddOnId, string]>) {
    const price = readEnv(env, envKey);
    if (!price) continue;
    addOnByPrice[price] = addOn;
    addOnPrices[addOn] = price;
  }

  return {
    planByPrice,
    addOnByPrice,
    priceFor: (planId, interval) => planPrices[planId]?.[interval] ?? null,
    priceForAddOn: (addOn) => addOnPrices[addOn] ?? null,
    parseItems(items) {
      const result: ParsedSubscriptionItems = { planId: null, interval: null, addOns: {}, unknownPriceIds: [] };
      for (const item of items) {
        const plan = planByPrice[item.priceId];
        const addOn = addOnByPrice[item.priceId];
        const qty = typeof item.quantity === 'number' && item.quantity > 0 ? Math.floor(item.quantity) : 1;
        if (plan) {
          result.planId = plan.planId;
          result.interval = plan.interval;
        } else if (addOn) {
          result.addOns[addOn] = (result.addOns[addOn] ?? 0) + qty;
        } else {
          result.unknownPriceIds.push(item.priceId);
        }
      }
      return result;
    },
  };
}
