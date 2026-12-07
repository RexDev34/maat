"use client";

import { motion, AnimatePresence } from 'framer-motion';
import { useEffect, useState } from 'react';
import { useAuth } from '@/components/auth/AuthProvider';
import { auth } from '@/lib/firebase';
import { useTranslation } from '@/context/LanguageContext';
import { useAlertModal } from '@/context/AlertModalContext';
import { getActivePlan, PlanType, STRIPE_PLAN_PRICES } from '@/lib/subscriptions';
import { ScrollIndicatorArea } from '@/components/ui/ScrollIndicatorArea';

type PaidTier = 'STARTER' | 'PRO' | 'ENTERPRISE';

export default function UpgradeModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const { user } = useAuth();
  const { t } = useTranslation();
  const { showAlert } = useAlertModal();
  const [loadingTier, setLoadingTier] = useState<PaidTier | null>(null);
  const [currentPlan, setCurrentPlan] = useState<PlanType>('FREE');

  useEffect(() => {
    if (!isOpen || !user?.currentBusinessId) return;
    let active = true;
    getActivePlan(user.currentBusinessId)
      .then((plan) => {
        if (active) setCurrentPlan(plan);
      })
      .catch(() => {
        if (active) setCurrentPlan('FREE');
      });
    return () => {
      active = false;
    };
  }, [isOpen, user?.currentBusinessId]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const handleCheckout = async (planId: PaidTier) => {
    if (!user?.currentBusinessId) return;
    setLoadingTier(planId);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) throw new Error('No authentication token found');
      const response = await fetch('/api/checkout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({
          planId,
          priceId: STRIPE_PLAN_PRICES[planId],
          businessId: user.currentBusinessId,
        }),
      });
      const { url, error } = await response.json();
      if (error) throw new Error(error);
      if (url) {
        window.location.href = url;
      }
    } catch (err: any) {
      console.error(err);
      await showAlert({
        type: 'error',
        message: err.message || 'Error processing upgrade',
      });
    } finally {
      setLoadingTier(null);
    }
  };

  const plans: Array<{
    id: PlanType;
    title: string;
    desc: string;
    price: string;
    recommended?: boolean;
    features: string[];
    cta: string;
  }> = [
    {
      id: 'FREE',
      title: t('landing.freeTitle'),
      desc: t('landing.freeDesc'),
      price: t('landing.freePrice'),
      features: [
        t('landing.freeF1'),
        t('landing.freeF2'),
        t('landing.freeF3'),
        t('landing.freeF4'),
      ],
      cta: t('subscription.currentPlanBadge'),
    },
    {
      id: 'STARTER',
      title: t('landing.starterTitle'),
      desc: t('landing.starterDesc'),
      price: t('landing.starterPrice'),
      features: [
        t('landing.starterF1'),
        t('landing.starterF2'),
        t('landing.starterF3'),
        t('landing.starterF4'),
      ],
      cta: t('landing.startTrial'),
    },
    {
      id: 'PRO',
      title: t('landing.proTitle'),
      desc: t('landing.proDesc'),
      price: t('landing.proPrice'),
      recommended: true,
      features: [
        t('landing.proF1'),
        t('landing.proF2'),
        t('landing.proF3'),
        t('landing.proF4'),
      ],
      cta: t('landing.goPro'),
    },
    {
      id: 'ENTERPRISE',
      title: t('landing.enterpriseTitle'),
      desc: t('landing.enterpriseDesc'),
      price: t('landing.enterprisePrice'),
      features: [
        t('landing.entF1'),
        t('landing.entF2'),
        t('landing.entF3'),
        t('landing.entF4'),
      ],
      cta: t('landing.contactSales'),
    },
  ];

  const normalizedCurrent = currentPlan === 'TRIAL' ? 'FREE' : currentPlan;

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="upgrade-modal-title"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 bg-black/75 backdrop-blur-md"
            onClick={onClose}
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 18 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 18 }}
            transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
            className="relative w-full max-w-6xl bg-[#090D14]/95 glass-panel neon-border rounded-3xl shadow-[0_25px_80px_rgba(0,0,0,0.85)] overflow-hidden flex flex-col max-h-[90dvh]"
          >
            {/* Ambient subtle top glow matching landing */}
            <div className="absolute -top-24 left-1/2 -translate-x-1/2 w-[28rem] h-48 bg-primary/10 rounded-full blur-[90px] pointer-events-none" />

            <div className="relative p-5 sm:p-7 border-b border-white/10 flex items-start sm:items-center justify-between gap-4 shrink-0">
              <div>
                <h2
                  id="upgrade-modal-title"
                  className="text-2xl sm:text-3xl font-semibold text-foreground font-heading tracking-tight"
                >
                  {t('landing.pricingTitle')}
                </h2>
                <p className="text-xs sm:text-sm text-text-secondary mt-1 max-w-2xl font-light">
                  {t('landing.pricingSubtitle')}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label={t('common.close')}
                className="w-11 h-11 rounded-full border border-white/10 bg-white/5 hover:bg-white/10 text-text-secondary hover:text-foreground flex items-center justify-center transition-all shrink-0 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <ScrollIndicatorArea
              direction="vertical"
              className="relative flex-1 min-h-0"
              contentClassName="p-4 sm:p-7"
              fadeFromClass="from-[#090D14]/90"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5 items-stretch pt-2">
                {plans.map((plan) => {
                  const isCurrent = normalizedCurrent === plan.id;
                  const isPaid = plan.id === 'STARTER' || plan.id === 'PRO' || plan.id === 'ENTERPRISE';
                  const isLoading = loadingTier === plan.id;

                  return (
                    <div
                      key={plan.id}
                      className={`glass-panel neon-border rounded-2xl lg:rounded-3xl p-6 flex flex-col justify-between relative transition-all duration-300 ${
                        plan.recommended
                          ? 'bg-primary/[0.06] ring-1 ring-primary/40 shadow-[0_12px_40px_-10px_rgba(32,201,151,0.22)]'
                          : 'bg-card/50 hover:border-primary/30'
                      }`}
                    >
                      {plan.recommended && (
                        <div className="absolute -top-3 left-1/2 -translate-x-1/2 neon-border bg-background text-primary px-3 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-widest whitespace-nowrap z-10">
                          {t('landing.recommended')}
                        </div>
                      )}

                      <div>
                        <div className="flex items-center justify-between gap-2 mb-2">
                          <h3
                            className={`text-xl font-heading font-semibold ${
                              plan.recommended ? 'text-primary neon-text' : 'text-foreground'
                            }`}
                          >
                            {plan.title}
                          </h3>
                          {isCurrent && (
                            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-primary/15 text-primary border border-primary/30">
                              {t('subscription.currentPlanBadge')}
                            </span>
                          )}
                        </div>

                        <p className="text-text-secondary/80 text-xs sm:text-sm mb-5 min-h-[40px] flex items-center">
                          {plan.desc}
                        </p>

                        <div className="mb-6 flex items-baseline gap-1">
                          <span className="text-4xl font-bold tracking-tighter text-foreground">
                            {plan.price}
                          </span>
                          <span className="text-xs text-text-secondary">
                            MXN{t('landing.mo')}
                          </span>
                        </div>

                        <ul className="space-y-3 mb-7">
                          {plan.features.map((feat, idx) => (
                            <li
                              key={idx}
                              className={`flex items-start gap-2.5 text-xs sm:text-sm font-light ${
                                plan.recommended ? 'text-foreground' : 'text-text-secondary'
                              }`}
                            >
                              <svg
                                className={`w-4 h-4 mt-0.5 shrink-0 ${
                                  plan.recommended ? 'text-primary' : 'text-primary/60'
                                }`}
                                fill="none"
                                stroke="currentColor"
                                viewBox="0 0 24 24"
                                aria-hidden="true"
                              >
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                              </svg>
                              <span>{feat}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      {isCurrent ? (
                        <button
                          type="button"
                          disabled
                          className="w-full h-11 rounded-full border border-white/10 bg-white/5 text-text-secondary text-xs sm:text-sm font-semibold cursor-not-allowed"
                        >
                          {t('subscription.currentPlanBadge')}
                        </button>
                      ) : isPaid ? (
                        <button
                          type="button"
                          onClick={() => handleCheckout(plan.id as PaidTier)}
                          disabled={loadingTier !== null}
                          className={`w-full h-11 rounded-full text-xs sm:text-sm font-semibold transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                            plan.recommended
                              ? 'neon-border bg-primary text-[#0B0E14] font-bold hover:brightness-110 shadow-[0_0_24px_rgba(32,201,151,0.3)]'
                              : 'neon-border bg-background/60 text-foreground hover:bg-primary/15 hover:text-primary'
                          }`}
                        >
                          {isLoading ? t('common.processing') : plan.cta}
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled
                          className="w-full h-11 rounded-full border border-white/10 bg-white/[0.03] text-text-secondary/70 text-xs sm:text-sm font-medium cursor-not-allowed"
                        >
                          {t('landing.freeTitle')}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </ScrollIndicatorArea>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
