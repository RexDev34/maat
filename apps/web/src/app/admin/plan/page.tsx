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
  planRank,
  sanitizeAddOns,
  type AddOnId,
  type AddOns,
  type BillingInterval,
  type PlanId,
} from '@maat/plans';
import { useAuth } from '@/components/auth/AuthProvider';
import { usePlan } from '@/context/PlanContext';
import { UsageMeter } from '@/components/plan/UsageMeter';
import {
  changeSubscription,
  getPrices,
  openBillingPortal,
  startCheckout,
  startProTrial,
} from '@/lib/subscriptions';

/**
 * Mi plan: plan actual, uso, comparativa, add-ons, prueba de Pro y Customer Portal.
 * Logica completa y funcional; el diseno visual final lo hace Agy sobre esta pantalla.
 */

interface PriceView { amount: number | null; currency: string }
interface PricesResponse {
  plans: Record<string, { monthly?: PriceView | null; annual?: PriceView | null }>;
  addOns: Record<string, PriceView | null>;
}

const money = (p?: PriceView | null, perMonthOfYear = false) => {
  if (!p || p.amount == null) return null;
  const amount = perMonthOfYear ? p.amount / 12 : p.amount;
  return new Intl.NumberFormat('es-MX', { style: 'currency', currency: p.currency.toUpperCase(), maximumFractionDigits: 0 }).format(amount / 100);
};

const LIMIT_ROWS: Array<{ key: keyof typeof PLAN_ENTITLEMENTS.free; label: string }> = [
  { key: 'users', label: 'Usuarios' },
  { key: 'branches', label: 'Sucursales' },
  { key: 'activeDevices', label: 'Cajas abiertas a la vez' },
  { key: 'catalogItems', label: 'Productos y servicios' },
  { key: 'photosPerItem', label: 'Fotos por producto' },
  { key: 'serviceOrdersPerMonth', label: 'Órdenes de servicio al mes' },
  { key: 'crmContacts', label: 'Clientes' },
  { key: 'reportHistoryDays', label: 'Historial de reportes (días)' },
  { key: 'aiQueriesPerMonth', label: 'Consultas de IA al mes' },
  { key: 'storageMB', label: 'Almacenamiento (MB)' },
];

const cell = (v: unknown) => (v === -1 ? 'Ilimitado' : typeof v === 'boolean' ? (v ? 'Sí' : 'No') : String(v));

