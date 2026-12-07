import { NextResponse } from 'next/server';
import { ADD_ON_IDS, PLAN_IDS, type BillingInterval, type PaidPlanId } from '@maat/plans';
import { handleApi } from '@/lib/server/http';
import { getStripe, priceCatalog } from '@/lib/server/billing';

export const runtime = 'nodejs';

interface PriceView { priceId: string; amount: number | null; currency: string; interval: string | null }
let cache: { at: number; body: unknown } | null = null;
const TTL_MS = 60 * 60 * 1000;

/** Precios vigentes leidos de Stripe (cache 1 h). En codigo no hay montos. */
export const GET = handleApi(async () => {
  if (cache && Date.now() - cache.at < TTL_MS) return NextResponse.json(cache.body);
  const stripe = getStripe();
  const catalog = priceCatalog();
  const view = async (priceId: string | null): Promise<PriceView | null> => {
    if (!priceId) return null;
    const p = await stripe.prices.retrieve(priceId);
    if (!p.active) return null;
    return { priceId, amount: p.unit_amount, currency: p.currency, interval: p.recurring?.interval ?? null };
  };
  const plans: Record<string, Partial<Record<BillingInterval, PriceView | null>>> = {};
  for (const plan of PLAN_IDS.filter((p) => p !== 'free') as PaidPlanId[]) {
    plans[plan] = {
      monthly: await view(catalog.priceFor(plan, 'monthly')),
      annual: await view(catalog.priceFor(plan, 'annual')),
    };
  }
  const addOns: Record<string, PriceView | null> = {};
  for (const a of ADD_ON_IDS) addOns[a] = await view(catalog.priceForAddOn(a));
  const body = { plans, addOns, taxIncluded: false };
  cache = { at: Date.now(), body };
  return NextResponse.json(body);
});
