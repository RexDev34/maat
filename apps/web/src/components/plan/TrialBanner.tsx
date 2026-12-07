"use client";

import Link from 'next/link';
import { usePlan } from '@/context/PlanContext';

/** Banner de la prueba de Pro con dias restantes y avisos de gracia por falta de pago. */
export function TrialBanner() {
  const { status } = usePlan();
  if (!status) return null;
  if (status.trial.active) {
    const d = status.trial.daysRemaining;
    return (
      <div role="status" className="mb-4 rounded-xl border border-primary/40 bg-primary/10 p-3 text-sm flex flex-wrap items-center justify-between gap-2">
        <span>
          Te {d === 1 ? 'queda 1 día' : `quedan ${d} días`} de Pro. Al terminar pasas a Free y conservas todo.
        </span>
        <Link href="/admin/plan" className="font-semibold underline">
          Elegir plan
        </Link>
      </div>
    );
  }
  if (status.subscriptionStatus === 'past_due' && status.billing.graceEndsAt) {
    const until = new Date(status.billing.graceEndsAt).toLocaleDateString('es-MX', { day: 'numeric', month: 'long' });
    return (
      <div role="alert" className="mb-4 rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-sm flex flex-wrap items-center justify-between gap-2">
        <span>No pudimos cobrar tu plan. Actualiza tu método de pago antes del {until} para no pasar a Free.</span>
        <Link href="/admin/plan" className="font-semibold underline">
          Actualizar pago
        </Link>
      </div>
    );
  }
  return null;
}
