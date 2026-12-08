"use client";

import Link from 'next/link';
import { LIMIT_LABELS, type MeteredLimitKey } from '@maat/plans';
import { usePlan } from '@/context/PlanContext';

const fmt = new Intl.NumberFormat('es-MX');

function formatMeterValue(limitKey: MeteredLimitKey, value: number): string {
  if (limitKey === 'storageMB') {
    if (value >= 1024) {
      const gb = value / 1024;
      const decimals = Number.isInteger(gb) ? 0 : 1;
      return `${gb.toLocaleString('es-MX', { maximumFractionDigits: decimals })} GB`;
    }
    return `${fmt.format(value)} MB`;
  }
  return fmt.format(value);
}

const METER_ICONS: Record<MeteredLimitKey, string> = {
  users:
    'M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z',
  branches:
    'M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4',
  activeDevices:
    'M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z',
  catalogItems:
    'M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4',
  crmContacts:
    'M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197',
  serviceOrdersPerMonth:
    'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4',
  aiQueriesPerMonth:
    'M9 3v2m6-2v2M9 19v2m6-2v2M5 9H3m2 6H3m18-6h-2m2 6h-2M7 19h10a2 2 0 002-2V7a2 2 0 00-2-2H7a2 2 0 00-2 2v10a2 2 0 002 2zM9 9h6v6H9V9z',
  storageMB:
    'M4 7v10c0 2.21 3.582 4 8 4s8-1.79 8-4V7M4 7c0 2.21 3.582 4 8 4s8-1.79 8-4M4 7c0-2.21 3.582-4 8-4s8 1.79 8 4m0 5c0 2.21-3.582 4-8 4s-8-1.79-8-4',
};

const METER_DISPLAY_NAMES: Record<MeteredLimitKey, string> = {
  users: 'Usuarios',
  branches: 'Establecimientos',
  activeDevices: 'Cajas activas',
  catalogItems: 'Catálogo',
  crmContacts: 'Clientes',
  serviceOrdersPerMonth: 'Órdenes del mes',
  aiQueriesPerMonth: 'Consultas de IA',
  storageMB: 'Almacenamiento',
};

