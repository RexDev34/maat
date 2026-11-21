"use client";

import { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import { auth } from '@/lib/firebase';
import { signInWithEmailAndPassword, signInWithPopup, GoogleAuthProvider } from 'firebase/auth';
import { useTranslation } from '@/context/LanguageContext';
import { LanguageToggle } from '@/components/layout/LanguageToggle';

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const router = useRouter();
  const { t } = useTranslation();

  const handleEmailSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await signInWithEmailAndPassword(auth, email, password);
      const returnUrl = new URLSearchParams(window.location.search).get('returnUrl');
      router.push(returnUrl || '/admin');
    } catch (err: any) {
      setError(err.message || t('auth.errorLogin'));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError('');
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    try {
      await signInWithPopup(auth, provider);
      const returnUrl = new URLSearchParams(window.location.search).get('returnUrl');
      router.push(returnUrl || '/admin');
    } catch (err: any) {
      setError(err.message || t('auth.errorGoogle'));
    }
  };

  return (
    <div className="min-h-screen flex bg-background text-foreground font-sans selection:bg-primary/30 relative">
      {/* Top right language toggle */}
      <div className="absolute top-6 right-6 z-50">
        <LanguageToggle variant="pill" />
      </div>
      
      {/* Left Side - Visual/Marketing */}
      <motion.div 
        initial={{ opacity: 0, x: -50 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.8, ease: "easeOut" }}
        className="hidden lg:flex w-1/2 relative bg-card flex-col items-center justify-center p-12 overflow-hidden border-r border-white/5"
      >
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,_var(--tw-gradient-stops))] from-secondary/10 via-background to-background opacity-70"></div>
        
        <div className="relative z-10 text-center max-w-lg">
          <div className="w-20 h-20 flex items-center justify-center mx-auto mb-8">
             <Image src="/logo-icon.png" alt="MAAT Icon" width={56} height={56} className="object-contain" />
          </div>
          <h1 className="text-4xl font-heading font-semibold mb-6 leading-tight tracking-tight">
            {t('auth.marketingTitle1')} <br/>
            <span className="text-primary italic">{t('auth.marketingTitle2')}</span>
          </h1>
          <p className="text-text-secondary text-lg font-light leading-relaxed">
            {t('auth.marketingSubtitle')}
          </p>
        </div>
      </motion.div>

      {/* Right Side - Form */}
      <div className="w-full lg:w-1/2 flex flex-col items-center justify-center p-8 sm:p-12">
        <motion.div 
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.2, ease: "easeOut" }}
          className="w-full max-w-sm"
        >
          <div className="text-center mb-5">
            <Link href="/" className="lg:hidden mb-5 block w-32 mx-auto">
              <Image src="/logo-full.png" alt="MAAT Logo" width={128} height={42} className="object-contain" priority />
            </Link>
            <h2 className="text-xl md:text-2xl font-heading font-semibold mb-1 tracking-tight">{t('auth.loginTitle')}</h2>
            <p className="text-text-secondary font-light text-sm">{t('auth.loginSubtitle')}</p>
          </div>

          <div className="space-y-2">
            <button onClick={handleGoogleSignIn} className="w-full glass-panel text-foreground py-2 px-4 rounded-xl font-medium hover:bg-white/5 transition-all flex items-center justify-center gap-3">
              <svg className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
                <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
                <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
                <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
                <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
              </svg>
              {t('auth.googleLogin')}
            </button>
            <button className="w-full glass-panel text-foreground py-2 px-4 rounded-xl font-medium hover:bg-white/5 transition-all flex items-center justify-center gap-3">
              <svg className="w-5 h-5 text-foreground" fill="currentColor" viewBox="0 0 24 24"><path d="M17.05 20.28c-.98.95-2.05.8-3.08.35-1.09-.46-2.09-.48-3.24 0-1.44.62-2.2.44-3.06-.35C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.09 2.31-.86 3.59-.8 1.51.05 2.78.58 3.65 1.53-2.91 1.59-2.4 5.76.62 6.94-.65 1.77-1.47 3.39-2.94 4.5zM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.29 2.58-2.34 4.5-3.74 4.25z"/></svg>
              {t('auth.appleLogin')}
            </button>
          </div>

          <div className="flex items-center my-3 text-text-secondary/50 before:flex-1 before:border-t before:border-border/50 after:flex-1 after:border-t after:border-border/50">
            <span className="px-4 text-[10px] font-medium uppercase tracking-widest text-text-secondary">{t('common.or')}</span>
          </div>

          <form onSubmit={handleEmailSignIn} className="space-y-2">
            {error && (
              <div className="p-2 rounded-xl bg-red-500/10 border border-red-500/20 text-red-500 text-xs">
                {error}
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-text-secondary mb-1">{t('auth.emailLabel')}</label>
              <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t('auth.emailPlaceholder')} className="w-full bg-input/50 backdrop-blur-sm border border-white/5 rounded-xl px-4 py-2 text-foreground focus:outline-none focus:border-secondary focus:ring-1 focus:ring-secondary transition-all placeholder:text-text-secondary/50 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-text-secondary mb-1 flex justify-between items-center">
                {t('auth.passwordLabel')}
                <Link href="/forgot-password" className="text-primary hover:underline font-normal text-xs">{t('auth.forgotPassword')}</Link>
              </label>
              <input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} placeholder={t('auth.passwordPlaceholder')} className="w-full bg-input/50 backdrop-blur-sm border border-white/5 rounded-xl px-4 py-2 text-foreground focus:outline-none focus:border-secondary focus:ring-1 focus:ring-secondary transition-all placeholder:text-text-secondary/50 text-sm" />
            </div>
            <button type="submit" disabled={loading} className="w-full bg-gradient-to-r from-primary to-accent text-background font-semibold py-2.5 px-4 rounded-xl hover:shadow-[0_0_20px_rgba(32,201,151,0.4)] hover:-translate-y-0.5 transition-all mt-4 disabled:opacity-50">
              {loading ? t('common.processing') : t('auth.loginButton')}
            </button>
          </form>

          <p className="text-center text-text-secondary text-sm mt-6 font-light">
            {t('auth.noAccount')}{' '}
            <Link href="/register" onClick={(e) => {
              const returnUrl = new URLSearchParams(window.location.search).get('returnUrl');
              if (returnUrl) {
                e.preventDefault();
                router.push(`/register?returnUrl=${encodeURIComponent(returnUrl)}`);
              }
            }} className="text-primary font-medium hover:underline">{t('auth.signUp')}</Link>
          </p>
        </motion.div>
      </div>
    </div>
  );
}
