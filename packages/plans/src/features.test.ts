import { describe, expect, it } from 'vitest';
import {
  FEATURE_MIN_PLAN,
  PLAN_IDS,
  getRewardsEntitlements,
  hasFeature,
  isPlanAtLeast,
  minimumPlanForFeature,
  type FeatureKey,
} from './index';

describe('isPlanAtLeast', () => {
  it('ordena free < starter < pro < enterprise', () => {
    expect(isPlanAtLeast('pro', 'starter')).toBe(true);
    expect(isPlanAtLeast('starter', 'pro')).toBe(false);
    expect(isPlanAtLeast('enterprise', 'enterprise')).toBe(true);
  });
});

describe('funciones por plan', () => {
  it('Free trae lo minimo para operar: POS, sin internet, fiado, marketplace basico', () => {
    for (const f of [
      'pos.quickSale',
      'pos.offline',
      'pos.digitalTicket',
      'crm.credit',
      'inventory.stock',
      'serviceOrders.basic',
      'marketplace.basicProfile',
    ] as FeatureKey[]) {
      expect(hasFeature('free', f)).toBe(true);
    }
  });

  it('web desde Starter (Free es solo movil)', () => {
    expect(hasFeature('free', 'web.access')).toBe(false);
    expect(hasFeature('starter', 'web.access')).toBe(true);
  });

  it('cada celda suma respecto al plan anterior', () => {
    expect(minimumPlanForFeature('pos.cashCut')).toBe('starter');
    expect(minimumPlanForFeature('pos.returns')).toBe('pro');
    expect(minimumPlanForFeature('pos.priceRules')).toBe('enterprise');
    expect(minimumPlanForFeature('inventory.kardex')).toBe('pro');
    expect(minimumPlanForFeature('inventory.serialNumbers')).toBe('enterprise');
    expect(minimumPlanForFeature('serviceOrders.signature')).toBe('starter');
    expect(minimumPlanForFeature('crm.whatsappReminders')).toBe('starter');
    expect(minimumPlanForFeature('roles.custom')).toBe('pro');
    expect(minimumPlanForFeature('audit.log')).toBe('enterprise');
    expect(minimumPlanForFeature('export.csv')).toBe('starter');
    expect(minimumPlanForFeature('export.xlsx')).toBe('pro');
    expect(minimumPlanForFeature('export.api')).toBe('enterprise');
    expect(minimumPlanForFeature('branding.logoOnTickets')).toBe('enterprise');
    expect(minimumPlanForFeature('rewards.cityRanking')).toBe('pro');
  });

  it('ningun POS de cobro esta detras de un plan de pago', () => {
    for (const f of ['pos.quickSale', 'pos.offline'] as FeatureKey[]) {
      expect(FEATURE_MIN_PLAN[f]).toBe('free');
    }
  });

  it('un plan superior conserva todo lo del inferior', () => {
    for (const feature of Object.keys(FEATURE_MIN_PLAN) as FeatureKey[]) {
      const min = FEATURE_MIN_PLAN[feature];
      const idx = PLAN_IDS.indexOf(min);
      for (const plan of PLAN_IDS.slice(idx)) {
        expect(hasFeature(plan, feature)).toBe(true);
      }
    }
  });
});

describe('getRewardsEntitlements (puente con el modulo de recompensas)', () => {
  it('deriva tier de paletas, marca y trofeo de ranking del plan', () => {
    expect(getRewardsEntitlements('free')).toMatchObject({
      rewards_palette_tier: 'free',
      rewards_share_unbranded: false,
      rewards_ranking_trophy: false,
    });
    expect(getRewardsEntitlements('starter')).toMatchObject({
      rewards_palette_tier: 'starter',
      rewards_share_unbranded: true,
      rewards_ranking_trophy: false,
    });
    expect(getRewardsEntitlements('pro').rewards_ranking_trophy).toBe(true);
  });

  it('los cupos de badges crecen con el plan', () => {
    const counts = PLAN_IDS.map((p) => getRewardsEntitlements(p).rewards_featured_badges);
    expect([...counts].sort((a, b) => a - b)).toEqual(counts);
    expect(getRewardsEntitlements('free').rewards_ticket_badges).toBe(0);
  });
});
