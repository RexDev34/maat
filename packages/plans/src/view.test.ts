import { describe, expect, it } from 'vitest';
import { createPlanView, getEffectiveLimits, type PlanStatus } from './index';

function status(planId: PlanStatus['planId'], usage: Partial<PlanStatus['usage']> = {}): PlanStatus {
  return {
    businessId: 'b', tenantId: 'b', isMainBranch: true, branchOverLimit: false,
    planId, planName: planId, subscriptionStatus: 'free', limits: getEffectiveLimits(planId), addOns: {},
    usage: { users: 1, branches: 1, activeDevices: 0, catalogItems: 0, crmContacts: 0, serviceOrders: 0, aiQueries: 0, storageBytes: 0, periodKey: 'm', periodEnd: '', ...usage },
    storageBlocked: false,
    trial: { active: false, endsAt: null, daysRemaining: 0, canStart: false },
    billing: { isOwner: true, hasCustomer: false, hasSubscription: false, interval: null, currentPeriodEnd: null, cancelAtPeriodEnd: false, pendingPlanId: null, pendingChangeAt: null, graceEndsAt: null },
  };
}

describe('createPlanView (usePlan)', () => {
  it('can(feature) segun el plan', () => {
    expect(createPlanView(status('free')).can('web.access')).toBe(false);
    expect(createPlanView(status('starter')).can('web.access')).toBe(true);
  });

  it('remaining y check del registro N+1', () => {
    const v = createPlanView(status('free', { catalogItems: 99 }));
    expect(v.remaining('catalogItems')).toBe(1);
    expect(v.check('catalogItems').allowed).toBe(true);
    expect(v.check('catalogItems', 2).allowed).toBe(false);
  });

  it('aviso al 80% y bloqueo al 100% con mensaje y plan sugerido', () => {
    const warn = createPlanView(status('free', { crmContacts: 160 })).limitState('crmContacts');
    expect(warn.status).toBe('warning');
    expect(warn.message).toContain('160 de 200');
    const blocked = createPlanView(status('free', { catalogItems: 100 })).check('catalogItems');
    expect(blocked.allowed).toBe(false);
    expect(blocked.upgradeTo).toBe('starter');
    expect(blocked.message).toContain('Mejora a Starter');
  });

  it('almacenamiento se mide en MB', () => {
    const v = createPlanView(status('free', { storageBytes: 190 * 1024 * 1024 }));
    expect(v.limitState('storageMB')).toMatchObject({ used: 190, status: 'warning' });
  });

  it('ilimitado nunca avisa', () => {
    const v = createPlanView(status('pro', { crmContacts: 999999 }));
    expect(v.limitState('crmContacts')).toMatchObject({ unlimited: true, status: 'ok', message: null });
  });

  it('warnings() lista solo lo que esta al 80% o mas', () => {
    const v = createPlanView(status('free', { catalogItems: 85, aiQueries: 10 }));
    expect(v.warnings().map((w) => w.key)).toEqual(['catalogItems', 'aiQueriesPerMonth']);
  });

  it('el dueno en Free (1 de 1 usuarios) no genera aviso permanente, pero si bloquea crear otro', () => {
    const v = createPlanView(status('free'));
    expect(v.warnings()).toEqual([]);
    expect(v.check('users').allowed).toBe(false);
  });
});
