"use client";

import Link from 'next/link';
import { PLAN_NAMES, type FeatureKey } from '@maat/plans';
import { usePlan } from '@/context/PlanContext';

/**
 * Barrera para funciones fuera del plan: muestra el plan minimo y lleva a mejorar.
 * La seguridad real esta en el servidor; esto es solo UX. Diseno visual: Agy.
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
      className={`rounded-xl border border-border bg-card/60 ${compact ? 'p-3 text-sm' : 'p-6'} flex flex-col items-start gap-3`}
    >
      <p className="font-semibold">Disponible desde {minPlan}</p>
      {!compact && (
        <p className="text-muted-foreground text-sm">Mejora tu plan para usar esta función. Tus datos se conservan.</p>
      )}
      <Link href="/admin/plan" className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">
        Mejorar plan
      </Link>
    </div>
  );
}
