"use client";

import { motion } from 'framer-motion';
import { useState } from 'react';
import UpgradeModal from './UpgradeModal';
import { useTranslation } from '@/context/LanguageContext';

interface LimitReachedModalProps {
  isOpen: boolean;
  onClose: () => void;
  resourceName?: string;
}

export default function LimitReachedModal({ isOpen, onClose, resourceName }: LimitReachedModalProps) {
  const [showUpgrade, setShowUpgrade] = useState(false);
  const { t } = useTranslation();

  if (!isOpen && !showUpgrade) return null;

  if (showUpgrade) {
    return <UpgradeModal isOpen={true} onClose={() => { setShowUpgrade(false); onClose(); }} />;
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <motion.div 
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
        className="absolute inset-0 bg-background/80 backdrop-blur-sm"
        onClick={onClose}
      />

      <motion.div 
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 20 }}
        className="relative w-full max-w-sm bg-card glass-panel border border-white/10 rounded-3xl shadow-2xl overflow-hidden flex flex-col p-8 text-center"
      >
        <div className="w-16 h-16 bg-red-500/10 text-red-500 rounded-2xl flex items-center justify-center mx-auto mb-6">
          <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
          </svg>
        </div>
        
        <h2 className="text-2xl font-bold text-foreground font-heading mb-2">{t('subscription.limitReachedTitle')}</h2>
        <p className="text-text-secondary text-sm mb-8">
          {t('subscription.limitReachedDesc', { resource: resourceName || 'items' })}
        </p>

        <div className="flex flex-col gap-3">
          <button 
            onClick={() => setShowUpgrade(true)}
            className="w-full py-3 rounded-xl bg-primary text-background font-bold hover:brightness-110 transition-all shadow-lg shadow-primary/20"
          >
            {t('subscription.upgradeNow')}
          </button>
          <button 
            onClick={onClose}
            className="w-full py-3 rounded-xl border border-white/10 text-foreground font-medium hover:bg-white/5 transition-all"
          >
            {t('subscription.moreInfo')}
          </button>
        </div>
      </motion.div>
    </div>
  );
}
