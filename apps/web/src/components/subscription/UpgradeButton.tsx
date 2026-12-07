"use client";

import { useState, useEffect } from 'react';
import { useAuth } from '@/components/auth/AuthProvider';
import { getActivePlan, PlanType } from '@/lib/subscriptions';
import UpgradeModal from './UpgradeModal';
import { motion } from 'framer-motion';
import { useTranslation } from '@/context/LanguageContext';

export default function UpgradeButton() {
  const { user } = useAuth();
  const { t } = useTranslation();
  const [plan, setPlan] = useState<PlanType | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);

  useEffect(() => {
    if (user?.currentBusinessId) {
      getActivePlan(user.currentBusinessId).then(setPlan);
    }
  }, [user?.currentBusinessId]);

  // Se muestra en Free, Starter y durante la prueba (hay un plan superior al cual mejorar).
  if (!plan || plan === 'ENTERPRISE' || plan === 'PRO') return null;

  return (
    <>
      <motion.button
        whileHover={{ scale: 1.02 }}
        whileTap={{ scale: 0.98 }}
        onClick={() => setIsModalOpen(true)}
        className="mt-auto mb-4 mx-4 p-4 rounded-2xl bg-gradient-to-r from-primary/20 to-secondary/20 border border-primary/30 relative overflow-hidden group cursor-pointer"
      >
        <div className="absolute inset-0 bg-gradient-to-r from-primary/10 to-secondary/10 opacity-0 group-hover:opacity-100 transition-opacity"></div>
        <div className="relative z-10 flex flex-col items-start text-left">
          <span className="text-xs font-bold text-primary uppercase tracking-wider mb-1">
            {plan === 'TRIAL' ? t('subscription.trialActive') : t('subscription.freePlan')}
          </span>
          <span className="text-sm text-foreground font-medium mb-2">
            {t('subscription.unlockPotential')}
          </span>
          <span className="text-xs text-primary font-medium flex items-center gap-1 group-hover:gap-2 transition-all">
            {t('subscription.upgradeToProBtn')}
            <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
            </svg>
          </span>
        </div>
      </motion.button>

      <UpgradeModal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} />
    </>
  );
}
