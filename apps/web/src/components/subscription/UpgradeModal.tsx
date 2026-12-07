"use client";

import Link from 'next/link';
import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { PLAN_NAMES, type PlanStatus } from '@maat/plans';
import { useAuth } from '@/components/auth/AuthProvider';
import { fetchPlanStatus, startProTrial } from '@/lib/subscriptions';

/**
 * Invitacion a mejorar el plan. La compra ocurre en Mi plan (/admin/plan) con Stripe Checkout;
 * aqui no hay precios ni price_id. Diseno visual final: Agy.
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
    fetchPlanStatus(businessId).then((s) => active && setStatus(s)).catch(() => undefined);
    return () => {
      active = false;
    };
  }, [isOpen, businessId]);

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
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="upgrade-title">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 bg-background/80 backdrop-blur-sm"
            onClick={onClose}
          />
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            className="relative z-10 w-full max-w-md rounded-2xl border border-border bg-card p-6 flex flex-col gap-4"
          >
            <h2 id="upgrade-title" className="text-lg font-bold">Mejora tu plan</h2>
            <p className="text-sm text-muted-foreground">
              {message ||
                `Estás en ${status ? PLAN_NAMES[status.planId] : 'tu plan actual'}. Mejora para tener más productos, usuarios, sucursales y funciones.`}
            </p>
            {error && <p className="text-sm text-red-500">{error}</p>}
            <div className="flex flex-wrap gap-2">
              <Link href="/admin/plan" onClick={onClose} className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">
                Ver planes
              </Link>
              {status?.trial.canStart && (
                <button disabled={busy} onClick={tryPro} className="rounded-lg border border-border px-4 py-2 text-sm font-semibold">
                  Probar Pro 14 días gratis
                </button>
              )}
              <button onClick={onClose} className="ml-auto rounded-lg px-4 py-2 text-sm">
                Ahora no
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
