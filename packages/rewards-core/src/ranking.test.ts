import { describe, expect, it } from 'vitest';
import { bayesianRating, normalizeCitySlug, normalizeMetric, score } from './ranking';

describe('ranking por ciudad', () => {
  it('promedio bayesiano evita que 3 resenas de 5.0 ganen a 300 de 4.8', () => {
    const few = bayesianRating(5, 3, 4.2, 20);
    const many = bayesianRating(4.8, 300, 4.2, 20);
    expect(many).toBeGreaterThan(few);
  });

  it('sin datos ni prior devuelve 0', () => {
    expect(bayesianRating(5, 0, 4, 0)).toBe(0);
  });

  it('normaliza contra el maximo del grupo', () => {
    expect(normalizeMetric(50, 100)).toBe(0.5);
    expect(normalizeMetric(150, 100)).toBe(1);
    expect(normalizeMetric(10, 0)).toBe(0);
  });

  it('score pondera los cuatro factores en [0, 1]', () => {
    const s = score(
      { bayesianRating: 5, servicesNormalized: 1, onTimeRatio: 1, recurringNormalized: 1 },
      { rating: 0.4, services: 0.3, onTime: 0.2, recurring: 0.1 }
    );
    expect(s).toBeCloseTo(1, 10);
  });

  it('slug de ciudad + estado sin acentos ni puntos', () => {
    expect(normalizeCitySlug('Tijuana', 'B.C.')).toBe('tijuana-bc');
    expect(normalizeCitySlug('San Andrés Cholula', 'Puebla')).toBe('san-andres-cholula-puebla');
    expect(normalizeCitySlug('', 'Jalisco')).toBeNull();
  });
});
