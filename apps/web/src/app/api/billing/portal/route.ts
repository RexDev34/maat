import { NextResponse } from 'next/server';
import { ApiError, handleApi, readJson, requireSafeId, requireUser } from '@/lib/server/http';
import { assertTenantOwner } from '@/lib/server/tenant';
import { appOrigin, getStripe } from '@/lib/server/billing';

export const runtime = 'nodejs';

/** Customer Portal: metodo de pago, facturas y cancelacion. */
export const POST = handleApi(async (req) => {
  const user = await requireUser(req);
  const body = await readJson(req);
  const { tenant } = await assertTenantOwner(user, requireSafeId(body.businessId));
  if (typeof tenant.stripeCustomerId !== 'string' || !tenant.stripeCustomerId.startsWith('cus_')) {
    throw new ApiError(409, 'Aún no tienes un método de pago registrado. Contrata un plan primero.');
  }
  const configuration = (process.env.STRIPE_PORTAL_CONFIGURATION_ID || '').trim();
  const session = await getStripe().billingPortal.sessions.create({
    customer: tenant.stripeCustomerId,
    return_url: `${appOrigin()}/admin/plan`,
    locale: 'es',
    ...(/^bpc_[A-Za-z0-9]+$/.test(configuration) ? { configuration } : {}),
  });
  return NextResponse.json({ url: session.url });
});
