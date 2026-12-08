"use client";

import Link from 'next/link';
import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { PLAN_NAMES, type PlanStatus } from '@maat/plans';
import { useAuth } from '@/components/auth/AuthProvider';
import { fetchPlanStatus, startProTrial } from '@/lib/subscriptions';

/**
 * Invitacion a mejorar el plan. La compra ocurre en Mi plan (/admin/plan) con Stripe Checkout;
 * aqui no hay precios ni price_id.
 */
export default function UpgradeModal({
  isOpen,
  onClose,
  message,
}: {
  isOpen: boolean;
  onClose: () => void;
  message?: string | null;
}) {
  const { user } = useAuth();
  const businessId = user?.currentBusinessId || '';
  const [status, setStatus] = useState<PlanStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !businessId) return;
    let active = true;
    fetchPlanStatus(businessId)
      .then((s) => active && setStatus(s))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [isOpen, businessId]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const tryPro = async () => {
    setBusy(true);
    setError(null);
    try {
      await startProTrial(businessId);
      window.location.reload();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="upgrade-title"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="absolute inset-0 bg-black/70 backdrop-blur-sm"
            onClick={onClose}
          />
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.98 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="relative z-10 flex w-full max-w-md flex-col gap-5 rounded-3xl border border-white/[0.1] bg-[#111722] p-6 shadow-[0_24px_64px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.05)]"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-primary/30 bg-primary/12 text-primary">
                  <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.9} d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
                  </svg>
                </div>
                <div>
                  <h2 id="upgrade-title" className="font-heading text-lg font-semibold text-white">
                    Mejora tu plan
                  </h2>
                  {status && (
                    <p className="text-xs font-medium text-slate-400">
                      Plan actual: <span className="text-slate-200">{PLAN_NAMES[status.planId]}</span>
                    </p>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Cerrar ventana"
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.03] text-slate-400 transition-colors hover:bg-white/[0.08] hover:text-white cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <p className="text-sm leading-relaxed text-slate-300">
              {message ||
                `Estás en ${status ? PLAN_NAMES[status.planId] : 'tu plan actual'}. Mejora para ampliar productos, usuarios, establecimientos y herramientas del panel web.`}
            </p>

            {error && (
              <p role="alert" className="rounded-xl border border-red-500/35 bg-red-500/12 px-3.5 py-2.5 text-sm text-red-200">
                {error}
              </p>
            )}

            <div className="flex flex-col gap-2.5 pt-1">
              <Link
                href="/admin/plan#planes"
                onClick={onClose}
                className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-[#06120E] transition-colors hover:bg-[#2EFFCE] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-[#111722]"
              >
                Comparar planes
              </Link>
              <div className="flex flex-wrap items-center gap-2">
                {status?.trial.canStart && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={tryPro}
                    className="inline-flex min-h-[42px] flex-1 items-center justify-center rounded-xl border border-primary/35 bg-primary/10 px-4 py-2 text-sm font-semibold text-primary transition-colors hover:bg-primary/18 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    {busy ? 'Activando prueba...' : 'Probar Pro 14 días gratis'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className={`inline-flex min-h-[42px] items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.03] px-4 py-2 text-sm font-medium text-slate-300 transition-colors hover:bg-white/[0.08] hover:text-white cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                    status?.trial.canStart ? '' : 'w-full'
                  }`}
                >
                  Ahora no
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
