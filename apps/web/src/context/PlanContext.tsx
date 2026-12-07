"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  createPlanView,
  type FeatureKey,
  type LimitState,
  type MeteredLimitKey,
  type PlanStatus,
  type PlanView,
} from '@maat/plans';
import { useAuth } from '@/components/auth/AuthProvider';
import { fetchPlanStatus } from '@/lib/subscriptions';

/**
 * Contrato de usePlan() (web). La logica vive en @maat/plans (createPlanView); aqui solo se
 * carga el estado del servidor. Componentes de UI: src/components/plan/*.
 */
export interface PlanContextValue {
  status: PlanStatus | null;
  view: PlanView | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  /** Funcion incluida en el plan. Mientras carga devuelve true para no parpadear barreras. */
  can: (feature: FeatureKey) => boolean;
  remaining: (key: MeteredLimitKey) => number;
  check: (key: MeteredLimitKey, units?: number) => LimitState | null;
}

const PlanContext = createContext<PlanContextValue | null>(null);

export function PlanProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const businessId = user?.currentBusinessId || '';
  const [status, setStatus] = useState<PlanStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [settledVersion, setSettledVersion] = useState(-1);
  const forceRef = useRef(false);

  useEffect(() => {
    if (!businessId) return;
    let active = true;
    const force = forceRef.current;
    forceRef.current = false;
    fetchPlanStatus(businessId, { force })
      .then((next) => {
        if (!active) return;
        setStatus(next);
        setError(null);
      })
      .catch((err: Error) => {
        if (active) setError(err.message || 'No se pudo cargar tu plan.');
      })
      .finally(() => {
        if (active) setSettledVersion(version);
      });
    return () => {
      active = false;
    };
  }, [businessId, version]);

  const loading = Boolean(businessId) && settledVersion !== version;
  const load = useCallback(async () => {
    forceRef.current = true;
    setVersion((v) => v + 1);
  }, []);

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
