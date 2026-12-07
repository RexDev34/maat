import { NextResponse } from 'next/server';
import { PLAN_NAMES, trialDaysRemaining } from '@maat/plans';
import { handleApi, requireSafeId, requireUser } from '@/lib/server/http';
import { assertMember, db, limitsOf, planIdOf, readUsage, toDate } from '@/lib/server/tenant';

export const runtime = 'nodejs';

/**
 * Estado del plan para web y movil (contrato de usePlan). Cualquier miembro puede leerlo;
 * los datos de cobro (canStartTrial, cliente de Stripe) solo se calculan para el dueno.
 */
export const GET = handleApi(async (req) => {
  const user = await requireUser(req);
  const businessId = requireSafeId(new URL(req.url).searchParams.get('businessId'));
  const { tenantId, tenant, business, isOwner } = await assertMember(user, businessId);

  const planId = planIdOf(tenant);
  const usage = await readUsage(tenantId, tenant);
  const trialEndsAt = toDate(tenant.trialEndsAt);
  const trialing = tenant.subscriptionStatus === 'trialing' && trialEndsAt != null;
  let canStartTrial = false;
  if (isOwner && planId === 'free' && !tenant.stripeSubscriptionId) {
    const account = (await db().collection('users').doc(user.uid).get()).data();
    canStartTrial = account?.trialUsed !== true;
  }
  const iso = (v: unknown) => toDate(v)?.toISOString() ?? null;

  return NextResponse.json({
    businessId,
    tenantId,
    isMainBranch: tenantId === businessId,
    branchOverLimit: business.overLimit === true,
    planId,
    planName: PLAN_NAMES[planId],
    subscriptionStatus: tenant.subscriptionStatus ?? 'free',
    limits: limitsOf(tenant),
    addOns: tenant.addOns ?? {},
    usage,
    storageBlocked: tenant.storageBlocked === true,
    trial: {
      active: trialing,
      endsAt: trialing ? trialEndsAt!.toISOString() : null,
      daysRemaining: trialing ? trialDaysRemaining(trialEndsAt!, new Date()) : 0,
      canStart: canStartTrial,
    },
    billing: {
      isOwner,
      hasCustomer: typeof tenant.stripeCustomerId === 'string',
      hasSubscription: typeof tenant.stripeSubscriptionId === 'string',
      interval: tenant.billingInterval ?? null,
      currentPeriodEnd: iso(tenant.currentPeriodEnd),
      cancelAtPeriodEnd: tenant.cancelAtPeriodEnd === true,
      pendingPlanId: tenant.pendingPlanId ?? null,
      pendingChangeAt: iso(tenant.pendingChangeAt),
      graceEndsAt: iso(tenant.graceEndsAt),
    },
  });
});
