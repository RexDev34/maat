import { NextResponse } from 'next/server';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { TRIAL_DAYS, getEffectiveLimits, trialEndsAtFrom } from '@maat/plans';
import { ApiError, handleApi, readJson, requireSafeId, requireUser } from '@/lib/server/http';
import { db, getTenant, planIdOf } from '@/lib/server/tenant';

export const runtime = 'nodejs';

/**
 * Activa la prueba de Pro (14 dias, sin tarjeta). Una sola vez por CUENTA del dueno:
 * users/{uid}.trialUsed. Transaccion para que dos clics no den dos pruebas.
 */
export const POST = handleApi(async (req) => {
  const user = await requireUser(req);
  const businessId = requireSafeId((await readJson(req)).businessId);

  const result = await db().runTransaction(async (tx) => {
    const { tenantId, tenant } = await getTenant(businessId, tx);
    if (tenant.ownerId !== user.uid) {
      throw new ApiError(403, 'Solo el dueño de la cuenta puede activar la prueba.');
    }
    const userRef = db().collection('users').doc(user.uid);
    const account = (await tx.get(userRef)).data() ?? {};
    if (account.trialUsed === true) {
      throw new ApiError(409, 'Tu cuenta ya usó la prueba de Pro.', { code: 'TRIAL_ALREADY_USED' });
    }
    if (planIdOf(tenant) !== 'free' || tenant.stripeSubscriptionId) {
      throw new ApiError(409, 'La prueba solo está disponible desde el plan Free.', { code: 'TRIAL_NOT_ELIGIBLE' });
    }

    const now = new Date();
    const endsAt = trialEndsAtFrom(now);
    tx.set(
      db().collection('businesses').doc(tenantId),
      {
        planId: 'pro',
        plan: 'PRO',
        subscriptionStatus: 'trialing',
        trialEndsAt: Timestamp.fromDate(endsAt),
        trialNoticesSent: [],
        addOns: {},
        effectiveLimits: getEffectiveLimits('pro', {}, null),
        planUpdatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
    tx.set(
      userRef,
      {
        trialUsed: true,
        trial: {
          planId: 'pro',
          businessId: tenantId,
          startedAt: Timestamp.fromDate(now),
          endsAt: Timestamp.fromDate(endsAt),
        },
      },
      { merge: true }
    );
    return { tenantId, trialEndsAt: endsAt.toISOString() };
  });

  return NextResponse.json({ ok: true, days: TRIAL_DAYS, ...result });
});