/** Barra de uso de un limite: aviso al 80% y bloqueo de creacion al 100%. */
export function UsageMeter({
  limitKey,
  label,
  compact = false,
}: {
  limitKey: MeteredLimitKey;
  label?: string;
  compact?: boolean;
}) {
  const { view } = usePlan();
  if (!view) return null;

  const s = view.limitState(limitKey);
  const pct = s.unlimited ? 0 : Math.min(100, Math.round(s.ratio * 100));
  const name = label ?? METER_DISPLAY_NAMES[limitKey] ?? LIMIT_LABELS[limitKey];

  // Con limite de 1, usarlo es lo normal (el dueno, el negocio principal): no se marca como problema.
  const isBlocked = s.status === 'blocked' && s.limit > 1;
  const isWarning = s.status === 'warning' && s.limit > 1;

  const barTone = isBlocked
    ? 'bg-red-400'
    : isWarning
      ? 'bg-amber-400'
      : 'bg-primary';

  const iconTone = isBlocked
    ? 'bg-red-500/12 text-red-400 border-red-500/25'
    : isWarning
      ? 'bg-amber-500/12 text-amber-300 border-amber-500/25'
      : 'bg-white/[0.04] text-slate-300 border-white/[0.08]';

  const containerTone = isBlocked
    ? 'border-red-500/30 bg-red-500/[0.05]'
    : isWarning
      ? 'border-amber-500/30 bg-amber-500/[0.04]'
      : 'border-white/[0.07] bg-[#0D131D]/90';

  if (compact) {
    return (
      <div className="flex flex-col gap-1.5" data-usage={limitKey} data-status={s.status}>
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="font-medium text-slate-200">{name}</span>
          <span className="tabular-nums text-slate-400">
            {formatMeterValue(limitKey, s.used)} / {s.unlimited ? 'Ilimitado' : formatMeterValue(limitKey, s.limit)}
          </span>
        </div>
        <div
          className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]"
          role="progressbar"
          aria-label={name}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
        >
          <div
            className={`h-full rounded-full transition-[width] duration-300 ease-out motion-reduce:transition-none ${s.unlimited ? 'bg-primary/35 w-full' : barTone}`}
            style={s.unlimited ? undefined : { width: `${pct}%` }}
          />
        </div>
      </div>
    );
  }

  return (
    <div
      className={`flex flex-col justify-between gap-3.5 rounded-2xl border p-4 transition-colors duration-200 ${containerTone}`}
      data-usage={limitKey}
      data-status={s.status}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${iconTone}`}>
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d={METER_ICONS[limitKey]} />
          </svg>
        </div>
        <div className="min-w-0">
          <p className="text-sm font-medium leading-tight text-slate-200">{name}</p>
          <p
            className={`text-xs tabular-nums ${
              isBlocked ? 'font-semibold text-red-300' : isWarning ? 'font-semibold text-amber-300' : 'text-slate-400'
            }`}
          >
            {s.unlimited ? 'Sin límite en tu plan' : isBlocked ? 'Al tope' : isWarning ? `Cerca · ${pct}%` : `${pct}% utilizado`}
          </p>
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex items-baseline justify-between gap-2 tabular-nums">
          <span className="font-heading text-xl font-semibold tracking-tight text-white">
            {formatMeterValue(limitKey, s.used)}
          </span>
          <span className="text-xs font-medium text-slate-400">
            / {s.unlimited ? 'Ilimitado' : formatMeterValue(limitKey, s.limit)}
          </span>
        </div>

        <div
          className="h-2 w-full overflow-hidden rounded-full bg-white/[0.08]"
          role="progressbar"
          aria-label={name}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
        >
          <div
            className={`h-full rounded-full transition-[width] duration-300 ease-out motion-reduce:transition-none ${
              s.unlimited ? 'bg-primary/30' : barTone
            }`}
            style={{ width: s.unlimited ? '100%' : `${pct}%` }}
          />
        </div>
      </div>

      {s.message && s.status !== 'ok' && s.limit > 1 && (
        <p className={`text-xs leading-relaxed ${isBlocked ? 'text-red-300' : 'text-amber-300'}`}>
          {s.message}{' '}
          {isBlocked && (
            <Link
              href="/admin/plan#planes"
              className="font-semibold text-white underline underline-offset-2 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded"
            >
              Mejorar plan
            </Link>
          )}
        </p>
      )}
    </div>
  );
}

/** Banner no bloqueante con los limites al 80% o mas. */
export function LimitWarnings() {
  const { view } = usePlan();
  const warnings = view?.warnings() ?? [];
  if (!warnings.length) return null;
  const hasBlocked = warnings.some((w) => w.status === 'blocked');

  return (
    <div
      role="status"
      className={`mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-sm ${
        hasBlocked
          ? 'border-red-500/35 bg-red-500/10 text-red-100'
          : 'border-amber-500/35 bg-amber-500/10 text-amber-100'
      }`}
    >
      <div className="flex items-start gap-3 min-w-0">
        <svg
          className={`mt-0.5 h-5 w-5 shrink-0 ${hasBlocked ? 'text-red-400' : 'text-amber-400'}`}
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          aria-hidden="true"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={1.9}
            d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
          />
        </svg>
        <div className="flex flex-col gap-0.5">
          {warnings.map((w) => (
            <p key={w.key} className="leading-snug">
              {w.message}
            </p>
          ))}
        </div>
      </div>
      <Link
        href="/admin/plan"
        className="inline-flex min-h-[36px] shrink-0 items-center rounded-xl border border-white/15 bg-white/[0.06] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-white/[0.12] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        Ver mi plan
      </Link>
    </div>
  );
}
