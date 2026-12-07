import { NextResponse } from 'next/server';
import { isPlanId, sanitizeAddOns, type BillingInterval, type PaidPlanId } from '@maat/plans';
import { ApiError, handleApi, readJson, requireSafeId, requireUser } from '@/lib/server/http';
import { assertTenantOwner, toDate } from '@/lib/server/tenant';
import { appOrigin, ensureCustomer, getStripe, priceCatalog, subscriptionItemsFor, taxRates } from '@/lib/server/billing';

export const runtime = 'nodejs';

const TWO_DAYS_MS = 2 * 24 * 60 * 60 * 1000;

/**
 * Crea una sesion de Stripe Checkout para contratar un plan (y add-ons) por primera vez.
 * Si el tenant ya tiene suscripcion, se usa POST /api/billing/subscription.
 */
export const POST = handleApi(async (req) => {
  const user = await requireUser(req);
  const body = await readJson(req);
  const businessId = requireSafeId(body.businessId);
  const planId = typeof body.planId === 'string' ? body.planId.trim().toLowerCase() : '';
  const interval: BillingInterval = body.interval === 'annual' ? 'annual' : 'monthly';
  if (!isPlanId(planId) || planId === 'free') throw new ApiError(400, 'Plan inválido.');

  const { tenantId, tenant } = await assertTenantOwner(user, businessId);
  if (tenant.stripeSubscriptionId) {
    throw new ApiError(409, 'Ya tienes una suscripción activa. Cambia de plan desde Mi plan.', { code: 'HAS_SUBSCRIPTION' });
  }

  const catalog = priceCatalog();
  const planPrice = catalog.priceFor(planId as PaidPlanId, interval);
  if (!planPrice) {
    throw new ApiError(
      409,
      planId === 'enterprise'
        ? 'Enterprise se contrata por cotización. Escríbenos y te preparamos una propuesta.'
        : 'Este plan no está disponible para compra en este momento.',
      { code: planId === 'enterprise' ? 'ENTERPRISE_QUOTE' : 'PRICE_NOT_CONFIGURED' }
    );
  }

  const requested = (body.addOns && typeof body.addOns === 'object' ? body.addOns : {}) as Record<string, unknown>;
  const addOns = sanitizeAddOns(planId, requested);
  if (Number(requested.extraBranch) > 0 && !addOns.extraBranch) {
    throw new ApiError(400, 'Starter no incluye sucursales adicionales. Para una segunda sucursal sube a Pro.');
  }

  const customer = await ensureCustomer(tenantId, tenant, user.email);
  const rates = taxRates();
  const lineItems = subscriptionItemsFor(planPrice, addOns).map((item) => ({ ...item, ...(rates ? { tax_rates: rates } : {}) }));

  // Si esta en la prueba local de Pro, el cobro empieza cuando termina la prueba (no pierde dias).
  const trialEnd = toDate(tenant.trialEndsAt);
  const keepTrial =
    tenant.subscriptionStatus === 'trialing' && trialEnd && trialEnd.getTime() - Date.now() > TWO_DAYS_MS;

  const origin = appOrigin();
  const session = await getStripe().checkout.sessions.create({
    mode: 'subscription',
    customer,
    client_reference_id: tenantId,
    line_items: lineItems,
    success_url: `${origin}/admin/plan?checkout=success`,
    cancel_url: `${origin}/admin/plan?checkout=cancel`,
    metadata: { tenantId, planId, interval },
    subscription_data: {
      metadata: { tenantId, businessId: tenantId },
      ...(keepTrial ? { trial_end: Math.floor(trialEnd!.getTime() / 1000) } : {}),
    },
    locale: 'es',
  });

  return NextResponse.json({ url: session.url });
});
