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
      <div
        role="status"
        className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/30 bg-gradient-to-r from-[#0E241F] via-[#111B24] to-[#111722] px-4 py-3 text-sm text-slate-100"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-primary/30 bg-primary/15 text-primary">
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.9} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>
          <p className="leading-snug">
            <span className="font-semibold text-white">
              Te {d === 1 ? 'queda 1 día' : `quedan ${d} días`} de prueba Pro.
            </span>{' '}
            <span className="text-slate-300">Al terminar pasas a Free y conservas todos tus datos.</span>
          </p>
        </div>
        <Link
          href="/admin/plan#planes"
          className="inline-flex min-h-[36px] shrink-0 items-center rounded-xl bg-primary px-3.5 py-1.5 text-xs font-semibold text-[#06120E] transition-colors hover:bg-[#2EFFCE] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B0E14]"
        >
          Elegir plan
        </Link>
      </div>
    );
  }

  if (status.subscriptionStatus === 'past_due' && status.billing.graceEndsAt) {
    const until = new Date(status.billing.graceEndsAt).toLocaleDateString('es-MX', {
      day: 'numeric',
      month: 'long',
    });
    return (
      <div
        role="alert"
        className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-500/40 bg-red-500/12 px-4 py-3 text-sm text-red-100"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-red-400/35 bg-red-500/20 text-red-300">
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.9} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>
          <p className="leading-snug">
            <span className="font-semibold text-white">No pudimos cobrar tu plan.</span>{' '}
            <span className="text-red-100/90">
              Actualiza tu método de pago antes del {until} para mantener tu plan activo.
            </span>
          </p>
        </div>
        <Link
          href="/admin/plan"
          className="inline-flex min-h-[36px] shrink-0 items-center rounded-xl border border-red-300/40 bg-red-500/25 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-red-500/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300"
        >
          Actualizar pago
        </Link>
      </div>
    );
  }

  return null;
}
