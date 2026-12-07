import type { DomainEvent, DomainEventType } from './schemas';

export interface MetricUpdate {
  metricKey: string;
  op: 'delta' | 'set';
  value: number;
  /** Whether a monthly bucket `{metricKey}_{yyyyMM}` should also be updated. */
  periodScoped: boolean;
}

export const EVENT_METRIC_KEYS: Record<DomainEventType, readonly string[]> = {
  'service.completed': ['services_completed', 'deliveries_total', 'on_time_deliveries'],
  'order.delivered': ['orders_delivered'],
  'sale.completed': ['products_sold', 'sales_count'],
  'customer.created': ['customers_unique'],
  'customer.returned': ['customers_recurring'],
  'review.created': ['reviews_count', 'reviews_rating_sum'],
  'inventory.adjusted': ['products_in_stock', 'stockout_days'],
  'module.configured': ['modules_configured'],
  'order.cancelled': [
    'services_completed',
    'deliveries_total',
    'on_time_deliveries',
    'orders_delivered',
    'products_sold',
    'sales_count',
  ],
  'activity.day': ['streak_days'],
};

/**
 * Deterministic eventId so retries never duplicate counts.
 * Reviews are keyed strictly once per order: `review.created:{orderId}`.
 */
export function buildDeterministicEventId(type: DomainEventType, sourceId: string, version = 1): string {
  const cleanSource = sourceId.trim();
  if (!cleanSource) {
    throw new Error('sourceId is required to build a deterministic eventId');
  }
  if (type === 'review.created') {
    return `review.created:${cleanSource}`;
  }
  return `${type}:${cleanSource}:${version}`;
}

const delta = (metricKey: string, value: number, periodScoped = true): MetricUpdate => ({
  metricKey,
  op: 'delta',
  value,
  periodScoped,
});

export function getEventMetricUpdates(event: DomainEvent): MetricUpdate[] {
  switch (event.type) {
    case 'service.completed': {
      const updates = [delta('services_completed', 1)];
      if (event.payload.hasEstimatedDelivery) {
        updates.push(delta('deliveries_total', 1));
        if (event.payload.onTime) updates.push(delta('on_time_deliveries', 1));
      }
      return updates;
    }
    case 'order.delivered':
      return [delta('orders_delivered', 1)];
    case 'sale.completed':
      return [delta('products_sold', event.payload.quantity), delta('sales_count', 1)];
    case 'customer.created':
      return [delta('customers_unique', 1)];
    case 'customer.returned':
      return [delta('customers_recurring', 1)];
    case 'review.created':
      return [delta('reviews_count', 1), delta('reviews_rating_sum', event.payload.rating)];
    case 'inventory.adjusted': {
      const updates: MetricUpdate[] = [
        { metricKey: 'products_in_stock', op: 'set', value: event.payload.productsInStock, periodScoped: false },
      ];
      if (event.payload.isStockoutDay) updates.push(delta('stockout_days', 1));
      return updates;
    }
    case 'module.configured':
      return [delta('modules_configured', 1, false)];
    case 'order.cancelled': {
      const { cancelledEventType, wasOnTime, hadEstimatedDelivery, quantity } = event.payload;
      if (cancelledEventType === 'service.completed') {
        const updates = [delta('services_completed', -1)];
        if (hadEstimatedDelivery !== false) {
          updates.push(delta('deliveries_total', -1));
          if (wasOnTime) updates.push(delta('on_time_deliveries', -1));
        }
        return updates;
      }
      if (cancelledEventType === 'order.delivered') {
        return [delta('orders_delivered', -1)];
      }
      return [delta('products_sold', -(quantity ?? 0)), delta('sales_count', -1)];
    }
    case 'activity.day':
      return [
        {
          metricKey: 'streak_days',
          op: event.payload.active ? 'delta' : 'set',
          value: event.payload.active ? 1 : 0,
          periodScoped: false,
        },
      ];
  }
}
