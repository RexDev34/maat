import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  createPlanView,
  type FeatureKey,
  type LimitState,
  type MeteredLimitKey,
  type PlanStatus,
  type PlanView,
} from '@maat/plans';
import { API_BASE_URL } from '../services/serviceOrders';

/**
 * usePlan() para la app movil. Misma logica que la web (createPlanView de @maat/plans); el estado
 * viene de GET /api/plan. La app aun no tiene auth propia: recibe `getIdToken` por props.
 * El plan Free funciona completo en movil (POS, sin internet, fiado, catalogo basico).
 */
export interface PlanContextValue {
  status: PlanStatus | null;
  view: PlanView | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  can: (feature: FeatureKey) => boolean;
  remaining: (key: MeteredLimitKey) => number;
  check: (key: MeteredLimitKey, units?: number) => LimitState | null;
}

const PlanContext = createContext<PlanContextValue | null>(null);

export async function fetchPlanStatus(businessId: string, idToken: string): Promise<PlanStatus> {
  const res = await fetch(`${API_BASE_URL}/api/plan?businessId=${encodeURIComponent(businessId)}`, {
    headers: { Authorization: `Bearer ${idToken}` },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body?.error || 'No se pudo cargar tu plan.');
  return body as PlanStatus;
}

export function PlanProvider({
  businessId,
  getIdToken,
  children,
}: {
  businessId: string | null;
  getIdToken: () => Promise<string | null>;
  children: ReactNode;
}) {
  const [status, setStatus] = useState<PlanStatus | null>(null);
  const [loading, setLoading] = useState(Boolean(businessId));
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!businessId) {
      setStatus(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Inicia sesión para ver tu plan.');
      setStatus(await fetchPlanStatus(businessId, token));
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [businessId, getIdToken]);

  useEffect(() => {
    void load();
  }, [load]);

  const value = useMemo<PlanContextValue>(() => {
    const view = status ? createPlanView(status) : null;
    return {
      status,
      view,
      loading,
      error,
      refresh: load,
      can: (feature) => (view ? view.can(feature) : true),
      remaining: (key) => (view ? view.remaining(key) : Infinity),
      check: (key, units = 1) => (view ? view.check(key, units) : null),
    };
  }, [status, loading, error, load]);

  return <PlanContext.Provider value={value}>{children}</PlanContext.Provider>;
}

export function usePlan(): PlanContextValue {
  const ctx = useContext(PlanContext);
  if (!ctx) throw new Error('usePlan debe usarse dentro de <PlanProvider>.');
  return ctx;
}
