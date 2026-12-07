import { describe, expect, it } from 'vitest';
import { buildDeterministicEventId, getEventMetricUpdates } from './metrics';
import { DomainEventSchema, PaletteCatalogEntrySchema } from './schemas';

const base = {
  eventId: 'e1',
  businessId: 'b1',
  sourceId: 'o1',
  occurredAt: '2026-12-01T00:00:00.000Z',
};

describe('eventos y metricas', () => {
  it('eventId determinista; resenas una por orden', () => {
    expect(buildDeterministicEventId('sale.completed', ' s1 ')).toBe('sale.completed:s1:1');
    expect(buildDeterministicEventId('review.created', 'o9', 3)).toBe('review.created:o9');
    expect(() => buildDeterministicEventId('sale.completed', '  ')).toThrow();
  });

  it('servicio a tiempo suma tres contadores', () => {
    const ev = DomainEventSchema.parse({
      ...base,
      type: 'service.completed',
      payload: { onTime: true, hasEstimatedDelivery: true },
    });
    expect(getEventMetricUpdates(ev).map((u) => u.metricKey)).toEqual([
      'services_completed',
      'deliveries_total',
      'on_time_deliveries',
    ]);
  });

  it('cancelar una venta revierte cantidades', () => {
    const ev = DomainEventSchema.parse({
      ...base,
      type: 'order.cancelled',
      payload: { cancelledEventType: 'sale.completed', quantity: 4 },
    });
    expect(getEventMetricUpdates(ev)).toEqual([
      { metricKey: 'products_sold', op: 'delta', value: -4, periodScoped: true },
      { metricKey: 'sales_count', op: 'delta', value: -1, periodScoped: true },
    ]);
  });

  it('rechaza eventos desconocidos y paletas con colores invalidos', () => {
    expect(DomainEventSchema.safeParse({ ...base, type: 'hack', payload: {} }).success).toBe(false);
    expect(
      PaletteCatalogEntrySchema.safeParse({ name: 'X', minPlan: 'free', light: {}, dark: {}, status: 'approved' })
        .success
    ).toBe(false);
  });
});
