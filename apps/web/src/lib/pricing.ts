"use client";

import { useEffect, useState } from 'react';
import type { BillingInterval, PaidPlanId } from '@maat/plans';

/**
 * Precios publicos leidos de Stripe por GET /api/billing/prices (cache 1 h en servidor).
 * La web nunca escribe montos a mano: lo que ve el usuario es lo que Stripe cobra.
 */
export interface PriceView {
  priceId: string;
  amount: number | null;
  currency: string;
  interval: string | null;
}
export interface PricesResponse {
  plans: Partial<Record<PaidPlanId, Partial<Record<BillingInterval, PriceView | null>>>>;
  addOns: Record<string, PriceView | null>;
  taxIncluded: boolean;
}

let pending: Promise<PricesResponse | null> | null = null;

export function fetchPublicPrices(): Promise<PricesResponse | null> {
  pending ??= fetch('/api/billing/prices')
    .then((r) => (r.ok ? (r.json() as Promise<PricesResponse>) : null))
    .catch(() => null)
    .then((res) => {
      if (!res) pending = null; // reintentar en la siguiente carga
      return res;
    });
  return pending;
}

export function usePublicPrices(): { prices: PricesResponse | null; loading: boolean } {
  const [state, setState] = useState<{ prices: PricesResponse | null; loading: boolean }>({ prices: null, loading: true });
  useEffect(() => {
    let active = true;
    fetchPublicPrices().then((prices) => active && setState({ prices, loading: false }));
    return () => {
      active = false;
    };
  }, []);
  return state;
}

/** Monto formateado en MXN sin decimales. `perMonthOfYear` divide un precio anual entre 12. */
export function formatPrice(price: PriceView | null | undefined, perMonthOfYear = false): string | null {
  if (!price || price.amount == null) return null;
  const amount = perMonthOfYear ? price.amount / 12 : price.amount;
  return new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: price.currency.toUpperCase(),
    maximumFractionDigits: 0,
  }).format(amount / 100);
}

/** Precio mensual a mostrar de un plan (anual = equivalente mensual). */
export function planMonthlyPrice(
  prices: PricesResponse | null,
  plan: PaidPlanId,
  interval: BillingInterval = 'monthly'
): string | null {
  const p = prices?.plans?.[plan]?.[interval];
  return formatPrice(p, interval === 'annual');
}
