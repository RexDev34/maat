import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FREE,
  clampFeaturedBadges,
  clampTicketBadges,
  entitlementsForPlan,
  isPaletteAllowed,
  parseEntitlements,
  resolveEffectivePaletteId,
} from './entitlements';

describe('entitlements de Recompensas', () => {
  it('DEFAULT_FREE sale de la tabla de planes (sin TODO pendiente)', () => {
    expect(DEFAULT_FREE).toEqual(entitlementsForPlan('free'));
    expect(DEFAULT_FREE.rewards_palette_tier).toBe('free');
    expect(DEFAULT_FREE.rewards_share_unbranded).toBe(false);
    expect(Object.isFrozen(DEFAULT_FREE)).toBe(true);
  });

  it('parsea metadata valida (strings de Stripe incluidas)', () => {
    expect(
      parseEntitlements({
        rewards_palette_tier: 'PRO',
        rewards_featured_badges: '6',
        rewards_ticket_badges: 2,
        rewards_ranking_trophy: 'true',
        rewards_share_unbranded: false,
      })
    ).toEqual({
      rewards_palette_tier: 'pro',
      rewards_featured_badges: 6,
      rewards_ticket_badges: 2,
      rewards_ranking_trophy: true,
      rewards_share_unbranded: false,
    });
  });

  it('cae a Free campo por campo y avisa', () => {
    const warnings: string[] = [];
    const parsed = parseEntitlements(
      { rewards_palette_tier: 'gold', rewards_featured_badges: '-1', rewards_ranking_trophy: 'yes' },
      (m) => warnings.push(m)
    );
    expect(parsed).toEqual(DEFAULT_FREE);
    expect(warnings).toHaveLength(5);
  });

  it('metadata ausente -> Free', () => {
    expect(parseEntitlements(null)).toEqual(DEFAULT_FREE);
    expect(parseEntitlements([] as never)).toEqual(DEFAULT_FREE);
  });

  it('paleta no permitida se reemplaza por original sin borrar la eleccion (invariante 8)', () => {
    expect(isPaletteAllowed('pro', 'starter')).toBe(false);
    expect(resolveEffectivePaletteId('medianoche', 'pro', 'starter')).toBe('original');
    expect(resolveEffectivePaletteId('medianoche', 'pro', 'enterprise')).toBe('medianoche');
    expect(resolveEffectivePaletteId(null, 'pro', 'pro')).toBe('original');
  });

  it('recorta badges sin mutar el arreglo original', () => {
    const featured = ['a', 'b', 'c', 'd', 'e', 'f'];
    const starter = entitlementsForPlan('starter');
    expect(clampFeaturedBadges(featured, starter)).toHaveLength(starter.rewards_featured_badges);
    expect(clampTicketBadges(featured, DEFAULT_FREE)).toEqual([]);
    expect(featured).toHaveLength(6);
  });
});
