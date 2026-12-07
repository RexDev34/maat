import { describe, expect, it } from 'vitest';
import {
  GRACE_PERIOD_DAYS,
  firstPaymentFailure,
  TRIAL_DAYS,
  buildPriceCatalog,
  resolveSubscriptionState,
  selectOverLimit,
  trialDaysRemaining,
  trialNoticeDue,
  usagePeriod,
} from './index';

const DAY = 24 * 60 * 60 * 1000;

describe('usagePeriod (reinicio de contadores mensuales)', () => {
  it('Free reinicia el dia 1 en America/Mexico_City', () => {
    // 2026-03-01T05:30Z es 2026-02-28 23:30 en CDMX (UTC-6): sigue siendo febrero.
    expect(usagePeriod(new Date('2026-03-01T05:30:00Z')).key).toBe('m-2026-02');
    expect(usagePeriod(new Date('2026-03-01T06:30:00Z')).key).toBe('m-2026-03');
  });

  it('Free expone inicio y fin del mes local', () => {
    const p = usagePeriod(new Date('2026-07-15T12:00:00Z'));
    expect(p.start.toISOString()).toBe('2026-07-01T06:00:00.000Z');
    expect(p.end.toISOString()).toBe('2026-08-01T06:00:00.000Z');
  });

  it('planes de pago usan la fecha de corte de Stripe', () => {
    const start = new Date('2026-07-10T18:00:00Z');
    const end = new Date('2026-08-10T18:00:00Z');
    const p = usagePeriod(new Date('2026-07-20T00:00:00Z'), { start, end });
    expect(p.key).toBe('c-2026-07-10T18:00:00.000Z');
    expect(p.start).toEqual(start);
  });

  it('si el corte de Stripe ya vencio (job atrasado) cae al mes calendario', () => {
    const p = usagePeriod(new Date('2026-09-02T12:00:00Z'), {
      start: new Date('2026-07-10T18:00:00Z'),
      end: new Date('2026-08-10T18:00:00Z'),
    });
    expect(p.key).toBe('m-2026-09');
  });
});

describe('prueba de Pro', () => {
  it('dura 14 dias', () => {
    expect(TRIAL_DAYS).toBe(14);
  });

  it('cuenta dias restantes redondeando hacia arriba', () => {
    const now = new Date('2026-01-01T00:00:00Z');
    expect(trialDaysRemaining(new Date(now.getTime() + 13.2 * DAY), now)).toBe(14);
    expect(trialDaysRemaining(new Date(now.getTime() - DAY), now)).toBe(0);
  });

  it('avisa el dia 10 y el dia 13', () => {
    const start = new Date('2026-01-01T00:00:00Z');
    const ends = new Date(start.getTime() + TRIAL_DAYS * DAY);
    expect(trialNoticeDue(ends, new Date(start.getTime() + 8.5 * DAY))).toBeNull();
    expect(trialNoticeDue(ends, new Date(start.getTime() + 9.5 * DAY))).toBe('day10');
    expect(trialNoticeDue(ends, new Date(start.getTime() + 12.5 * DAY))).toBe('day13');
    expect(trialNoticeDue(ends, new Date(start.getTime() + 14.5 * DAY))).toBeNull();
  });
});

describe('resolveSubscriptionState', () => {
  const now = new Date('2026-05-10T00:00:00Z');

  it('sin suscripcion -> free', () => {
    expect(resolveSubscriptionState({ now })).toEqual({
      planId: 'free',
      subscriptionStatus: 'free',
      graceEndsAt: null,
    });
  });

  it('trialing y active mantienen el plan', () => {
    expect(resolveSubscriptionState({ now, stripeStatus: 'trialing', planId: 'pro' })).toMatchObject({
      planId: 'pro',
      subscriptionStatus: 'trialing',
    });
    expect(resolveSubscriptionState({ now, stripeStatus: 'active', planId: 'starter' })).toMatchObject({
      planId: 'starter',
      subscriptionStatus: 'active',
    });
  });

  it('falta de pago: 7 dias de gracia con el plan activo', () => {
    const failedAt = new Date(now.getTime() - 2 * DAY);
    const state = resolveSubscriptionState({
      now,
      stripeStatus: 'past_due',
      planId: 'pro',
      paymentFailedAt: failedAt,
    });
    expect(GRACE_PERIOD_DAYS).toBe(7);
    expect(state.planId).toBe('pro');
    expect(state.subscriptionStatus).toBe('past_due');
    expect(state.graceEndsAt?.getTime()).toBe(failedAt.getTime() + 7 * DAY);
  });

  it('falta de pago: despues de la gracia pasa a Free', () => {
    const state = resolveSubscriptionState({
      now,
      stripeStatus: 'past_due',
      planId: 'pro',
      paymentFailedAt: new Date(now.getTime() - 8 * DAY),
    });
    expect(state.planId).toBe('free');
    expect(state.subscriptionStatus).toBe('past_due');
  });

  it('cancelada, unpaid o expirada -> free con estado canceled', () => {
    for (const s of ['canceled', 'unpaid', 'incomplete_expired'] as const) {
      expect(resolveSubscriptionState({ now, stripeStatus: s, planId: 'pro' })).toMatchObject({
        planId: 'free',
        subscriptionStatus: 'canceled',
      });
    }
  });

  it('incomplete (primer pago pendiente) no otorga el plan', () => {
    expect(resolveSubscriptionState({ now, stripeStatus: 'incomplete', planId: 'pro' }).planId).toBe('free');
  });
});

