"use client";

import { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { auth, db } from '@/lib/firebase';
import {
  createUserWithEmailAndPassword,
  signInWithPopup,
  GoogleAuthProvider,
  OAuthProvider,
  updateProfile,
  User,
} from 'firebase/auth';
import { collection, doc, getDoc, getDocFromServer, getDocs, limit, query, setDoc, updateDoc, where } from 'firebase/firestore';
import {
  UserProfileFields,
  UserProfileFormValues,
} from '@/components/auth/UserProfileFields';
import { uploadUserAvatar } from '@/lib/storage-uploads';
import { useTranslation } from '@/context/LanguageContext';

export default function RegisterPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [oauthLoading, setOauthLoading] = useState<'google' | 'apple' | null>(null);

  // Post-registration profile step (shown when registering with a returnUrl like /join)
  const [showProfileStep, setShowProfileStep] = useState(false);
  const [pendingReturnUrl, setPendingReturnUrl] = useState<string | null>(null);
  const [registeredUser, setRegisteredUser] = useState<User | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profile, setProfile] = useState<UserProfileFormValues>({
    fullName: '',
    email: '',
    phone: '',
    address: '',
    jobTitle: '',
    photoPreviewUrl: '',
    photoFile: null,
    photoRemoved: false,
  });

  const router = useRouter();
  const { t } = useTranslation();

  const getSafeReturnUrl = (): string | null => {
    const raw = new URLSearchParams(window.location.search).get('returnUrl');
    if (
      raw &&
      raw.startsWith('/') &&
      !raw.startsWith('//') &&
      !raw.includes('://') &&
      !raw.includes('\\')
    ) {
      return raw;
    }
    return null;
  };

  const handlePostAuthFlow = async (signedInUser: User) => {
    const returnUrl = getSafeReturnUrl();
    await signedInUser.getIdToken().catch(() => {});

    const userRef = doc(db, 'users', signedInUser.uid);
    let existingData: Record<string, any> | null = null;
    try {
      const serverSnap = await getDocFromServer(userRef).catch(() => getDoc(userRef));
      existingData = serverSnap.exists() ? serverSnap.data() : null;
    } catch (readErr) {
      console.error('Error checking existing user account:', readErr);
      setError('No pudimos verificar tu cuenta. Revisa tu conexión e intenta de nuevo.');
      return;
    }

    let hasBusiness = Boolean(
      (Array.isArray(existingData?.memberships) && existingData.memberships.length > 0) ||
        existingData?.currentBusinessId ||
        existingData?.businessId
    );

    if (!hasBusiness) {
      try {
        const ownedSnap = await getDocs(
          query(collection(db, 'businesses'), where('ownerId', '==', signedInUser.uid), limit(1))
        );
        if (!ownedSnap.empty) {
          hasBusiness = true;
        }
      } catch {
        // Ignore fallback query errors if rules/network reject
      }
    }

    if (hasBusiness) {
      router.replace(returnUrl || '/admin');
      return;
    }

    if (returnUrl) {
      setRegisteredUser(signedInUser);
      setPendingReturnUrl(returnUrl);
      setProfile({
        fullName: existingData?.displayName || signedInUser.displayName || '',
        email: existingData?.email || signedInUser.email || email,
        phone: existingData?.phone || '',
        address: existingData?.address || '',
        jobTitle: existingData?.jobTitle || '',
        photoPreviewUrl: existingData?.photoURL || signedInUser.photoURL || '',
        photoFile: null,
        photoRemoved: false,
      });
      setShowProfileStep(true);
      return;
    }

    // Standard registration goes directly to /onboarding Step 1 (Personal Profile Form)
    router.push('/onboarding');
  };

  const handleSaveProfileAndContinue = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetUser = registeredUser || auth.currentUser;
    if (!targetUser) return;

    if (!profile.fullName.trim()) {
      setError(t('onboarding.errorFullNameRequired'));
      return;
    }
    if (!profile.email.trim()) {
      setError(t('onboarding.errorEmailRequired'));
      return;
    }

    setError('');
    setSavingProfile(true);
    try {
      let finalPhotoUrl = profile.photoRemoved
        ? ''
        : profile.photoPreviewUrl || targetUser.photoURL || '';

      if (profile.photoFile) {
        finalPhotoUrl = await uploadUserAvatar(targetUser.uid, profile.photoFile);
      }

      if (auth.currentUser) {
        await updateProfile(auth.currentUser, {
          displayName: profile.fullName.trim(),
          photoURL: finalPhotoUrl || null,
        }).catch(() => {});
      }

      const userRef = doc(db, 'users', targetUser.uid);
      const userSnap = await getDoc(userRef);
      const payload = {
        email: profile.email.trim() || targetUser.email || '',
        contactEmail: profile.email.trim() || targetUser.email || '',
        displayName: profile.fullName.trim(),
        phone: profile.phone.trim(),
        address: profile.address.trim() || null,
        jobTitle: profile.jobTitle.trim() || null,
        photoURL: finalPhotoUrl || null,
        profileCompleted: true,
        updatedAt: new Date(),
      };

      if (userSnap.exists()) {
        await updateDoc(userRef, payload);
      } else {
        await setDoc(userRef, {
          ...payload,
          memberships: [],
          createdAt: new Date(),
        });
      }

      router.push(pendingReturnUrl || '/onboarding');
    } catch (err: any) {
      console.error('Error saving registration profile:', err);
      setError(err?.message || t('onboarding.errorSavingProfile'));
    } finally {
      setSavingProfile(false);
    }
  };

  const handleEmailSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      await handlePostAuthFlow(cred.user);
    } catch (err: any) {
      setError(err.message || t('auth.errorRegister'));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignUp = async () => {
    setError('');
    setOauthLoading('google');
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    try {
      const cred = await signInWithPopup(auth, provider);
      await handlePostAuthFlow(cred.user);
    } catch (err: any) {
      setError(err.message || t('auth.errorGoogle'));
    } finally {
      setOauthLoading(null);
    }
  };

  const handleAppleSignUp = async () => {
    setError('');
    setOauthLoading('apple');
    const provider = new OAuthProvider('apple.com');
    provider.addScope('email');
    provider.addScope('name');
    try {
      const cred = await signInWithPopup(auth, provider);
      await handlePostAuthFlow(cred.user);
    } catch (err: any) {
      setError(err.message || t('auth.errorApple'));
    } finally {
      setOauthLoading(null);
    }
  };

  return (
    <div className="min-h-screen flex bg-[#080B10] text-foreground font-sans selection:bg-primary/30 relative overflow-hidden">
      
      {/* Background ambient lighting */}
      <div className="absolute top-[-10%] left-[-10%] w-[45vw] h-[45vw] bg-primary/5 rounded-full blur-[140px] pointer-events-none" />
      <div className="absolute bottom-[-10%] right-[-10%] w-[40vw] h-[40vw] bg-secondary/5 rounded-full blur-[140px] pointer-events-none" />

      {/* Left Side - Visual Marketing Showcase */}
      <motion.div 
        initial={{ opacity: 0, x: -40 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
        className="hidden lg:flex w-[48%] relative flex-col justify-between p-12 xl:p-16 border-r border-white/10 bg-gradient-to-br from-[#0B0F17]/90 via-[#090C13]/80 to-[#07090E]/95 backdrop-blur-2xl overflow-hidden z-10"
      >
        {/* Specular top glow */}
        <div className="absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-primary/30 to-transparent pointer-events-none" />

        {/* Top brand header */}
        <div className="flex items-center">
          <Link href="/" className="inline-flex items-center group focus:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-xl">
            <Image 
              src="/logo-full.png" 
              alt="MAAT Logo" 
              width={180} 
              height={120} 
              className="w-[90px] lg:w-[100px] xl:w-[112px] h-auto object-contain transition-transform group-hover:scale-105" 
              priority 
            />
          </Link>
        </div>

        {/* Center Hero & Value Pillars */}
        <div className="my-auto py-8 max-w-lg">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-primary/10 border border-primary/20 text-xs font-semibold text-primary mb-6">
            <span className="w-1.5 h-1.5 rounded-full bg-primary" />
            <span className="uppercase tracking-widest text-[10px]">{t('auth.badgeSaaS')}</span>
          </div>

          <h1 className="text-4xl xl:text-5xl font-heading font-bold tracking-tight mb-5 leading-[1.15] text-foreground">
            {t('auth.marketingTitle1')}{' '}
            <span className="text-primary italic font-serif font-normal">{t('auth.marketingTitle2')}</span>
          </h1>

          <p className="text-text-secondary text-sm xl:text-base font-light leading-relaxed mb-8">
            {t('auth.marketingSubtitle')}
          </p>

          {/* 3 Core Trust Pillars */}
          <div className="space-y-3.5">
            <div className="p-3.5 rounded-2xl bg-white/[0.02] border border-white/5 flex items-center gap-3.5 hover:border-white/15 transition-colors">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
                </svg>
              </div>
              <div className="min-w-0">
                <h4 className="text-xs font-semibold text-foreground tracking-tight">{t('auth.feature1Title')}</h4>
                <p className="text-[11px] text-text-secondary/70 truncate font-light">{t('auth.feature1Desc')}</p>
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-white/[0.02] border border-white/5 flex items-center gap-3.5 hover:border-white/15 transition-colors">
              <div className="w-9 h-9 rounded-xl bg-primary/10 border border-primary/20 text-primary flex items-center justify-center shrink-0">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
                </svg>
              </div>
              <div className="min-w-0">
                <h4 className="text-xs font-semibold text-foreground tracking-tight">{t('auth.feature2Title')}</h4>
                <p className="text-[11px] text-text-secondary/70 truncate font-light">{t('auth.feature2Desc')}</p>
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-white/[0.02] border border-white/5 flex items-center gap-3.5 hover:border-white/15 transition-colors">
              <div className="w-9 h-9 rounded-xl bg-blue-500/10 border border-blue-500/20 text-blue-400 flex items-center justify-center shrink-0">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
                </svg>
              </div>
              <div className="min-w-0">
                <h4 className="text-xs font-semibold text-foreground tracking-tight">{t('auth.feature3Title')}</h4>
                <p className="text-[11px] text-text-secondary/70 truncate font-light">{t('auth.feature3Desc')}</p>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom security footnote */}
        <div className="flex items-center gap-2 text-xs text-text-secondary/60 font-light border-t border-white/5 pt-6">
          <svg className="w-4 h-4 text-primary shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
          </svg>
          <span>{t('landing.securityBadge')}</span>
        </div>
      </motion.div>

      {/* Right Side - Elevated Auth Card */}
      <div className="w-full lg:w-[52%] flex flex-col items-center justify-center p-6 sm:p-10 lg:p-12 relative z-10">
        
        {/* Top navigation back button */}
        <div className="w-full max-w-md flex justify-between items-center mb-6">
          <Link 
            href="/" 
            className="inline-flex items-center gap-2 text-xs text-text-secondary hover:text-primary transition-colors py-1.5 px-3 rounded-xl hover:bg-white/5"
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
            </svg>
            <span>{t('auth.backToHome')}</span>
          </Link>
        </div>

        {/* Auth Card Box */}
        <motion.div 
          initial={{ opacity: 0, y: 24, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.5, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
          className={`w-full ${showProfileStep ? 'max-w-xl' : 'max-w-md'} bg-[#0C1017]/90 backdrop-blur-2xl border border-white/10 rounded-3xl p-7 sm:p-9 shadow-[0_24px_80px_rgba(0,0,0,0.7)] relative overflow-hidden transition-all`}
        >
          {/* Subtle top specular border line */}
          <div className="absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-primary/40 to-transparent pointer-events-none" />

          {showProfileStep ? (
            <form onSubmit={handleSaveProfileAndContinue} className="space-y-5">
              <div className="text-center mb-2">
                <h2 className="text-xl sm:text-2xl font-heading font-bold text-foreground tracking-tight">
                  {t('onboarding.completeProfileTitle')}
                </h2>
                <p className="text-text-secondary font-light text-xs sm:text-sm mt-1">
                  {t('onboarding.completeProfileSubtitle')}
                </p>
              </div>

              <AnimatePresence>
                {error && (
                  <motion.div
                    initial={{ opacity: 0, y: -8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    className="p-3.5 rounded-2xl bg-red-500/10 border border-red-500/25 text-red-400 text-xs flex items-start gap-2.5"
                  >
                    <span className="flex-1 leading-relaxed">{error}</span>
                  </motion.div>
                )}
              </AnimatePresence>

              <UserProfileFields
                values={profile}
                onChange={(patch) => setProfile((prev) => ({ ...prev, ...patch }))}
                disabled={savingProfile}
              />

              <button
                type="submit"
                disabled={savingProfile || !profile.fullName.trim() || !profile.email.trim()}
                className="w-full h-12 rounded-xl bg-primary text-black font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(0,255,194,0.25)] hover:shadow-[0_0_30px_rgba(0,255,194,0.45)] transition-all disabled:opacity-50 cursor-pointer"
              >
                {savingProfile ? (
                  <>
                    <div className="w-4 h-4 border-2 border-black border-t-transparent rounded-full animate-spin" />
                    <span>{t('onboarding.savingProfile')}</span>
                  </>
                ) : (
                  <span>{t('onboarding.saveProfileContinue')}</span>
                )}
              </button>
            </form>
          ) : (
            <>
          {/* Brand Logo & Header */}
          <div className="text-center mb-6 sm:mb-7">
            <Link href="/" className="inline-block mb-3 sm:mb-4 group focus:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-2xl">
              <Image 
                src="/logo-full.png" 
                alt="MAAT Logo" 
                width={180} 
                height={120} 
                className="w-[90px] sm:w-[100px] md:w-[112px] lg:w-[124px] h-auto max-w-full object-contain mx-auto transition-transform group-hover:scale-105" 
                priority 
              />
            </Link>
            <h2 className="text-xl sm:text-2xl font-heading font-bold text-foreground tracking-tight">
              {t('auth.registerTitle')}
            </h2>
            <p className="text-text-secondary font-light text-xs sm:text-sm mt-1">
              {t('auth.registerSubtitle')}
            </p>
          </div>

          {/* Redesigned Premium Social Auth Buttons */}
          <div className="space-y-3 mb-6">
            {/* Google Button */}
            <button 
              type="button"
              onClick={handleGoogleSignUp} 
              disabled={oauthLoading !== null || loading}
              className="w-full h-12 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] active:bg-white/[0.02] border border-white/10 hover:border-white/20 active:scale-[0.99] transition-all duration-200 flex items-center justify-center gap-3.5 text-xs sm:text-sm font-medium text-foreground group shadow-sm disabled:opacity-50 cursor-pointer"
            >
              {oauthLoading === 'google' ? (
                <div className="w-5 h-5 border-2 border-primary border-t-transparent rounded-full animate-spin" />
              ) : (
                <svg className="w-5 h-5 group-hover:scale-110 transition-transform shrink-0" viewBox="0 0 24 24">
                  <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
                  <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
                  <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
                  <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
                </svg>
              )}
              <span>{t('auth.googleSignUp')}</span>
            </button>

            {/* Apple Button */}
            <button 
              type="button"
              onClick={handleAppleSignUp}
              disabled={oauthLoading !== null || loading}
              className="w-full h-12 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] active:bg-white/[0.02] border border-white/10 hover:border-white/20 active:scale-[0.99] transition-all duration-200 flex items-center justify-center gap-3.5 text-xs sm:text-sm font-medium text-foreground group shadow-sm disabled:opacity-50 cursor-pointer"
            >
              {oauthLoading === 'apple' ? (
                <div className="w-5 h-5 border-2 border-primary border-t-transparent rounded-full animate-spin" />
              ) : (
                <svg className="w-5 h-5 text-white group-hover:scale-110 transition-transform shrink-0" fill="currentColor" viewBox="0 0 24 24">
                  <path d="M17.05 20.28c-.98.95-2.05.8-3.08.35-1.09-.46-2.09-.48-3.24 0-1.44.62-2.2.44-3.06-.35C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.09 2.31-.86 3.59-.8 1.51.05 2.78.58 3.65 1.53-2.91 1.59-2.4 5.76.62 6.94-.65 1.77-1.47 3.39-2.94 4.5zM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.29 2.58-2.34 4.5-3.74 4.25z"/>
                </svg>
              )}
              <span>{t('auth.appleSignUp')}</span>
            </button>
          </div>

          {/* Divider */}
          <div className="flex items-center my-6 text-text-secondary/40 before:flex-1 before:border-t before:border-white/10 after:flex-1 after:border-t after:border-white/10">
            <span className="px-3.5 text-[11px] font-medium uppercase tracking-wider text-text-secondary/70">
              {t('auth.orEmail')}
            </span>
          </div>

          {/* Email / Password Form */}
          <form onSubmit={handleEmailSignUp} className="space-y-4">
            
            {/* Error Message Alert */}
            <AnimatePresence>
              {error && (
                <motion.div 
                  initial={{ opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  className="p-3.5 rounded-2xl bg-red-500/10 border border-red-500/25 text-red-400 text-xs flex items-start gap-2.5"
                >
                  <svg className="w-4 h-4 shrink-0 mt-0.5 text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                  </svg>
                  <span className="flex-1 leading-relaxed">{error}</span>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Email Field */}
            <div>
              <label className="block text-xs font-medium text-text-secondary mb-1.5">
                {t('auth.emailLabel')} *
              </label>
              <div className="relative">
                <input 
                  type="email" 
                  required 
                  value={email} 
                  onChange={(e) => setEmail(e.target.value)} 
                  placeholder={t('auth.emailPlaceholder')} 
                  className="w-full h-11 pl-10 pr-4 bg-black/40 border border-white/10 rounded-xl text-foreground text-xs sm:text-sm placeholder:text-text-secondary/40 focus:outline-none focus:border-primary/60 focus:ring-1 focus:ring-primary/40 transition-all"
                />
                <svg className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-text-secondary/60 pointer-events-none" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M16 12a4 4 0 10-8 0 4 4 0 008 0zm0 0v1.5a2.5 2.5 0 005 0V12a9 9 0 10-9 9m4.5-1.206a8.959 8.959 0 01-4.5 1.207" />
                </svg>
              </div>
            </div>

            {/* Password Field with Show/Hide Toggle */}
            <div>
              <label className="block text-xs font-medium text-text-secondary mb-1.5">
                {t('auth.passwordLabel')} *
              </label>
              <div className="relative">
                <input 
                  type={showPassword ? "text" : "password"} 
                  required 
                  value={password} 
                  onChange={(e) => setPassword(e.target.value)} 
                  placeholder={t('auth.passwordPlaceholder')} 
                  className="w-full h-11 pl-10 pr-11 bg-black/40 border border-white/10 rounded-xl text-foreground text-xs sm:text-sm placeholder:text-text-secondary/40 focus:outline-none focus:border-primary/60 focus:ring-1 focus:ring-primary/40 transition-all"
                />
                <svg className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-text-secondary/60 pointer-events-none" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                </svg>
                
                {/* Eye Show/Hide Toggle Button */}
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? "Ocultar contraseña" : "Ver contraseña"}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-text-secondary/60 hover:text-foreground transition-colors p-0.5 cursor-pointer"
                >
                  {showPassword ? (
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l18 18" />
                    </svg>
                  ) : (
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                    </svg>
                  )}
                </button>
              </div>
            </div>

            {/* Terms notice */}
            <p className="text-[11px] text-text-secondary/65 leading-relaxed pt-1">
              {t('auth.termsNoticePrefix')}{' '}
              <Link href="/terms" className="text-primary hover:underline">
                {t('landing.fTerms')}
              </Link>{' '}
              {t('auth.termsNoticeAnd')}{' '}
              <Link href="/privacy" className="text-primary hover:underline">
                {t('landing.fPrivacy')}
              </Link>.
            </p>

            {/* Submit Button */}
            <button 
              type="submit" 
              disabled={loading || oauthLoading !== null} 
              className="w-full h-12 mt-2 rounded-xl bg-primary text-black font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(0,255,194,0.25)] hover:shadow-[0_0_30px_rgba(0,255,194,0.45)] hover:scale-[1.01] active:scale-[0.99] transition-all disabled:opacity-50 cursor-pointer"
            >
              {loading ? (
                <div className="w-5 h-5 border-2 border-black border-t-transparent rounded-full animate-spin" />
              ) : (
                <>
                  <span>{t('auth.registerButton')}</span>
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" />
                  </svg>
                </>
              )}
            </button>
          </form>

          {/* Bottom Login Link */}
          <div className="text-center mt-7 pt-5 border-t border-white/5">
            <p className="text-text-secondary text-xs sm:text-sm font-light">
              {t('auth.haveAccount')}{' '}
              <Link 
                href="/login" 
                onClick={(e) => {
                  const returnUrl = new URLSearchParams(window.location.search).get('returnUrl');
                  if (returnUrl) {
                    e.preventDefault();
                    router.push(`/login?returnUrl=${encodeURIComponent(returnUrl)}`);
                  }
                }} 
                className="text-primary font-medium hover:underline inline-flex items-center gap-1"
              >
                <span>{t('auth.signIn')}</span>
                <span aria-hidden="true">&rarr;</span>
              </Link>
            </p>
          </div>
            </>
          )}
        </motion.div>
      </div>

    </div>
  );
}
