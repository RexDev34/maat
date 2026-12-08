"use client";

import { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  ADD_ONS,
  ADD_ON_IDS,
  METERED_LIMITS,
  PLAN_ENTITLEMENTS,
  PLAN_IDS,
  PLAN_NAMES,
  planHighlights,
  planRank,
  sanitizeAddOns,
  type AddOnId,
  type AddOns,
  type BillingInterval,
  type Entitlements,
  type ExportLevel,
  type MarketplaceLevel,
  type PlanId,
} from '@maat/plans';
import { useAuth } from '@/components/auth/AuthProvider';
import { formatPrice, usePublicPrices, type PriceView } from '@/lib/pricing';
import { usePlan } from '@/context/PlanContext';
import { UsageMeter } from '@/components/plan/UsageMeter';
import {
  changeSubscription,
  openBillingPortal,
  startCheckout,
  startProTrial,
} from '@/lib/subscriptions';

const money = (p?: PriceView | null, perMonthOfYear = false) => formatPrice(p, perMonthOfYear);

const PLAN_DESCRIPTIONS: Record<PlanId, string> = {
  free: 'Operación desde la app móvil para iniciar tu negocio sin costo.',
  starter: 'Panel web, control diario y catálogo amplio para 1 establecimiento.',
  pro: 'Multi-sucursal, clientes y órdenes sin límite para crecer con orden.',
  enterprise: 'Escala corporativa con acceso API, múltiples sedes y control total.',
};

const EXPORT_LABELS: Record<ExportLevel, string> = {
  none: 'No incluida',
  csv: 'CSV',
  xlsx: 'Excel (.xlsx)',
  api: 'API y reportes programados',
};

const MARKETPLACE_LABELS: Record<MarketplaceLevel, string> = {
  basic: 'Perfil básico',
  orders: 'Pedidos en línea',
  featured: 'Destacado',
  brand: 'Página de marca',
};

const ADD_ON_EFFECT_LABELS: Record<AddOnId, string> = {
  extraUser: '+1 usuario adicional en tu equipo',
  extraBranch: '+1 establecimiento y +2 cajas activas',
  aiQueries200: '+200 consultas de IA al mes',
  storage10GB: '+10 GB de almacenamiento en la nube',
};

interface ComparisonRow {
  id: string;
  label: string;
  render: (e: Readonly<Entitlements>) => string | boolean;
}

const COMPARISON_GROUPS: Array<{ title: string; rows: ComparisonRow[] }> = [
  {
    title: 'Capacidad operativa',
    rows: [
      { id: 'users', label: 'Usuarios', render: (e) => formatLimitCell(e.users) },
      { id: 'branches', label: 'Establecimientos (negocios o sucursales)', render: (e) => formatLimitCell(e.branches) },
      { id: 'activeDevices', label: 'Cajas abiertas a la vez', render: (e) => formatLimitCell(e.activeDevices) },
      { id: 'catalogItems', label: 'Productos y servicios', render: (e) => formatLimitCell(e.catalogItems) },
      { id: 'photosPerItem', label: 'Fotos por producto', render: (e) => formatLimitCell(e.photosPerItem) },
      { id: 'serviceOrdersPerMonth', label: 'Órdenes de servicio al mes', render: (e) => formatLimitCell(e.serviceOrdersPerMonth) },
      { id: 'crmContacts', label: 'Clientes en CRM', render: (e) => formatLimitCell(e.crmContacts) },
      { id: 'storageMB', label: 'Almacenamiento', render: (e) => formatStorageCell(e.storageMB) },
    ],
  },
  {
    title: 'Plataforma, análisis y equipo',
    rows: [
      { id: 'web', label: 'Panel administrativo web', render: (e) => e.web },
      { id: 'reportHistoryDays', label: 'Historial de reportes', render: (e) => formatHistoryCell(e.reportHistoryDays) },
      { id: 'aiQueriesPerMonth', label: 'Consultas de IA al mes', render: (e) => formatLimitCell(e.aiQueriesPerMonth) },
      { id: 'export', label: 'Exportación de datos', render: (e) => EXPORT_LABELS[e.export] },
      { id: 'customRoles', label: 'Roles y permisos personalizados', render: (e) => e.customRoles },
    ],
  },
  {
    title: 'Marketplace y marca',
    rows: [
      { id: 'marketplace', label: 'Presencia en Marketplace', render: (e) => MARKETPLACE_LABELS[e.marketplace] },
      { id: 'palettes', label: 'Paletas de marca', render: (e) => formatLimitCell(e.palettes) },
      { id: 'noWatermark', label: 'Sin marca de agua de MAAT', render: (e) => !e.brandingWatermark },
    ],
  },
];

const numFmt = new Intl.NumberFormat('es-MX');

function formatLimitCell(value: number): string {
  return value === -1 ? 'Ilimitado' : numFmt.format(value);
}