describe('selectOverLimit (bajar de plan nunca borra)', () => {
  const recs = [
    { id: 'a', createdAt: 1 },
    { id: 'b', createdAt: 2 },
    { id: 'c', createdAt: 3 },
    { id: 'd', createdAt: 4 },
  ];

  it('marca primero los mas recientes', () => {
    expect(selectOverLimit(recs, 2)).toEqual({ overLimit: ['d', 'c'], withinLimit: ['a', 'b'] });
  });

  it('nunca marca registros protegidos (dueno, sucursal principal)', () => {
    const withProtected = [...recs, { id: 'owner', createdAt: 99, protected: true }];
    const res = selectOverLimit(withProtected, 1);
    expect(res.overLimit).not.toContain('owner');
    expect(res.withinLimit).toContain('owner');
    expect(res.overLimit).toEqual(['d', 'c', 'b', 'a']);
  });

  it('ilimitado o dentro del limite no marca nada', () => {
    expect(selectOverLimit(recs, -1).overLimit).toEqual([]);
    expect(selectOverLimit(recs, 10).overLimit).toEqual([]);
  });
});

describe('buildPriceCatalog (price_id -> planId / addOnId desde variables de entorno)', () => {
  const env = {
    STRIPE_PRICE_STARTER_MONTHLY: 'price_sm',
    STRIPE_PRICE_STARTER_ANNUAL: 'price_sa',
    STRIPE_PRICE_PRO_MONTHLY: 'price_pm',
    STRIPE_PRICE_PRO_ANNUAL: 'price_pa',
    STRIPE_PRICE_ENTERPRISE_MONTHLY: ' ',
    STRIPE_PRICE_ADDON_USER: 'price_u',
    STRIPE_PRICE_ADDON_BRANCH: 'price_b',
    STRIPE_PRICE_ADDON_AI200: 'price_ai',
    STRIPE_PRICE_ADDON_STORAGE10GB: 'price_st',
  };

  it('mapea precios a plan e intervalo', () => {
    const cat = buildPriceCatalog(env);
    expect(cat.planByPrice.price_pa).toEqual({ planId: 'pro', interval: 'annual' });
    expect(cat.addOnByPrice.price_b).toBe('extraBranch');
    expect(cat.priceFor('starter', 'monthly')).toBe('price_sm');
    expect(cat.priceForAddOn('storage10GB')).toBe('price_st');
  });

  it('ignora variables vacias', () => {
    const cat = buildPriceCatalog(env);
    expect(cat.priceFor('enterprise', 'monthly')).toBeNull();
  });

  it('lee items de una suscripcion', () => {
    const cat = buildPriceCatalog(env);
    const parsed = cat.parseItems([
      { priceId: 'price_pm', quantity: 1 },
      { priceId: 'price_u', quantity: 2 },
      { priceId: 'price_b', quantity: 1 },
      { priceId: 'price_unknown', quantity: 4 },
    ]);
    expect(parsed).toEqual({
      planId: 'pro',
      interval: 'monthly',
      addOns: { extraUser: 2, extraBranch: 1 },
      unknownPriceIds: ['price_unknown'],
    });
  });

  it('reconoce precios heredados sin ofrecerlos a la venta', () => {
    const cat = buildPriceCatalog({ ...env, STRIPE_PRICE_LEGACY_MAP: 'price_old1:pro, price_old2:starter:annual, price_bad:gold, nope:pro' });
    expect(cat.planByPrice.price_old1).toEqual({ planId: 'pro', interval: 'monthly' });
    expect(cat.planByPrice.price_old2).toEqual({ planId: 'starter', interval: 'annual' });
    expect(cat.planByPrice.price_bad).toBeUndefined();
    expect(cat.priceFor('pro', 'monthly')).toBe('price_pm');
  });
});

describe('firstPaymentFailure (gracia desde la primera falla)', () => {
  const now = new Date('2026-05-10T00:00:00Z');
  const first = new Date('2026-05-01T00:00:00Z');
  it('los reintentos de Stripe no reinician la gracia', () => {
    expect(firstPaymentFailure({ stripeStatus: 'past_due', previousStatus: 'past_due', previousFailedAt: first, eventFailedAt: now, now })).toEqual(first);
  });
  it('la primera falla toma la fecha del evento', () => {
    expect(firstPaymentFailure({ stripeStatus: 'past_due', previousStatus: 'active', previousFailedAt: null, eventFailedAt: first, now })).toEqual(first);
  });
  it('al pagar se limpia', () => {
    expect(firstPaymentFailure({ stripeStatus: 'active', previousStatus: 'past_due', previousFailedAt: first, now })).toBeNull();
  });
  it('un ciclo nuevo de fallas (tras pagar) empieza de nuevo', () => {
    expect(firstPaymentFailure({ stripeStatus: 'past_due', previousStatus: 'active', previousFailedAt: first, eventFailedAt: now, now })).toEqual(now);
  });
});
