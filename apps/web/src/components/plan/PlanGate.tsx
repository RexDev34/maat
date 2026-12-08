"use client";

import Link from 'next/link';
import { PLAN_NAMES, type FeatureKey } from '@maat/plans';
import { usePlan } from '@/context/PlanContext';

/**
 * Barrera para funciones fuera del plan: muestra el plan minimo y lleva a mejorar.
 * La seguridad real esta en el servidor; esto es solo UX.
 */
export function PlanGate({
  feature,
  children,
  fallback,
  compact = false,
}: {
  feature: FeatureKey;
  children: React.ReactNode;
  fallback?: React.ReactNode;
  compact?: boolean;
}) {
  const { can, view } = usePlan();
  if (can(feature)) return <>{children}</>;
  if (fallback) return <>{fallback}</>;
  const minPlan = view ? PLAN_NAMES[view.minimumPlanFor(feature)] : '';

  return (
    <div
      role="note"
      data-plan-gate={feature}
      className={`rounded-2xl border border-white/[0.08] bg-[#111722] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] ${
        compact ? 'p-4 text-sm' : 'p-6'
      } flex flex-col items-start gap-3`}
    >
      <div className="flex items-center gap-2.5">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-primary/25 bg-primary/10 text-primary">
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={1.9}
              d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
            />
          </svg>
        </div>
        <p className="font-heading text-base font-semibold text-white">Disponible desde {minPlan}</p>
      </div>
      {!compact && (
        <p className="text-sm leading-relaxed text-slate-300">
          Mejora tu plan para activar esta función en tu negocio. Todos tus datos se conservan.
        </p>
      )}
      <Link
        href="/admin/plan#planes"
        className="inline-flex min-h-[40px] items-center rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-[#06120E] transition-colors hover:bg-[#2EFFCE] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-[#111722]"
      >
        Ver planes
      </Link>
    </div>
  );
}
