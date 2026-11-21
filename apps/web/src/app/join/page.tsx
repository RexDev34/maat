"use client";

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import Image from 'next/image';
import { useAuth } from '@/components/auth/AuthProvider';
import { acceptInviteCode } from '@/lib/staff';
import { useTranslation } from '@/context/LanguageContext';
import { LanguageToggle } from '@/components/layout/LanguageToggle';

export default function JoinPage() {
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const router = useRouter();
  const { user } = useAuth();
  const { t } = useTranslation();

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!user) {
      // Not logged in -> redirect to login with returnUrl
      router.push(`/login?returnUrl=${encodeURIComponent('/join?code=' + code)}`);
      return;
    }

    if (!code || code.length !== 7) {
      setError(t('join.invalidCode'));
      return;
    }

    setError('');
    setLoading(true);
    
    try {
      await acceptInviteCode(code, user);
      setSuccess(true);
      setTimeout(() => {
        window.location.href = '/admin'; // Hard redirect to reload auth state
      }, 2000);
    } catch (err: any) {
      setError(err.message || "Failed to join workspace.");
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background text-foreground font-sans p-4 relative overflow-hidden selection:bg-primary/30">
      {/* Top right language toggle */}
      <div className="absolute top-6 right-6 z-50">
        <LanguageToggle variant="pill" />
      </div>
      
      {/* Background elements */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,_var(--tw-gradient-stops))] from-primary/5 via-background to-background"></div>
      
      <motion.div 
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6 }}
        className="w-full max-w-md relative z-10 glass-panel p-8 sm:p-10 rounded-3xl border border-white/5 shadow-2xl text-center"
      >
        <div className="w-16 h-16 bg-card rounded-2xl flex items-center justify-center mx-auto mb-6 shadow-lg border border-white/10">
           <Image src="/logo-icon.png" alt="MAAT Icon" width={40} height={40} className="object-contain" />
        </div>
        
        {!success ? (
          <>
            <h2 className="text-2xl font-heading font-bold mb-2">{t('join.title')}</h2>
            <p className="text-text-secondary font-light text-sm mb-8">
              {user ? t('join.subtitleUser') : t('join.subtitleGuest')}
            </p>

            {error && (
              <div className="p-3 mb-6 rounded-xl bg-red-500/10 border border-red-500/20 text-red-500 text-sm text-center">
                {error}
              </div>
            )}

            <form onSubmit={handleJoin} className="space-y-6">
              <div>
                <input 
                  type="text" 
                  value={code} 
                  onChange={(e) => {
                    let val = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
                    if (val.length > 3) val = val.slice(0,3) + '-' + val.slice(3,6);
                    setCode(val);
                  }} 
                  placeholder={t('join.placeholder')}
                  maxLength={7}
                  className="w-full bg-input/50 border border-white/5 rounded-xl px-4 py-4 text-center text-2xl font-bold tracking-[0.3em] text-foreground focus:border-primary focus:ring-1 focus:ring-primary transition-all uppercase" 
                />
              </div>

              <button 
                type="submit"
                disabled={loading || code.length !== 7}
                className="w-full bg-primary text-background font-bold py-3 px-4 rounded-xl hover:shadow-[0_0_20px_rgba(32,201,151,0.4)] transition-all disabled:opacity-50"
              >
                {loading ? t('join.validating') : (user ? t('join.joinButton') : t('join.signInToJoin'))}
              </button>
            </form>
          </>
        ) : (
          <div className="space-y-4">
            <div className="w-16 h-16 bg-primary/20 text-primary rounded-full flex items-center justify-center mx-auto mb-4 border border-primary/30">
              <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <h2 className="text-2xl font-heading font-bold">{t('common.success')}</h2>
            <p className="text-text-secondary text-sm">
              {t('join.successRedirect')}
            </p>
          </div>
        )}
      </motion.div>
    </div>
  );
}