export default function MyPlanRoute() {
  return (
    <Suspense fallback={<p className="text-muted-foreground">Cargando tu plan…</p>}>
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
  const [prices, setPrices] = useState<PricesResponse | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [actionMessage, setMessage] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);
  const [draft, setAddOnDraft] = useState<AddOns | null>(null);
  const interval: BillingInterval = intervalChoice ?? status?.billing.interval ?? 'monthly';
  const addOnDraft: AddOns = draft ?? status?.addOns ?? {};

  useEffect(() => {
    getPrices()
      .then((p) => setPrices(p as unknown as PricesResponse))
      .catch(() => setPrices(null));
  }, []);

  const checkout = params.get('checkout');
  useEffect(() => {
    if (checkout !== 'success') return;
    const t = setTimeout(() => void refresh(), 4000);
    return () => clearTimeout(t);
  }, [checkout, refresh]);
  const checkoutNotice =
    checkout === 'success'
      ? { type: 'ok' as const, text: '¡Listo! Estamos activando tu plan; puede tardar unos segundos.' }
      : checkout === 'cancel'
        ? { type: 'error' as const, text: 'No se completó el pago. Tu plan no cambió.' }
        : null;
  const message = actionMessage ?? checkoutNotice;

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
        setMessage({ type: 'ok', text: res.effective === 'period_end' ? 'Tu plan pasará a Free al terminar el periodo pagado. Nada se borra.' : 'Listo.' });
      } else if (status?.billing.hasSubscription) {
        const res = await changeSubscription(businessId, planId, { interval, addOns: sanitizeAddOns(planId, addOnDraft) });
        setMessage({
          type: 'ok',
          text: res.effective === 'now'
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
        setMessage({ type: 'error', text: 'Primero contrata un plan; podrás agregar complementos en el mismo pago.' });
        return;
      }
      const res = await changeSubscription(businessId, currentPlan, { addOns: sanitizeAddOns(currentPlan, addOnDraft) });
      setMessage({ type: 'ok', text: res.effective === 'now' ? 'Complementos activos.' : 'Los cambios aplicarán al terminar tu periodo.' });
      await refresh();
    });

  const allowedAddOns = useMemo(
    () => ADD_ON_IDS.filter((id) => ADD_ONS[id].plans.includes(currentPlan)),
    [currentPlan]
  );

  if (loading && !status) return <p className="text-muted-foreground">Cargando tu plan…</p>;
  if (error && !status) return <p className="text-red-500">{error}</p>;
  if (!status || !view) return null;

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-muted-foreground">Mi plan</p>
          <h1 className="text-2xl font-bold">
            {view.planName}
            {status.trial.active && <span className="ml-2 text-base font-medium text-primary">· prueba, {status.trial.daysRemaining} días restantes</span>}
          </h1>
          {status.billing.pendingPlanId && (
            <p className="text-sm text-muted-foreground">
              Cambiará a {PLAN_NAMES[status.billing.pendingPlanId]}
              {status.billing.pendingChangeAt ? ` el ${new Date(status.billing.pendingChangeAt).toLocaleDateString('es-MX')}` : ' al terminar el periodo'}.
            </p>
          )}
          {!status.isMainBranch && <p className="text-sm text-muted-foreground">Esta sucursal usa el plan del negocio principal.</p>}
        </div>
        {isOwner && status.billing.hasCustomer && (
          <button
            className="rounded-lg border border-border px-4 py-2 text-sm font-semibold"
            disabled={busy !== null}
            onClick={() => run('portal', async () => { window.location.href = await openBillingPortal(businessId); })}
          >
            Método de pago y facturas
          </button>
        )}
      </header>

      {message && (
        <p role="status" className={`rounded-lg p-3 text-sm ${message.type === 'ok' ? 'bg-primary/10' : 'bg-red-500/10 text-red-600'}`}>
          {message.text}
        </p>
      )}

      {isOwner && status.trial.canStart && (
        <section className="rounded-2xl border border-primary/40 bg-primary/5 p-5 flex flex-wrap items-center justify-between gap-3" id="trial">
          <div>
            <h2 className="font-semibold">Prueba Pro gratis por 14 días</h2>
            <p className="text-sm text-muted-foreground">Sin tarjeta. Al terminar conservas todo y regresas a Free.</p>
          </div>
          <button
            className="rounded-lg bg-primary px-4 py-2 font-semibold text-primary-foreground"
            disabled={busy !== null}
            onClick={() => run('trial', async () => { await startProTrial(businessId); await refresh(); setMessage({ type: 'ok', text: '¡Tu prueba de Pro está activa!' }); })}
          >
            Probar Pro
          </button>
        </section>
      )}

      <section className="rounded-2xl border border-border p-5">
        <h2 className="mb-4 font-semibold">Uso de tu plan</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          {METERED_LIMITS.map((k) => <UsageMeter key={k} limitKey={k} />)}
        </div>
      </section>

      <section className="flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Compara planes</h2>
          <div className="inline-flex rounded-lg border border-border p-1 text-sm" role="radiogroup" aria-label="Periodo de cobro">
            {(['monthly', 'annual'] as const).map((i) => (
              <button
                key={i}
                role="radio"
                aria-checked={interval === i}
                className={`rounded-md px-3 py-1 ${interval === i ? 'bg-primary text-primary-foreground' : ''}`}
                onClick={() => setBillingInterval(i)}
              >
                {i === 'monthly' ? 'Mensual' : 'Anual'}
              </button>
            ))}
          </div>
        </div>
        <div className="overflow-x-auto rounded-2xl border border-border">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="border-b border-border">
                <th className="p-3 text-left font-medium text-muted-foreground">Precios en MXN + IVA</th>
                {PLAN_IDS.map((p) => {
                  const price = p === 'free' ? null : prices?.plans?.[p]?.[interval];
                  return (
                    <th key={p} className="p-3 text-left">
                      <div className="font-semibold">{PLAN_NAMES[p]}{p === currentPlan && <span className="ml-1 text-xs text-primary">(actual)</span>}</div>
                      <div className="text-xs text-muted-foreground">
                        {p === 'free' ? '$0' : price ? `${money(price, interval === 'annual')}/mes${interval === 'annual' ? ' (pago anual)' : ''}` : p === 'enterprise' ? 'Cotización' : '—'}
                      </div>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {LIMIT_ROWS.map((row) => (
                <tr key={row.key} className="border-b border-border/60">
                  <td className="p-3 text-muted-foreground">{row.label}</td>
                  {PLAN_IDS.map((p) => <td key={p} className="p-3 tabular-nums">{cell(PLAN_ENTITLEMENTS[p][row.key])}</td>)}
                </tr>
              ))}
              <tr className="border-b border-border/60">
                <td className="p-3 text-muted-foreground">Panel web</td>
                {PLAN_IDS.map((p) => <td key={p} className="p-3">{cell(PLAN_ENTITLEMENTS[p].web)}</td>)}
              </tr>
              <tr>
                <td className="p-3" />
                {PLAN_IDS.map((p) => (
                  <td key={p} className="p-3">
                    {isOwner && p !== currentPlan && (p !== 'free' || status.billing.hasSubscription) && (
                      p === 'enterprise' && !prices?.plans?.enterprise?.[interval] ? (
                        <a className="text-sm font-semibold underline" href="mailto:ventas@maat.app?subject=Cotizaci%C3%B3n%20Enterprise">Cotizar</a>
                      ) : (
                        <button
                          className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${planRank(p) > planRank(currentPlan) ? 'bg-primary text-primary-foreground' : 'border border-border'}`}
                          disabled={busy !== null}
                          onClick={() => choosePlan(p)}
                        >
                          {planRank(p) > planRank(currentPlan) ? `Mejorar a ${PLAN_NAMES[p]}` : `Cambiar a ${PLAN_NAMES[p]}`}
                        </button>
                      )
                    )}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
        <p className="text-xs text-muted-foreground">
          Subir de plan es inmediato con cobro proporcional. Bajar aplica al final del periodo; nada se borra y lo que exceda queda en solo lectura.
        </p>
      </section>

      {isOwner && allowedAddOns.length > 0 && (
        <section className="rounded-2xl border border-border p-5 flex flex-col gap-3">
          <h2 className="font-semibold">Complementos</h2>
          {allowedAddOns.map((id: AddOnId) => (
            <div key={id} className="flex items-center justify-between gap-3">
              <div>
                <p className="font-medium">{ADD_ONS[id].name}</p>
                <p className="text-xs text-muted-foreground">{money(prices?.addOns?.[id] ?? null) ?? '—'} al mes por unidad</p>
              </div>
              <input
                type="number"
                min={0}
                max={50}
                aria-label={`Cantidad de ${ADD_ONS[id].name}`}
                className="w-20 rounded-lg border border-border bg-background px-2 py-1 text-right"
                value={addOnDraft[id] ?? 0}
                onChange={(e) => setAddOnDraft({ ...addOnDraft, [id]: Math.max(0, Math.min(50, Math.floor(Number(e.target.value) || 0))) })}
              />
            </div>
          ))}
          {currentPlan === 'starter' && <p className="text-xs text-muted-foreground">Para una segunda sucursal sube a Pro.</p>}
          <button className="self-end rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground" disabled={busy !== null} onClick={saveAddOns}>
            Guardar complementos
          </button>
        </section>
      )}

      {isOwner && (
        <section className="rounded-2xl border border-border p-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold">Sucursales</h2>
            <p className="text-sm text-muted-foreground">
              {view.limitState('branches').unlimited ? `${status.usage.branches} sucursales` : `${status.usage.branches} de ${view.limitState('branches').limit} sucursales`}
            </p>
          </div>
          {view.check('branches').allowed ? (
            <Link href="/admin/businesses/new" className="rounded-lg border border-border px-4 py-2 text-sm font-semibold">Agregar sucursal</Link>
          ) : (
            <p className="text-sm text-muted-foreground">{view.check('branches').message}</p>
          )}
        </section>
      )}
    </div>
  );
}
