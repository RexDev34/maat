import { describe, expect, it } from 'vitest';
import { evaluate } from './evaluate';
import { AchievementDefinitionSchema, type AchievementDefinition } from './schemas';

const NOW = '2026-12-01T12:00:00.000Z';

function def(partial: Partial<AchievementDefinition> = {}): AchievementDefinition {
  return AchievementDefinitionSchema.parse({
    key: 'services_delivered',
    name: 'Servicios entregados',
    description: 'Servicios concluidos y entregados',
    category: 'servicio',
    metric: 'services_completed',
    aggregation: 'count',
    status: 'active',
    version: 2,
    tiers: [
      { level: 'bronze', threshold: 10 },
      { level: 'silver', threshold: 50 },
      { level: 'gold', threshold: 100 },
      { level: 'platinum', threshold: 250 },
      { level: 'diamond', threshold: 500 },
    ],
    ...partial,
  });
}

describe('evaluate - count', () => {
  it('no desbloquea nada por debajo del primer umbral', () => {
    const r = evaluate(def(), 9, null, { now: NOW });
    expect(r.newTiers).toEqual([]);
    expect(r.progress).toMatchObject({ value: 9, tier: null, unlocked: [] });
  });

  it('cruza varios umbrales en orden canonico y registra defVersion', () => {
    const r = evaluate(def(), 120, null, { now: NOW });
    expect(r.newTiers).toEqual(['bronze', 'silver', 'gold']);
    expect(r.progress.tier).toBe('gold');
    expect(r.progress.unlocked.every((u) => u.defVersion === 2 && u.at === NOW)).toBe(true);
  });

  it('respeta el orden aunque los tiers vengan desordenados', () => {
    const shuffled = def({
      tiers: [
        { level: 'gold', threshold: 100 },
        { level: 'bronze', threshold: 10 },
        { level: 'silver', threshold: 50 },
      ],
    });
    expect(evaluate(shuffled, 100, null, { now: NOW }).newTiers).toEqual(['bronze', 'silver', 'gold']);
  });

  it('no devuelve tiers ya desbloqueados', () => {
    const first = evaluate(def(), 60, null, { now: NOW });
    const second = evaluate(def(), 110, first.progress, { now: NOW });
    expect(second.newTiers).toEqual(['gold']);
    expect(second.progress.unlocked.map((u) => u.level)).toEqual(['bronze', 'silver', 'gold']);
  });

  it('nunca revoca lo desbloqueado si el valor baja (invariante 6)', () => {
    const first = evaluate(def(), 60, null, { now: NOW });
    const after = evaluate(def(), 3, first.progress, { now: NOW });
    expect(after.newTiers).toEqual([]);
    expect(after.progress.tier).toBe('silver');
    expect(after.progress.unlocked).toHaveLength(2);
  });

  it('una definicion retirada o en borrador no desbloquea pero conserva lo ganado', () => {
    const first = evaluate(def(), 15, null, { now: NOW });
    const retired = evaluate(def({ status: 'retired' }), 600, first.progress, { now: NOW });
    expect(retired.newTiers).toEqual([]);
    expect(retired.progress.tier).toBe('bronze');
    expect(evaluate(def({ status: 'draft' }), 600, null, { now: NOW }).newTiers).toEqual([]);
  });

  it('no muta el progreso recibido', () => {
    const first = evaluate(def(), 15, null, { now: NOW });
    const snapshot = JSON.parse(JSON.stringify(first.progress));
    evaluate(def(), 600, first.progress, { now: NOW });
    expect(first.progress).toEqual(snapshot);
  });

  it('valores invalidos cuentan como 0', () => {
    expect(evaluate(def(), Number.NaN, null, { now: NOW }).progress.value).toBe(0);
    expect(evaluate(def(), -50, null, { now: NOW }).progress.value).toBe(0);
  });
});

describe('evaluate - ratio, streak y rank', () => {
  it('ratio exige muestras minimas', () => {
    const ratio = def({
      aggregation: 'ratio',
      minSamples: 20,
      tiers: [{ level: 'bronze', threshold: 0.9 }],
    });
    expect(evaluate(ratio, { value: 19, samples: 19, isSum: true }, null, { now: NOW }).newTiers).toEqual([]);
    expect(evaluate(ratio, { value: 19, samples: 20, isSum: true }, null, { now: NOW }).newTiers).toEqual([
      'bronze',
    ]);
  });

  it('ratio sin muestras no desbloquea', () => {
    const ratio = def({ aggregation: 'ratio', tiers: [{ level: 'bronze', threshold: 0 }] });
    expect(evaluate(ratio, { value: 1, samples: 0 }, null, { now: NOW }).newTiers).toEqual([]);
  });

  it('racha rota vuelve a 0 sin revocar', () => {
    const streak = def({ aggregation: 'streak', tiers: [{ level: 'bronze', threshold: 7 }] });
    const won = evaluate(streak, 7, null, { now: NOW });
    const broken = evaluate(streak, { value: 7, broken: true }, won.progress, { now: NOW });
    expect(broken.progress.value).toBe(0);
    expect(broken.progress.tier).toBe('bronze');
  });

  it('rank desbloquea cuando la posicion es menor o igual al umbral', () => {
    const rank = def({
      aggregation: 'rank',
      tiers: [
        { level: 'gold', threshold: 1 },
        { level: 'silver', threshold: 3 },
        { level: 'bronze', threshold: 10 },
      ],
    });
    expect(evaluate(rank, { value: 0, rank: 2 }, null, { now: NOW }).newTiers).toEqual(['bronze', 'silver']);
    expect(evaluate(rank, { value: 0, rank: null }, null, { now: NOW }).newTiers).toEqual([]);
  });
});