function formatStorageCell(mb: number): string {
  if (mb === -1) return 'Ilimitado';
  if (mb >= 1024) {
    const gb = mb / 1024;
    return `${gb.toLocaleString('es-MX', { maximumFractionDigits: Number.isInteger(gb) ? 0 : 1 })} GB`;
  }
  return `${numFmt.format(mb)} MB`;
}

function formatHistoryCell(days: number): string {
  if (days === -1) return 'Ilimitado';
  if (days === 365) return '1 año';
  return `${numFmt.format(days)} días`;
}

function formatDateMX(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' });
}

function PlanSkeleton() {
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 pb-10" role="status" aria-label="Cargando información de tu plan">
      <div className="rounded-3xl border border-white/[0.08] bg-[#111722] p-6 sm:p-8">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-3">
            <div className="h-8 w-48 animate-pulse rounded-xl bg-white/[0.08]" />
            <div className="h-4 w-72 max-w-full animate-pulse rounded-lg bg-white/[0.05]" />
          </div>
          <div className="h-11 w-52 animate-pulse rounded-xl bg-white/[0.07]" />
        </div>
      </div>

      <div className="rounded-3xl border border-white/[0.08] bg-[#111722] p-6">
        <div className="mb-5 h-6 w-40 animate-pulse rounded-lg bg-white/[0.08]" />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 8 }).map((_, idx) => (
            <div key={idx} className="h-32 animate-pulse rounded-2xl border border-white/[0.06] bg-white/[0.03]" />
          ))}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, idx) => (
          <div key={idx} className="h-[420px] animate-pulse rounded-3xl border border-white/[0.07] bg-[#111722]" />
        ))}
      </div>
    </div>
  );
}

export default function MyPlanRoute() {
  return (
    <Suspense fallback={<PlanSkeleton />}>
      <MyPlanPage />
    </Suspense>
  );
}

