"use client";

import Link from 'next/link';
import { LIMIT_LABELS, type MeteredLimitKey } from '@maat/plans';
import { usePlan } from '@/context/PlanContext';

const fmt = new Intl.NumberFormat('es-MX');

/** Barra de uso de un limite: aviso al 80% y bloqueo de creacion al 100%. */
export function UsageMeter({ limitKey, label }: { limitKey: MeteredLimitKey; label?: string }) {
  const { view } = usePlan();
  if (!view) return null;
  const s = view.limitState(limitKey);
  const pct = s.unlimited ? 0 : Math.min(100, Math.round(s.ratio * 100));
  const tone = s.status === 'blocked' ? 'bg-red-500' : s.status === 'warning' ? 'bg-amber-500' : 'bg-primary';
  const name = label ?? LIMIT_LABELS[limitKey];
  return (
    <div className="flex flex-col gap-1" data-usage={limitKey} data-status={s.status}>
      <div className="flex justify-between text-sm">
        <span className="capitalize">{name}</span>
        <span className="tabular-nums text-muted-foreground">
          {fmt.format(s.used)} / {s.unlimited ? 'Ilimitado' : fmt.format(s.limit)}
        </span>
      </div>
      <div
        className="h-2 w-full overflow-hidden rounded-full bg-muted"
        role="progressbar"
        aria-label={name}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
      >
        <div className={`h-full ${tone}`} style={{ width: `${s.unlimited ? 0 : pct}%` }} />
      </div>
      {s.message && s.status !== 'ok' && s.limit > 1 && (
        <p className={`text-xs ${s.status === 'blocked' ? 'text-red-500' : 'text-amber-600'}`}>
          {s.message}{' '}
          {s.status === 'blocked' && (
            <Link href="/admin/plan" className="underline font-semibold">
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
  return (
    <div role="status" className="mb-4 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm flex flex-col gap-1">
      {warnings.map((w) => (
        <p key={w.key}>{w.message}</p>
      ))}
      <Link href="/admin/plan" className="font-semibold underline self-start">
        Ver mi plan
      </Link>
    </div>
  );
}
