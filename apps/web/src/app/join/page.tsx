"use client";

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import Image from 'next/image';
import { signOut } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import { useAuth } from '@/components/auth/AuthProvider';
import { acceptInviteCode } from '@/lib/staff';
import { useTranslation } from '@/context/LanguageContext';

const formatCodeInput = (raw: string) => {
  const clean = raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
  if (clean.length <= 4) return clean;
  if (clean.length <= 8) return `${clean.slice(0, 4)}-${clean.slice(4)}`;
  return `${clean.slice(0, 4)}-${clean.slice(4, 8)}-${clean.slice(8, 12)}`;
};

const isValidCode = (val: string) => {
  const clean = val.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return clean.length === 12 || clean.length === 6;
};

export default function JoinPage() {
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [joinedBusinessName, setJoinedBusinessName] = useState('');
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const { t } = useTranslation();

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!user) {
      router.push(`/login?returnUrl=${encodeURIComponent('/join')}`);
      return;
    }

    if (!code || !isValidCode(code)) {
      setError(t('join.invalidCode'));
      return;
    }

    setError('');
    setLoading(true);

    try {
      const result = await acceptInviteCode(code, user);
      if (result?.businessName) {
        setJoinedBusinessName(result.businessName);
      }
      setSuccess(true);
      setTimeout(() => {
        window.location.href = '/admin'; // Hard redirect to refresh state & memberships
      }, 1800);
    } catch (err: any) {
      setError(err?.message || "Error al unirse al espacio de trabajo.");
      setLoading(false);
    }
  };

  const handleSwitchAccount = async () => {
    try {
      await signOut(auth);
      router.push(`/login?returnUrl=${encodeURIComponent('/join')}`);
    } catch (err) {
      console.error("Error signing out:", err);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background text-foreground font-sans p-4 relative overflow-hidden selection:bg-primary/30">
      {/* Background glow effects */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,_var(--tw-gradient-stops))] from-primary/10 via-background to-background pointer-events-none" />
      <div className="absolute -top-40 -right-40 w-96 h-96 bg-primary/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-40 -left-40 w-96 h-96 bg-primary/5 rounded-full blur-3xl pointer-events-none" />

      <motion.div
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: 'easeOut' }}
        className="w-full max-w-md relative z-10 glass-panel p-8 sm:p-10 rounded-3xl border border-white/10 shadow-2xl text-center backdrop-blur-xl"
      >
        {/* Chameleon Brand Icon */}
        <div className="w-16 h-16 bg-card/80 rounded-2xl flex items-center justify-center mx-auto mb-6 shadow-lg border border-white/10 ring-1 ring-white/5">
          <Image
            src="/logo-icon.png"
            alt="MAAT Icon"
            width={40}
            height={40}
            className="object-contain"
            style={{ width: 'auto', height: 'auto' }}
            priority
          />
        </div>

        {authLoading ? (
          <div className="py-12 flex flex-col items-center justify-center space-y-4">
            <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
            <p className="text-xs text-text-secondary animate-pulse">{t('common.loading') || 'Cargando...'}</p>
          </div>
        ) : success ? (
          <motion.div
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="space-y-4 py-4"
          >
            <div className="w-16 h-16 bg-primary/20 text-primary rounded-full flex items-center justify-center mx-auto mb-4 border border-primary/30 shadow-[0_0_24px_rgba(32,201,151,0.3)]">
              <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <h2 className="text-2xl font-heading font-bold text-foreground">{t('common.success') || '¡Éxito!'}</h2>
            <p className="text-text-secondary text-sm">
              {joinedBusinessName
                ? `¡Te has unido exitosamente a ${joinedBusinessName}! Redirigiendo...`
                : t('join.successRedirect')}
            </p>
          </motion.div>
        ) : !user ? (
          /* =========================================================
             PHASE 1: Guest / Unauthenticated flow
             Requires the user to log in or register before requesting code
             ========================================================= */
          <div className="space-y-6">
            <div>
              <span className="inline-block px-3 py-1 text-xs font-semibold uppercase tracking-wider text-primary bg-primary/10 border border-primary/20 rounded-full mb-3">
                Paso 1 de 2
              </span>
              <h2 className="text-2xl font-heading font-bold mb-2 text-foreground">
                {t('join.title')}
              </h2>
              <p className="text-text-secondary text-sm leading-relaxed">
                {t('join.subtitleGuest')}
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-white/[0.02] border border-white/5 text-left space-y-2">
              <div className="flex items-start gap-3">
                <div className="w-6 h-6 rounded-full bg-primary/20 text-primary flex items-center justify-center flex-shrink-0 text-xs font-bold mt-0.5">
                  1
                </div>
                <div>
                  <p className="text-xs font-semibold text-foreground">Inicia sesión o regístrate</p>
                  <p className="text-xs text-text-secondary">Usa tu correo para vincular tu cuenta al negocio.</p>
                </div>
              </div>
              <div className="flex items-start gap-3 pt-2 border-t border-white/5">
                <div className="w-6 h-6 rounded-full bg-white/10 text-text-secondary flex items-center justify-center flex-shrink-0 text-xs font-bold mt-0.5">
                  2
                </div>
                <div>
                  <p className="text-xs font-semibold text-text-secondary">Código de confirmación</p>
                  <p className="text-xs text-text-secondary/70">Posteriormente ingresarás el código de un solo uso.</p>
                </div>
              </div>
            </div>

            <div className="space-y-3 pt-2">
              <button
                type="button"
                onClick={() => router.push(`/login?returnUrl=${encodeURIComponent('/join')}`)}
                className="w-full bg-primary text-background font-bold py-3.5 px-4 rounded-xl hover:shadow-[0_0_24px_rgba(32,201,151,0.4)] transition-all flex items-center justify-center gap-2 group cursor-pointer"
              >
                <span>{t('join.loginBtn')}</span>
                <svg className="w-4 h-4 transition-transform group-hover:translate-x-1" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" />
                </svg>
              </button>

              <button
                type="button"
                onClick={() => router.push(`/register?returnUrl=${encodeURIComponent('/join')}`)}
                className="w-full bg-white/5 hover:bg-white/10 text-foreground font-semibold py-3.5 px-4 rounded-xl border border-white/10 transition-all cursor-pointer"
              >
                {t('join.registerBtn')}
              </button>
            </div>
          </div>
        ) : (
          /* =========================================================
             PHASE 2: Authenticated user flow
             User is logged in -> Enter confirmation code (manual, no autofill)
             ========================================================= */
          <div className="space-y-6">
            <div>
              <span className="inline-block px-3 py-1 text-xs font-semibold uppercase tracking-wider text-primary bg-primary/10 border border-primary/20 rounded-full mb-3">
                Paso 2 de 2
              </span>
              <h2 className="text-2xl font-heading font-bold mb-2 text-foreground">
                Código de Confirmación
              </h2>
              <p className="text-text-secondary text-sm">
                {t('join.subtitleUser')}
              </p>
            </div>

            {/* Authenticated user identifier pill */}
            <div className="flex items-center justify-between p-3 rounded-xl bg-white/[0.03] border border-white/5 text-xs text-left">
              <div className="flex items-center gap-2 overflow-hidden">
                <div className="w-7 h-7 rounded-full bg-primary/20 text-primary flex items-center justify-center font-bold flex-shrink-0 text-xs">
                  {(user.displayName || user.email || 'U').charAt(0).toUpperCase()}
                </div>
                <div className="truncate">
                  <p className="text-text-secondary text-[10px] uppercase tracking-wider">{t('join.signedInAs')}</p>
                  <p className="font-semibold text-foreground truncate">{user.displayName || user.email}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleSwitchAccount}
                className="text-xs text-primary hover:underline flex-shrink-0 ml-2 cursor-pointer"
              >
                {t('join.switchAccount')}
              </button>
            </div>

            <AnimatePresence>
              {error && (
                <motion.div
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-xs leading-relaxed text-left flex items-start gap-2.5"
                >
                  <svg className="w-4 h-4 text-red-400 flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                  </svg>
                  <span>{error}</span>
                </motion.div>
              )}
            </AnimatePresence>

            <form onSubmit={handleJoin} className="space-y-5">
              <div>
                <label className="block text-xs font-medium text-text-secondary mb-2 text-left">
                  Código de 12 dígitos
                </label>
                <input
                  type="text"
                  value={code}
                  onChange={(e) => setCode(formatCodeInput(e.target.value))}
                  placeholder={t('join.placeholder')}
                  maxLength={14}
                  autoComplete="off"
                  spellCheck="false"
                  className="w-full bg-input/50 border border-white/10 rounded-xl px-4 py-4 text-center text-xl sm:text-2xl font-bold tracking-[0.2em] sm:tracking-[0.25em] text-foreground focus:border-primary focus:ring-1 focus:ring-primary transition-all uppercase placeholder:text-white/20"
                />
                <p className="text-[11px] text-text-secondary/70 mt-2 text-left">
                  {t('join.singleUseNotice')}
                </p>
              </div>

              <button
                type="submit"
                disabled={loading || !isValidCode(code)}
                className="w-full bg-primary text-background font-bold py-3.5 px-4 rounded-xl hover:shadow-[0_0_24px_rgba(32,201,151,0.4)] transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center gap-2"
              >
                {loading ? (
                  <>
                    <div className="w-4 h-4 border-2 border-background border-t-transparent rounded-full animate-spin" />
                    <span>{t('join.validating')}</span>
                  </>
                ) : (
                  <span>{t('join.joinButton')}</span>
                )}
              </button>
            </form>
          </div>
        )}
      </motion.div>
    </div>
  );
}
