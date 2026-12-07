import { NextResponse } from 'next/server';
import type Stripe from 'stripe';
import {
  ADD_ON_IDS,
  isPlanId,
  planRank,
  sanitizeAddOns,
  type AddOns,
  type BillingInterval,
  type PaidPlanId,
  type PlanId,
} from '@maat/plans';
import { ApiError, handleApi, readJson, requireSafeId, requireUser } from '@/lib/server/http';
import { assertTenantOwner, db } from '@/lib/server/tenant';
import { getStripe, priceCatalog, syncTenantFromSubscription, taxRates } from '@/lib/server/billing';

export const runtime = 'nodejs';

const idOf = (v: string | { id: string } | null | undefined) => (!v ? null : typeof v === 'string' ? v : v.id);

/**
 * Cambia plan y/o add-ons de una suscripcion existente.
 * - Subir (plan mayor o mas add-ons): inmediato con prorrateo cobrado al momento.
 * - Bajar (plan menor, menos add-ons o de anual a mensual): al final del periodo con Subscription Schedule.
 * - planId 'free': cancela al final del periodo.
 */
export const POST = handleApi(async (req) => {
  const user = await requireUser(req);
  const body = await readJson(req);
  const businessId = requireSafeId(body.businessId);
  const { tenantId, tenant } = await assertTenantOwner(user, businessId);
  const subscriptionId = tenant.stripeSubscriptionId;
  if (typeof subscriptionId !== 'string') {
    throw new ApiError(409, 'No tienes una suscripción activa. Contrata un plan primero.', { code: 'NO_SUBSCRIPTION' });
  }

  const stripe = getStripe();
  const catalog = priceCatalog();
  const sub = await stripe.subscriptions.retrieve(subscriptionId);
  const items = sub.items.data.map((i) => ({ id: i.id, priceId: idOf(i.price)!, quantity: i.quantity ?? 1 }));
  const current = catalog.parseItems(items);
  if (!current.planId) throw new ApiError(500, 'No se reconoce el plan actual de la suscripción.');

  const target = (typeof body.planId === 'string' ? body.planId.trim().toLowerCase() : current.planId) as PlanId;
  if (!isPlanId(target)) throw new ApiError(400, 'Plan inválido.');

  if (target === 'free') {
    await stripe.subscriptions.update(sub.id, { cancel_at_period_end: true });
    await db().collection('businesses').doc(tenantId).set({ pendingPlanId: 'free', cancelAtPeriodEnd: true }, { merge: true });
    return NextResponse.json({ ok: true, effective: 'period_end' });
  }

  const interval: BillingInterval =
    body.interval === 'annual' || body.interval === 'monthly' ? body.interval : current.interval ?? 'monthly';
  const planPrice = catalog.priceFor(target as PaidPlanId, interval);
  if (!planPrice) throw new ApiError(409, 'Ese plan no está disponible para compra. Escríbenos para cotizar.');

  const requested = body.addOns && typeof body.addOns === 'object' ? (body.addOns as Record<string, unknown>) : current.addOns;
  const addOns = sanitizeAddOns(target, requested);
  if (Number((requested as AddOns).extraBranch) > 0 && !addOns.extraBranch) {
    throw new ApiError(400, 'Starter no incluye sucursales adicionales. Para una segunda sucursal sube a Pro.');
  }

  const isDowngrade =
    planRank(target) < planRank(current.planId) ||
    (current.interval === 'annual' && interval === 'monthly') ||
    ADD_ON_IDS.some((a) => (addOns[a] ?? 0) < (current.addOns[a] ?? 0));

  const rates = taxRates();
  const withTax = <T extends object>(item: T) => (rates ? { ...item, tax_rates: rates } : item);

  if (!isDowngrade) {
    if (sub.schedule) await stripe.subscriptionSchedules.release(idOf(sub.schedule)!);
    const planItem = items.find((i) => catalog.planByPrice[i.priceId]);
    const update: Stripe.SubscriptionUpdateParams.Item[] = [withTax({ id: planItem!.id, price: planPrice })];
    for (const addOn of ADD_ON_IDS) {
      const price = catalog.priceForAddOn(addOn);
      const existing = items.find((i) => catalog.addOnByPrice[i.priceId] === addOn);
      const qty = addOns[addOn] ?? 0;
      if (existing && qty === 0) update.push({ id: existing.id, deleted: true });
      else if (existing) update.push({ id: existing.id, quantity: qty });
      else if (qty > 0) {
        if (!price) throw new ApiError(503, 'Ese complemento aún no está disponible para compra.');
        update.push(withTax({ price, quantity: qty }));
      }
    }
    await stripe.subscriptions.update(sub.id, {
      items: update,
      proration_behavior: 'always_invoice',
      cancel_at_period_end: false,
    });
    await syncTenantFromSubscription(sub.id);
    await db().collection('businesses').doc(tenantId).set({ pendingPlanId: null }, { merge: true });
    return NextResponse.json({ ok: true, effective: 'now' });
  }

  // Bajar: fase actual intacta + fase nueva que empieza cuando termina el periodo.
  const schedule = sub.schedule
    ? await stripe.subscriptionSchedules.retrieve(idOf(sub.schedule)!)
    : await stripe.subscriptionSchedules.create({ from_subscription: sub.id });
  const nowSec = Math.floor(Date.now() / 1000);
  const currentPhase =
    schedule.phases.find((p) => p.start_date <= nowSec && p.end_date > nowSec) ?? schedule.phases[0];
  if (!currentPhase) throw new ApiError(500, 'No se pudo programar el cambio de plan.');

  const nextItems = [{ price: planPrice, quantity: 1 }];
  for (const addOn of ADD_ON_IDS) {
    const qty = addOns[addOn] ?? 0;
    const price = catalog.priceForAddOn(addOn);
    if (qty > 0 && price) nextItems.push({ price, quantity: qty });
  }

  await stripe.subscriptionSchedules.update(schedule.id, {
    end_behavior: 'release',
    phases: [
      {
        items: currentPhase.items.map((i) => withTax({ price: idOf(i.price)!, quantity: i.quantity ?? 1 })),
        start_date: currentPhase.start_date,
        end_date: currentPhase.end_date,
      },
      {
        items: nextItems.map(withTax),
        duration: { interval: interval === 'annual' ? 'year' : 'month', interval_count: 1 },
      },
    ],
  });
  await db()
    .collection('businesses')
    .doc(tenantId)
    .set({ pendingPlanId: target, pendingAddOns: addOns, pendingChangeAt: new Date(currentPhase.end_date * 1000) }, { merge: true });
  return NextResponse.json({ ok: true, effective: 'period_end', effectiveAt: new Date(currentPhase.end_date * 1000).toISOString() });
});