function MyPlanPage() {
  const { user } = useAuth();
  const businessId = user?.currentBusinessId || '';
  const { status, view, loading, error, refresh } = usePlan();
  const params = useSearchParams();
  const [intervalChoice, setBillingInterval] = useState<BillingInterval | null>(null);
  const { prices, loading: pricesLoading } = usePublicPrices();
  const [busy, setBusy] = useState<string | null>(null);
  const [actionMessage, setMessage] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);
  const [draft, setAddOnDraft] = useState<AddOns | null>(null);
  const [dismissedNotice, setDismissedNotice] = useState(false);

  const interval: BillingInterval = intervalChoice ?? status?.billing.interval ?? 'monthly';
  const addOnDraft: AddOns = useMemo(() => draft ?? status?.addOns ?? {}, [draft, status?.addOns]);

  const checkout = params.get('checkout');
  useEffect(() => {
    if (checkout !== 'success') return;
    const t = setTimeout(() => void refresh(), 4000);
    return () => clearTimeout(t);
  }, [checkout, refresh]);

  const checkoutNotice =
    checkout === 'success'
      ? { type: 'ok' as const, text: 'Listo. Estamos activando tu plan; puede tardar unos segundos en reflejarse.' }
      : checkout === 'cancel'
        ? { type: 'error' as const, text: 'No se completó el pago. Tu plan actual no cambió.' }
        : params.get('bienvenida') === '1'
          ? { type: 'ok' as const, text: 'Tu negocio está listo. Empiezas en Free y puedes probar Pro 14 días sin tarjeta.' }
          : null;

  const message = actionMessage ?? (dismissedNotice ? null : checkoutNotice);

  const isOwner = status?.billing.isOwner ?? false;
  const currentPlan = status?.planId ?? 'free';

  const run = async (key: string, action: () => Promise<void>) => {
    setBusy(key);
    setMessage(null);
    try {
      await action();
    } catch (err) {
      setMessage({ type: 'error', text: (err as Error).message });
    } finally {
      setBusy(null);
    }
  };

  const choosePlan = (planId: PlanId) =>
    run(`plan-${planId}`, async () => {
      if (planId === 'free') {
        if (!status?.billing.hasSubscription) return;
        const res = await changeSubscription(businessId, 'free');
        setMessage({
          type: 'ok',
          text:
            res.effective === 'period_end'
              ? 'Tu plan pasará a Free al terminar el periodo pagado. Tus datos se conservan.'
              : 'Cambio a Free aplicado.',
        });
      } else if (status?.billing.hasSubscription) {
        const res = await changeSubscription(businessId, planId, {
          interval,
          addOns: sanitizeAddOns(planId, addOnDraft),
        });
        setMessage({
          type: 'ok',
          text:
            res.effective === 'now'
              ? `Ya tienes ${PLAN_NAMES[planId]}. Se cobró la diferencia proporcional.`
              : `Cambiarás a ${PLAN_NAMES[planId]} al terminar tu periodo actual. Lo que exceda quedará en solo lectura, sin borrarse.`,
        });
      } else {
        window.location.href = await startCheckout(businessId, planId, interval, sanitizeAddOns(planId, addOnDraft));
        return;
      }
      await refresh();
    });

  const saveAddOns = () =>
    run('addons', async () => {
      if (!status?.billing.hasSubscription) {
        setMessage({
          type: 'error',
          text: 'Primero contrata un plan; podrás agregar complementos en el mismo pago.',
        });
        return;
      }
      const res = await changeSubscription(businessId, currentPlan, {
        addOns: sanitizeAddOns(currentPlan, addOnDraft),
      });
      setMessage({
        type: 'ok',
        text:
          res.effective === 'now'
            ? 'Complementos actualizados y activos.'
            : 'Los cambios en complementos aplicarán al terminar tu periodo actual.',
      });
      setAddOnDraft(null);
      await refresh();
    });

  const allowedAddOns = useMemo(
    () => ADD_ON_IDS.filter((id) => ADD_ONS[id].plans.includes(currentPlan)),
    [currentPlan]
  );

  // Real savings percentage derived strictly from Stripe prices when both monthly and annual exist.
  const annualSavingsPct = useMemo(() => {
    for (const pid of ['pro', 'starter'] as const) {
      const m = prices?.plans?.[pid]?.monthly?.amount;
      const a = prices?.plans?.[pid]?.annual?.amount;
      if (typeof m === 'number' && typeof a === 'number' && m > 0 && a > 0 && a < m * 12) {
        const pct = Math.round((1 - a / (m * 12)) * 100);
        if (pct > 0) return pct;
      }
    }
    return null;
  }, [prices]);

  const hasAddOnChanges = useMemo(() => {
    if (!status) return false;
    return allowedAddOns.some((id) => (addOnDraft[id] ?? 0) !== (status.addOns[id] ?? 0));
  }, [allowedAddOns, addOnDraft, status]);

  const addOnMonthlyTotal = useMemo(() => {
    let sum = 0;
    let currency: string | null = null;
    for (const id of allowedAddOns) {
      const qty = addOnDraft[id] ?? 0;
      if (qty <= 0) continue;
      const p = prices?.addOns?.[id];
      if (!p || p.amount == null) return null;
      sum += p.amount * qty;
      currency = p.currency;
    }
    if (sum === 0 || !currency) return null;
    return formatPrice({ priceId: 'sum', amount: sum, currency, interval: 'month' });
  }, [allowedAddOns, addOnDraft, prices]);

  const updateAddOnQty = (id: AddOnId, next: number) => {
    const clamped = Math.max(0, Math.min(50, Math.floor(Number.isFinite(next) ? next : 0)));
    setAddOnDraft({ ...addOnDraft, [id]: clamped });
  };

  if (loading && !status) return <PlanSkeleton />;

  if (error && !status) {
    return (
      <div className="mx-auto max-w-2xl rounded-3xl border border-red-500/30 bg-[#111722] p-8 text-center shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-red-500/30 bg-red-500/12 text-red-400">
          <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
        </div>
        <h1 className="font-heading text-xl font-semibold text-white">No pudimos cargar tu plan</h1>
        <p className="mt-2 text-sm text-slate-300">{error}</p>
        <button
          type="button"
          onClick={() => void refresh()}
          className="mt-6 inline-flex min-h-[44px] items-center justify-center rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-[#06120E] transition-colors hover:bg-[#2EFFCE] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          Reintentar
        </button>
      </div>
    );
  }

  if (!status || !view) {
    return (
      <div className="mx-auto max-w-2xl rounded-3xl border border-white/[0.08] bg-[#111722] p-8 text-center">
        <h1 className="font-heading text-xl font-semibold text-white">Sin negocio seleccionado</h1>
        <p className="mt-2 text-sm text-slate-300">
          Selecciona un negocio en el menú lateral para consultar su plan y consumo actual.
        </p>
      </div>
    );
  }

  const limitStates = METERED_LIMITS.map((k) => view.limitState(k));
  const blockedCount = limitStates.filter((s) => s.status === 'blocked' && s.limit > 1).length;
  const warningCount = limitStates.filter((s) => s.status === 'warning' && s.limit > 1).length;
  const branchState = view.limitState('branches');
  const branchCheck = view.check('branches');
  const branchPct = branchState.unlimited ? 0 : Math.min(100, Math.round(branchState.ratio * 100));

  const statusBadge = status.trial.active
    ? {
        label: `Prueba Pro · ${status.trial.daysRemaining} ${status.trial.daysRemaining === 1 ? 'día restante' : 'días restantes'}`,
        tone: 'border-primary/35 bg-primary/12 text-primary',
      }
    : status.subscriptionStatus === 'past_due'
      ? {
          label: 'Pago pendiente',
          tone: 'border-red-400/35 bg-red-500/15 text-red-300',
        }
      : status.billing.pendingPlanId || status.billing.cancelAtPeriodEnd
        ? {
            label: 'Cambio programado',
            tone: 'border-amber-400/35 bg-amber-500/15 text-amber-300',
          }
        : status.billing.hasSubscription
          ? {
              label: 'Suscripción activa',
              tone: 'border-primary/30 bg-primary/10 text-primary',
            }
          : {
              label: 'Plan gratuito',
              tone: 'border-white/12 bg-white/[0.05] text-slate-300',
            };

  const renewalDate = status.trial.active
    ? formatDateMX(status.trial.endsAt)
    : formatDateMX(status.billing.currentPeriodEnd);

  const usageResetDate = formatDateMX(status.usage.periodEnd);

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-7 pb-12">
      {/* Executive Subscription Overview */}
      <header className="relative overflow-hidden rounded-3xl border border-white/[0.08] bg-[#111722] p-6 sm:p-8 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]">
        <div
          className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-primary/[0.06] blur-3xl"
          aria-hidden="true"
        />

        <div className="relative flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-3 min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="font-heading text-2xl font-bold tracking-tight text-white sm:text-3xl">
                Mi plan: {view.planName}
              </h1>
              <span
                className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-semibold ${statusBadge.tone}`}
              >
                {statusBadge.label}
              </span>
            </div>

            <p className="max-w-2xl text-sm leading-relaxed text-slate-300">
              {PLAN_DESCRIPTIONS[currentPlan]}
            </p>

            {status.billing.pendingPlanId && (
              <div className="inline-flex flex-wrap items-center gap-2 rounded-xl border border-amber-400/25 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                <svg className="h-4 w-4 shrink-0 text-amber-300" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.9} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                <span>
                  Cambiará a <strong className="font-semibold text-white">{PLAN_NAMES[status.billing.pendingPlanId]}</strong>
                  {status.billing.pendingChangeAt
                    ? ` el ${formatDateMX(status.billing.pendingChangeAt)}`
                    : ' al terminar el periodo actual'}
                  .
                </span>
              </div>
            )}

            {!status.isMainBranch && (
              <p className="inline-flex items-center gap-2 text-xs font-medium text-slate-400">
                <svg className="h-4 w-4 shrink-0 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                Esta sucursal hereda el plan y los límites del negocio principal.
              </p>
            )}
          </div>

          {/* Right side: Billing metadata & Portal CTA */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center lg:flex-col lg:items-end shrink-0">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-2xl border border-white/[0.07] bg-[#0D131D]/90 px-4 py-3 text-xs">
              <div>
                <p className="text-slate-400">Ciclo de cobro</p>
                <p className="mt-0.5 font-semibold text-white">
                  {status.trial.active
                    ? 'Prueba sin tarjeta'
                    : status.billing.interval === 'annual'
                      ? 'Anual'
                      : status.billing.interval === 'monthly'
                        ? 'Mensual'
                        : 'Sin cobro'}
                </p>
              </div>
              {renewalDate && (
                <div className="border-l border-white/[0.08] pl-5">
                  <p className="text-slate-400">
                    {status.trial.active
                      ? 'Fin de prueba'
                      : status.billing.cancelAtPeriodEnd
                        ? 'Vigente hasta'
                        : 'Próximo corte'}
                  </p>
                  <p className="mt-0.5 font-semibold text-white tabular-nums">{renewalDate}</p>
                </div>
              )}
            </div>

            {isOwner && status.billing.hasCustomer && (
              <button
                type="button"
                disabled={busy !== null}
                onClick={() =>
                  run('portal', async () => {
                    window.location.href = await openBillingPortal(businessId);
                  })
                }
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-white/12 bg-white/[0.05] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:border-primary/40 hover:bg-white/[0.09] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-[#111722]"
              >
                <svg className="h-4 w-4 text-primary shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.85} d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
                </svg>
                {busy === 'portal' ? 'Abriendo portal...' : 'Método de pago y facturas'}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Live Action / Checkout Feedback */}
      {message && (
        <div
          role={message.type === 'error' ? 'alert' : 'status'}
          className={`flex items-start justify-between gap-3 rounded-2xl border px-4 py-3.5 text-sm ${
            message.type === 'ok'
              ? 'border-primary/35 bg-primary/10 text-emerald-100'
              : 'border-red-500/40 bg-red-500/12 text-red-100'
          }`}
        >
          <div className="flex items-start gap-2.5">
            <svg
              className={`mt-0.5 h-5 w-5 shrink-0 ${message.type === 'ok' ? 'text-primary' : 'text-red-400'}`}
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              aria-hidden="true"
            >
              {message.type === 'ok' ? (
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
              ) : (
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              )}
            </svg>
            <p className="leading-snug">{message.text}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              setMessage(null);
              setDismissedNotice(true);
            }}
            aria-label="Cerrar aviso"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-white/10 hover:text-white cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      )}

      {/* 14-Day Pro Trial Banner */}
      {isOwner && status.trial.canStart && (
        <section
          id="trial"
          className="relative overflow-hidden rounded-3xl border border-primary/35 bg-gradient-to-r from-[#0C241E] via-[#111B24] to-[#111722] p-6 sm:p-7 shadow-[inset_0_1px_0_rgba(0,255,194,0.12)]"
        >
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-4 min-w-0">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-primary/35 bg-primary/15 text-primary">
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.9} d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
                </svg>
              </div>
              <div className="space-y-1">
                <h2 className="font-heading text-lg font-semibold text-white">
                  Prueba Pro gratis por 14 días
                </h2>
                <p className="max-w-2xl text-sm leading-relaxed text-slate-300">
                  Sin tarjeta de crédito. Accede al panel web, hasta 3 establecimientos, 10 usuarios y órdenes de servicio
                  ilimitadas. Al terminar conservas todos tus datos y regresas a Free.
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() =>
                run('trial', async () => {
                  await startProTrial(businessId);
                  await refresh();
                  setMessage({ type: 'ok', text: 'Tu prueba gratuita de Pro por 14 días ya está activa.' });
                })
              }
              className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-[#06120E] transition-colors hover:bg-[#2EFFCE] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-[#111722]"
            >
              {busy === 'trial' ? 'Activando prueba...' : 'Activar prueba de Pro'}
            </button>
          </div>
        </section>
      )}

      {/* Resource Usage Telemetry */}
      <section className="rounded-3xl border border-white/[0.08] bg-[#111722] p-6 sm:p-7 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-heading text-lg font-semibold text-white">Uso de tu plan</h2>
            <p className="mt-0.5 text-sm text-slate-400">
              {blockedCount > 0
                ? `${blockedCount} ${blockedCount === 1 ? 'recurso al límite' : 'recursos al límite'} en tu plan actual.`
                : warningCount > 0
                  ? `${warningCount} ${warningCount === 1 ? 'recurso cerca del límite' : 'recursos cerca del límite'} (80% o más).`
                  : 'Todos tus recursos operativos tienen capacidad disponible.'}
            </p>
          </div>
          {usageResetDate && (
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.07] bg-[#0D131D] px-3 py-1.5 text-xs font-medium text-slate-300 tabular-nums">
              <svg className="h-3.5 w-3.5 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
              Reinicio mensual: {usageResetDate}
            </span>
          )}
        </div>

        <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
          {METERED_LIMITS.map((k) => (
            <UsageMeter key={k} limitKey={k} />
          ))}
        </div>
      </section>

      {/* Plan Selection Cards */}
      <section id="planes" className="flex flex-col gap-5 scroll-mt-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="font-heading text-xl font-semibold text-white">Planes disponibles</h2>
            <p className="mt-0.5 text-sm text-slate-400">
              Precios en MXN más IVA. Cambia de plan cuando tu operación lo necesite.
            </p>
          </div>

          <div
            className="inline-flex self-start rounded-2xl border border-white/[0.1] bg-[#0D131D] p-1 sm:self-auto"
            role="radiogroup"
            aria-label="Periodo de cobro"
          >
            {(['monthly', 'annual'] as const).map((i) => {
              const selected = interval === i;
              return (
                <button
                  key={i}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setBillingInterval(i)}
                  className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                    selected
                      ? 'bg-primary text-[#06120E]'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <span>{i === 'monthly' ? 'Mensual' : 'Anual'}</span>
                  {i === 'annual' && annualSavingsPct !== null && (
                    <span
                      className={`rounded-md px-1.5 py-0.5 text-[11px] font-bold tabular-nums ${
                        selected
                          ? 'bg-[#06120E]/15 text-[#06120E]'
                          : 'bg-primary/15 text-primary'
                      }`}
                    >
                      -{annualSavingsPct}%
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4 items-stretch">
          {PLAN_IDS.map((p) => {
            const isCurrent = p === currentPlan;
            const isRecommended = p === 'pro' && !isCurrent && planRank(currentPlan) < planRank('pro');
            const price = p === 'free' ? null : prices?.plans?.[p]?.[interval];
            const monthlyEquivalent = p === 'free' ? '$0' : money(price, interval === 'annual');
            const annualBilledTotal = p !== 'free' && interval === 'annual' ? money(price, false) : null;
            const isUpgrade = planRank(p) > planRank(currentPlan);
            const canSelect = isOwner && !isCurrent && (p !== 'free' || status.billing.hasSubscription);
            const isEnterpriseQuote = p === 'enterprise' && !price;
            const isThisBusy = busy === `plan-${p}`;

            return (
              <article
                key={p}
                className={`relative flex flex-col justify-between rounded-3xl border p-6 transition-colors duration-200 ${
                  isCurrent
                    ? 'border-primary/50 bg-gradient-to-b from-[#0E221E] via-[#111924] to-[#111722] shadow-[inset_0_1px_0_rgba(0,255,194,0.2)]'
                    : isRecommended
                      ? 'border-primary/35 bg-[#121A27] shadow-[0_16px_40px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.06)]'
                      : 'border-white/[0.08] bg-[#111722] hover:border-white/[0.15]'
                }`}
              >
                <div className="space-y-5">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className={`font-heading text-xl font-bold ${isCurrent || isRecommended ? 'text-white' : 'text-slate-100'}`}>
                      {PLAN_NAMES[p]}
                    </h3>
                    {isCurrent && (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-primary/40 bg-primary/15 px-2.5 py-0.5 text-[11px] font-semibold text-primary">
                        <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                        </svg>
                        Actual
                      </span>
                    )}
                    {isRecommended && (
                      <span className="inline-flex shrink-0 items-center rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 text-[11px] font-semibold text-primary">
                        Recomendado
                      </span>
                    )}
                  </div>

                  <p className="min-h-[40px] text-xs leading-relaxed text-slate-400">
                    {PLAN_DESCRIPTIONS[p]}
                  </p>

                  {/* Pricing block */}
                  <div className="min-h-[68px] border-y border-white/[0.07] py-4">
                    {p === 'free' ? (
                      <div>
                        <div className="flex items-baseline gap-1.5 tabular-nums">
                          <span className="font-heading text-3xl font-bold tracking-tight text-white">$0</span>
                          <span className="text-xs font-medium text-slate-400">MXN / mes</span>
                        </div>
                        <p className="mt-1 text-xs text-slate-400">Sin costo mensual</p>
                      </div>
                    ) : pricesLoading ? (
                      <div className="space-y-2" aria-hidden="true">
                        <div className="h-8 w-32 animate-pulse rounded-lg bg-white/[0.08]" />
                        <div className="h-3.5 w-24 animate-pulse rounded bg-white/[0.05]" />
                      </div>
                    ) : monthlyEquivalent ? (
                      <div>
                        <div className="flex items-baseline gap-1.5 tabular-nums">
                          {p === 'enterprise' && (
                            <span className="text-xs font-medium text-slate-400">Desde</span>
                          )}
                          <span className="font-heading text-3xl font-bold tracking-tight text-white">
                            {monthlyEquivalent}
                          </span>
                          <span className="text-xs font-medium text-slate-400">/ mes</span>
                        </div>
                        <p className="mt-1 text-xs text-slate-400 tabular-nums">
                          {annualBilledTotal
                            ? `Facturado ${annualBilledTotal} al año`
                            : 'Cobro mensual en MXN + IVA'}
                        </p>
                      </div>
                    ) : (
                      <div>
                        <p className="font-heading text-2xl font-bold tracking-tight text-white">
                          {p === 'enterprise' ? 'A medida' : 'Consultar'}
                        </p>
                        <p className="mt-1 text-xs text-slate-400">
                          {p === 'enterprise'
                            ? interval === 'annual'
                              ? 'Contrato anual negociado'
                              : 'Cotización según operación'
                            : 'Precio disponible al confirmar'}
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Plan Highlights from @maat/plans */}
                  <ul className="space-y-2.5 text-sm">
                    {planHighlights(p).map((line) => (
                      <li key={line} className="flex items-start gap-2.5 text-slate-200">
                        <svg
                          className={`mt-0.5 h-4 w-4 shrink-0 ${isCurrent || isRecommended ? 'text-primary' : 'text-slate-400'}`}
                          fill="none"
                          viewBox="0 0 24 24"
                          stroke="currentColor"
                          aria-hidden="true"
                        >
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M5 13l4 4L19 7" />
                        </svg>
                        <span className="text-[13px] leading-snug">{line}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Action button */}
                <div className="mt-6 pt-2">
                  {isCurrent ? (
                    <div className="flex min-h-[44px] w-full items-center justify-center rounded-xl border border-primary/25 bg-primary/10 px-4 py-2.5 text-sm font-semibold text-primary">
                      Tu plan actual
                    </div>
                  ) : !isOwner ? (
                    <p className="text-center text-xs text-slate-400 py-2.5">
                      Solo el dueño puede cambiar el plan
                    </p>
                  ) : !canSelect ? (
                    <div className="flex min-h-[44px] w-full items-center justify-center rounded-xl border border-white/[0.06] bg-white/[0.02] px-4 py-2.5 text-xs font-medium text-slate-400">
                      Plan base gratuito
                    </div>
                  ) : isEnterpriseQuote ? (
                    <a
                      href="mailto:ventas@maat.app?subject=Cotizaci%C3%B3n%20Enterprise"
                      className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.05] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:border-primary/40 hover:bg-white/[0.1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      Cotizar Enterprise
                    </a>
                  ) : (
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={() => choosePlan(p)}
                      className={`inline-flex min-h-[44px] w-full items-center justify-center rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-[#111722] ${
                        isUpgrade && (isRecommended || p === 'starter')
                          ? 'bg-primary text-[#06120E] hover:bg-[#2EFFCE]'
                          : isUpgrade
                            ? 'border border-primary/40 bg-primary/15 text-primary hover:bg-primary/25'
                            : 'border border-white/12 bg-white/[0.04] text-slate-200 hover:bg-white/[0.09] hover:text-white'
                      }`}
                    >
                      {isThisBusy
                        ? 'Procesando...'
                        : isUpgrade
                          ? `Mejorar a ${PLAN_NAMES[p]}`
                          : `Cambiar a ${PLAN_NAMES[p]}`}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>

        {/* Detailed Comparison Matrix */}
        <div className="rounded-3xl border border-white/[0.08] bg-[#111722] overflow-hidden shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
          <div className="border-b border-white/[0.07] px-6 py-4">
            <h3 className="font-heading text-base font-semibold text-white">
              Comparativa técnica completa
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              Límites y capacidades exactas aplicadas a cada plan.
            </p>
          </div>

          <div className="overflow-x-auto custom-scrollbar">
            <table className="w-full min-w-[720px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-white/[0.08] bg-[#0D131D]/80">
                  <th
                    scope="col"
                    className="sticky left-0 z-10 bg-[#0D131D] px-6 py-3.5 text-left text-xs font-semibold uppercase tracking-wider text-slate-400"
                  >
                    Capacidad
                  </th>
                  {PLAN_IDS.map((p) => {
                    const isCurrent = p === currentPlan;
                    return (
                      <th
                        key={p}
                        scope="col"
                        className={`px-4 py-3.5 text-left text-sm font-heading font-semibold ${
                          isCurrent ? 'bg-primary/[0.07] text-primary' : 'text-white'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span>{PLAN_NAMES[p]}</span>
                          {isCurrent && (
                            <span className="rounded-md bg-primary/15 px-1.5 py-0.5 font-sans text-[10px] font-semibold uppercase tracking-wide text-primary">
                              Actual
                            </span>
                          )}
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {COMPARISON_GROUPS.map((group) => (
                  <ComparisonGroupRows
                    key={group.title}
                    title={group.title}
                    rows={group.rows}
                    currentPlan={currentPlan}
                  />
                ))}
              </tbody>
            </table>
          </div>

          <div className="border-t border-white/[0.07] bg-[#0D131D]/60 px-6 py-3.5">
            <p className="text-xs leading-relaxed text-slate-400">
              Subir de plan aplica de inmediato con cobro proporcional. Bajar de plan aplica al final del periodo
              pagado; tus registros nunca se borran y lo que exceda el nuevo límite permanece visible en solo lectura.
            </p>
          </div>
        </div>
      </section>

      {/* Add-ons Configurator */}
      {isOwner && allowedAddOns.length > 0 && (
        <section className="rounded-3xl border border-white/[0.08] bg-[#111722] p-6 sm:p-7 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="font-heading text-lg font-semibold text-white">Complementos de capacidad</h2>
              <p className="mt-0.5 text-sm text-slate-400">
                Amplía recursos puntuales sin cambiar de plan.
                {!status.billing.hasSubscription && ' Se incluirán al contratar tu plan.'}
              </p>
            </div>
            {addOnMonthlyTotal && (
              <div className="rounded-xl border border-white/[0.08] bg-[#0D131D] px-3.5 py-2 text-xs text-slate-300 tabular-nums">
                Complementos seleccionados:{' '}
                <strong className="font-semibold text-white">{addOnMonthlyTotal} / mes</strong>
              </div>
            )}
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            {allowedAddOns.map((id: AddOnId) => {
              const qty = addOnDraft[id] ?? 0;
              const activeQty = status.addOns[id] ?? 0;
              const unitPrice = money(prices?.addOns?.[id] ?? null);

              return (
                <div
                  key={id}
                  className={`flex flex-wrap items-center justify-between gap-4 rounded-2xl border p-4 transition-colors ${
                    qty > 0
                      ? 'border-primary/30 bg-primary/[0.04]'
                      : 'border-white/[0.07] bg-[#0D131D]/90'
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold text-white">{ADD_ONS[id].name}</p>
                      {activeQty > 0 && (
                        <span className="rounded-md border border-primary/25 bg-primary/10 px-1.5 py-0.5 text-[11px] font-medium text-primary tabular-nums">
                          Activos: {activeQty}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-300">{ADD_ON_EFFECT_LABELS[id]}</p>
                    <p className="text-xs font-medium text-slate-400 tabular-nums">
                      {unitPrice ? `${unitPrice} al mes por unidad` : 'Precio disponible al confirmar'}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={qty <= 0 || busy !== null}
                      onClick={() => updateAddOnQty(id, qty - 1)}
                      aria-label={`Disminuir ${ADD_ONS[id].name}`}
                      className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/12 bg-white/[0.04] text-white transition-colors hover:bg-white/[0.1] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 12H4" />
                      </svg>
                    </button>
                    <input
                      type="number"
                      min={0}
                      max={50}
                      aria-label={`Cantidad de ${ADD_ONS[id].name}`}
                      className="h-10 w-14 rounded-xl border border-white/12 bg-[#0B0E14] px-2 text-center text-sm font-semibold text-white tabular-nums"
                      value={qty}
                      onChange={(e) => updateAddOnQty(id, Number(e.target.value) || 0)}
                    />
                    <button
                      type="button"
                      disabled={qty >= 50 || busy !== null}
                      onClick={() => updateAddOnQty(id, qty + 1)}
                      aria-label={`Aumentar ${ADD_ONS[id].name}`}
                      className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/12 bg-white/[0.04] text-white transition-colors hover:bg-white/[0.1] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                      </svg>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.07] pt-4">
            <p className="text-xs text-slate-400">
              {currentPlan === 'starter'
                ? 'Para administrar una segunda sucursal, mejora al plan Pro.'
                : 'Los cambios en complementos se ajustan en tu suscripción de Stripe.'}
            </p>
            <div className="flex items-center gap-2.5 ml-auto">
              {hasAddOnChanges && (
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => setAddOnDraft(null)}
                  className="inline-flex min-h-[42px] items-center justify-center rounded-xl border border-white/12 bg-white/[0.03] px-4 py-2 text-sm font-medium text-slate-300 transition-colors hover:bg-white/[0.08] hover:text-white cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  Restablecer
                </button>
              )}
              <button
                type="button"
                disabled={busy !== null || (status.billing.hasSubscription && !hasAddOnChanges)}
                onClick={saveAddOns}
                className="inline-flex min-h-[42px] items-center justify-center rounded-xl bg-primary px-5 py-2 text-sm font-semibold text-[#06120E] transition-colors hover:bg-[#2EFFCE] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-[#111722]"
              >
                {busy === 'addons' ? 'Guardando...' : 'Guardar complementos'}
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Establishments / Branches Management */}
      {isOwner && (
        <section className="rounded-3xl border border-white/[0.08] bg-[#111722] p-6 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-4 min-w-0 flex-1">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04] text-primary">
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                </svg>
              </div>
              <div className="min-w-0 flex-1 space-y-2">
                <div>
                  <h2 className="font-heading text-base font-semibold text-white">Establecimientos</h2>
                  <p className="mt-0.5 text-sm text-slate-300 tabular-nums">
                    {branchState.unlimited
                      ? `${status.usage.branches} establecimientos activos (sin límite)`
                      : `${status.usage.branches} de ${branchState.limit} ${branchState.limit === 1 ? 'establecimiento permitido' : 'establecimientos permitidos'} en tu plan`}
                  </p>
                </div>
                {!branchState.unlimited && (
                  <div className="h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-white/[0.08]">
                    <div
                      className={`h-full rounded-full ${branchCheck.allowed ? 'bg-primary' : 'bg-amber-400'}`}
                      style={{ width: `${branchPct}%` }}
                    />
                  </div>
                )}
              </div>
            </div>

            {branchCheck.allowed ? (
              <Link
                href="/admin/businesses/new"
                className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.05] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:border-primary/40 hover:bg-white/[0.1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <svg className="h-4 w-4 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.1} d="M12 4v16m8-8H4" />
                </svg>
                Agregar establecimiento
              </Link>
            ) : (
              <div className="flex flex-col items-start gap-1.5 sm:items-end max-w-sm">
                <p className="text-xs leading-relaxed text-amber-300 sm:text-right">{branchCheck.message}</p>
                <a
                  href="#planes"
                  className="text-xs font-semibold text-primary underline underline-offset-2 hover:text-[#2EFFCE] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded"
                >
                  Ver planes con más establecimientos
                </a>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}

function ComparisonGroupRows({
  title,
  rows,
  currentPlan,
}: {
  title: string;
  rows: ComparisonRow[];
  currentPlan: PlanId;
}) {
  return (
    <>
      <tr className="border-y border-white/[0.06] bg-white/[0.02]">
        <th
          colSpan={PLAN_IDS.length + 1}
          scope="colgroup"
          className="px-6 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-400"
        >
          {title}
        </th>
      </tr>
      {rows.map((row) => (
        <tr
          key={row.id}
          className="group border-b border-white/[0.05] transition-colors hover:bg-white/[0.025] last:border-b-0"
        >
          <td className="sticky left-0 z-10 bg-[#111722] px-6 py-3.5 text-slate-300 transition-colors group-hover:bg-[#161D2A]">
            {row.label}
          </td>
          {PLAN_IDS.map((p) => {
            const value = row.render(PLAN_ENTITLEMENTS[p]);
            const isCurrent = p === currentPlan;
            return (
              <td
                key={p}
                className={`px-4 py-3.5 tabular-nums ${
                  isCurrent ? 'bg-primary/[0.05] font-medium text-white' : 'text-slate-200'
                }`}
              >
                {typeof value === 'boolean' ? (
                  value ? (
                    <span className="inline-flex items-center gap-1.5 text-primary" aria-label="Incluido">
                      <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.4} d="M5 13l4 4L19 7" />
                      </svg>
                      <span className="sr-only">Sí</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center text-slate-500" aria-label="No incluido">
                      <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 12H4" />
                      </svg>
                      <span className="sr-only">No</span>
                    </span>
                  )
                ) : (
                  value
                )}
              </td>
            );
          })}
        </tr>
      ))}
    </>
  );
}
