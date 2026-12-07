"use client";

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import Image from 'next/image';
import { updateProfile } from 'firebase/auth';
import { useAuth, invalidateAuthProfileCache } from '@/components/auth/AuthProvider';
import { auth, db } from '@/lib/firebase';
import { doc, setDoc, collection, arrayUnion, updateDoc, getDoc } from 'firebase/firestore';
import { CustomSelect } from '@/components/ui/CustomSelect';
import {
  UserProfileFields,
  UserProfileFormValues,
} from '@/components/auth/UserProfileFields';
import { uploadUserAvatar } from '@/lib/storage-uploads';
import { useTranslation } from '@/context/LanguageContext';
import { 
  INDUSTRY_OPTIONS, 
  COUNTRY_OPTIONS, 
  CURRENCY_OPTIONS, 
  TIMEZONE_OPTIONS 
} from '@/lib/constants/onboarding';

export default function OnboardingPage() {
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [error, setError] = useState('');
  const router = useRouter();
  const { user, loading: authLoading, profileError, retryProfileLoad } = useAuth();
  const { t } = useTranslation();

  // Redirect already-onboarded users directly to /admin so they never see duplicate registration
  useEffect(() => {
    if (authLoading || profileError) return;
    if (!user) {
      router.replace('/login');
      return;
    }
    const alreadyHasBusiness = Boolean(
      !user.needsOnboarding &&
        (user.currentBusinessId ||
          user.businessId ||
          (Array.isArray(user.memberships) && user.memberships.length > 0))
    );
    if (alreadyHasBusiness) {
      router.replace('/admin');
    }
  }, [authLoading, profileError, user, router]);

  // Step 1: Personal Profile Info
  const initializedUserRef = useRef<string | null>(null);
  const [uploadedPhotoUrl, setUploadedPhotoUrl] = useState<string>('');
  const [profile, setProfile] = useState<UserProfileFormValues>({
    fullName: user?.displayName || '',
    email: user?.email || '',
    phone: user?.phone || '',
    address: user?.address || '',
    jobTitle: user?.jobTitle || '',
    photoPreviewUrl: user?.photoURL || '',
    photoFile: null,
    photoRemoved: false,
  });

  useEffect(() => {
    if (!user || initializedUserRef.current === user.uid) return;
    initializedUserRef.current = user.uid;
    setProfile((prev) => ({
      ...prev,
      fullName: prev.fullName || user.displayName || '',
      email: prev.email || user.email || '',
      phone: prev.phone || user.phone || '',
      address: prev.address || user.address || '',
      jobTitle: prev.jobTitle || user.jobTitle || '',
      photoPreviewUrl: prev.photoPreviewUrl || user.photoURL || '',
    }));
  }, [user]);

  const updateProfileValues = (patch: Partial<UserProfileFormValues>) => {
    setProfile((prev) => ({ ...prev, ...patch }));
  };

  // Step 2: Business Details
  const [businessName, setBusinessName] = useState('');
  const [industry, setIndustry] = useState('restaurant');
  const [country, setCountry] = useState('Mexico');

  // Step 3: Operational Setup
  const [currency, setCurrency] = useState('MXN');
  const [timeZone, setTimeZone] = useState('America/Mexico_City');
  const [taxRate, setTaxRate] = useState('16');

  const resolveAndPersistUserProfile = async (): Promise<string> => {
    if (!user) throw new Error(t('onboarding.errorSession'));

    let finalPhotoUrl = profile.photoRemoved
      ? ''
      : uploadedPhotoUrl || profile.photoPreviewUrl || user.photoURL || '';

    if (profile.photoFile) {
      finalPhotoUrl = await uploadUserAvatar(user.uid, profile.photoFile);
      setUploadedPhotoUrl(finalPhotoUrl);
      setProfile((prev) => ({
        ...prev,
        photoFile: null,
        photoPreviewUrl: finalPhotoUrl,
        photoRemoved: false,
      }));
    }

    if (auth.currentUser) {
      await updateProfile(auth.currentUser, {
        displayName: profile.fullName.trim() || auth.currentUser.displayName || '',
        photoURL: finalPhotoUrl || null,
      }).catch(() => {});
    }

    const userRef = doc(db, 'users', user.uid);
    const userSnap = await getDoc(userRef);
    const profilePayload = {
      email: profile.email.trim() || user.email || '',
      contactEmail: profile.email.trim() || user.email || '',
      displayName: profile.fullName.trim() || user.displayName || '',
      phone: profile.phone.trim(),
      address: profile.address.trim() || null,
      jobTitle: profile.jobTitle.trim() || null,
      photoURL: finalPhotoUrl || null,
      profileCompleted: true,
      updatedAt: new Date(),
    };

    if (userSnap.exists()) {
      await updateDoc(userRef, profilePayload);
    } else {
      await setDoc(userRef, {
        ...profilePayload,
        memberships: [],
        createdAt: new Date(),
      });
    }

    return finalPhotoUrl;
  };

  const handleStep1Continue = async () => {
    setError('');
    if (!profile.fullName.trim()) {
      setError(t('onboarding.errorFullNameRequired'));
      return;
    }
    if (!profile.email.trim()) {
      setError(t('onboarding.errorEmailRequired'));
      return;
    }

    setSavingProfile(true);
    try {
      await resolveAndPersistUserProfile();
      if (user?.uid) invalidateAuthProfileCache(user.uid);
      setStep(2);
    } catch (err: any) {
      console.error('Error saving user profile:', err);
      setError(err?.message || t('onboarding.errorSavingProfile'));
    } finally {
      setSavingProfile(false);
    }
  };

  const handleNext = () => {
    setError('');
    setStep(prev => prev + 1);
  };
  const handleBack = () => {
    setError('');
    setStep(prev => prev - 1);
  };

  const handleFinishSetup = async () => {
    if (!user) {
      setError(t('onboarding.errorSession'));
      return;
    }
    setError('');
    setLoading(true);

    try {
      const finalPhotoUrl = await resolveAndPersistUserProfile();
      const resolvedDisplayName = profile.fullName.trim() || user.displayName || 'Owner';
      const resolvedEmail = profile.email.trim() || user.email || '';
      const now = new Date();
      const cleanBusinessName = businessName.trim();
      const parsedTaxRate = parseFloat(taxRate) || 0;
      const slugBase = cleanBusinessName
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');

      // 1. Create the business document with current user as ownerId
      const businessRef = doc(collection(db, 'businesses'));
      await setDoc(businessRef, {
        name: cleanBusinessName,
        slug: `${slugBase || 'negocio'}-${businessRef.id.slice(0, 5).toLowerCase()}`,
        industry,
        country,
        currency,
        timeZone,
        taxRate: parsedTaxRate,
        settings: {
          taxRate: parsedTaxRate,
          currency,
        },
        isPublic: true,
        ...(profile.phone.trim() ? { phone: profile.phone.trim() } : {}),
        ...(profile.address.trim() ? { address: profile.address.trim() } : {}),
        createdAt: now,
        updatedAt: now,
        subscriptionStatus: 'active',
        plan: 'FREE',
        ownerId: user.uid,
      });

      // 2. Register user as OWNER in canonical businessMembers
      await setDoc(doc(db, 'businessMembers', `${businessRef.id}_${user.uid}`), {
        businessId: businessRef.id,
        userId: user.uid,
        email: resolvedEmail,
        displayName: resolvedDisplayName,
        phone: profile.phone.trim(),
        address: profile.address.trim() || null,
        jobTitle: profile.jobTitle.trim() || null,
        photoURL: finalPhotoUrl || null,
        role: 'OWNER',
        status: 'active',
        joinedAt: now,
        createdAt: now,
        updatedAt: now,
      });

      // 3. Update the global user document
      const userRef = doc(db, 'users', user.uid);
      const userSnap = await getDoc(userRef);

      const membershipData = {
        businessId: businessRef.id,
        businessName: cleanBusinessName,
        role: 'OWNER',
      };

      if (userSnap.exists()) {
        await updateDoc(userRef, {
          memberships: arrayUnion(membershipData),
          currentBusinessId: businessRef.id,
          displayName: resolvedDisplayName,
          email: resolvedEmail,
          contactEmail: resolvedEmail,
          phone: profile.phone.trim(),
          address: profile.address.trim() || null,
          jobTitle: profile.jobTitle.trim() || null,
          photoURL: finalPhotoUrl || null,
          profileCompleted: true,
          updatedAt: now,
        });
      } else {
        await setDoc(userRef, {
          email: resolvedEmail,
          contactEmail: resolvedEmail,
          displayName: resolvedDisplayName,
          phone: profile.phone.trim(),
          address: profile.address.trim() || null,
          jobTitle: profile.jobTitle.trim() || null,
          photoURL: finalPhotoUrl || null,
          profileCompleted: true,
          memberships: [membershipData],
          currentBusinessId: businessRef.id,
          createdAt: now,
          updatedAt: now,
        });
      }

      invalidateAuthProfileCache(user.uid);
      // Redirect to the administration dashboard
      window.location.href = '/admin';
    } catch (err: any) {
      console.error('Error in handleFinishSetup:', err);
      const rawMsg = String(err?.message || '');
      const isPermissionErr =
        err?.code === 'permission-denied' ||
        rawMsg.toLowerCase().includes('permission') ||
        rawMsg.toLowerCase().includes('insufficient');
      setError(
        isPermissionErr
          ? t('onboarding.errorPermissionBusiness')
          : rawMsg || t('onboarding.errorCreatingBusiness')
      );
      setLoading(false);
    }
  };

  const alreadyHasBusiness = Boolean(
    user &&
      !user.needsOnboarding &&
      (user.currentBusinessId ||
        user.businessId ||
        (Array.isArray(user.memberships) && user.memberships.length > 0))
  );

  if (authLoading || !user || alreadyHasBusiness) {
    return (
      <div className="min-h-screen w-full flex items-center justify-center bg-background">
        <div className="w-8 h-8 border-4 border-primary/20 border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  if (profileError) {
    return (
      <div className="min-h-screen w-full flex items-center justify-center bg-background p-6">
        <div className="max-w-md w-full bg-card border border-white/10 rounded-2xl p-6 text-center space-y-4">
          <h2 className="text-lg font-heading font-bold text-foreground">
            Error al cargar tu cuenta
          </h2>
          <p className="text-sm text-text-secondary">{profileError}</p>
          <button
            type="button"
            onClick={retryProfileLoad}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-primary text-background font-bold text-sm hover:brightness-110 transition-all cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            Reintentar
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-background text-foreground font-sans p-4 sm:p-6 md:p-8 relative overflow-y-auto selection:bg-primary/30 py-8 sm:py-12">
      {/* Background ambient glow */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,_var(--tw-gradient-stops))] from-secondary/5 via-background to-background pointer-events-none"></div>
      
      <motion.div 
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="w-full max-w-lg sm:max-w-2xl relative z-10 glass-panel p-6 sm:p-8 md:p-10 rounded-2xl sm:rounded-3xl border border-white/5 shadow-2xl my-auto"
      >
        <div className="text-center mb-6 sm:mb-8">
          <div className="w-14 h-14 sm:w-16 sm:h-16 bg-card rounded-2xl flex items-center justify-center mx-auto mb-4 sm:mb-6 shadow-lg border border-white/10">
             <Image src="/logo-icon.png" alt="MAAT Icon" width={38} height={38} className="object-contain" style={{ width: 'auto', height: 'auto' }} priority />
          </div>
          <h2 className="text-2xl sm:text-3xl font-heading font-semibold mb-2">{t('onboarding.welcomeTitle')}</h2>
          <p className="text-text-secondary font-light text-xs sm:text-sm">{t('onboarding.welcomeSubtitle')}</p>
        </div>

        {/* Progress Bar */}
        <div className="flex items-center justify-center space-x-2 sm:space-x-3 mb-6 sm:mb-8">
          {[1, 2, 3].map((item) => (
            <div 
              key={item} 
              className={`h-2 rounded-full transition-all duration-300 ${step >= item ? 'w-10 sm:w-14 bg-primary' : 'w-4 bg-white/10'}`}
            />
          ))}
        </div>

        {error && (
          <div className="p-3.5 mb-6 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-xs sm:text-sm text-center flex items-center justify-center gap-2">
            <svg className="w-4 h-4 shrink-0 text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
            <span>{error}</span>
          </div>
        )}

        <div className="min-h-[280px] relative">
          <AnimatePresence mode="wait">
            {step === 1 && (
              <motion.div 
                key="step1" 
                initial={{ opacity: 0, x: 20 }} 
                animate={{ opacity: 1, x: 0 }} 
                exit={{ opacity: 0, x: -20 }} 
                className="space-y-4 sm:space-y-5"
              >
                <div className="border-b border-white/5 pb-2">
                  <h3 className="text-base sm:text-lg font-medium text-primary">{t('onboarding.step1Title')}</h3>
                  <p className="text-xs text-text-secondary">{t('onboarding.step1Desc')}</p>
                </div>

                <UserProfileFields
                  values={profile}
                  onChange={updateProfileValues}
                  disabled={savingProfile}
                />

                <div className="pt-4">
                  <button 
                    type="button"
                    onClick={handleStep1Continue} 
                    disabled={!profile.fullName.trim() || !profile.email.trim() || savingProfile} 
                    className="w-full min-h-[44px] bg-primary text-background font-semibold py-3 px-4 rounded-xl hover:opacity-90 transition-all disabled:opacity-40 text-sm sm:text-base shadow-lg shadow-primary/20 flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {savingProfile ? (
                      <>
                        <svg className="animate-spin h-4 w-4 text-background" fill="none" viewBox="0 0 24 24">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                        </svg>
                        <span>{t('onboarding.savingProfile')}</span>
                      </>
                    ) : (
                      t('common.continue')
                    )}
                  </button>
                </div>
              </motion.div>
            )}

            {step === 2 && (
              <motion.div 
                key="step2" 
                initial={{ opacity: 0, x: 20 }} 
                animate={{ opacity: 1, x: 0 }} 
                exit={{ opacity: 0, x: -20 }} 
                className="space-y-4 sm:space-y-5"
              >
                <div className="border-b border-white/5 pb-2">
                  <h3 className="text-base sm:text-lg font-medium text-primary">{t('onboarding.step2Title')}</h3>
                  <p className="text-xs text-text-secondary">{t('onboarding.step2Desc')}</p>
                </div>

                <div>
                  <label className="block text-xs sm:text-sm font-medium text-text-secondary mb-1.5">
                    {t('onboarding.businessNameLabel')}
                  </label>
                  <input 
                    type="text" 
                    value={businessName} 
                    onChange={(e) => setBusinessName(e.target.value)} 
                    placeholder={t('onboarding.businessNamePlaceholder')} 
                    className="w-full bg-input/50 border border-white/10 rounded-xl px-4 py-3 text-sm text-foreground placeholder:text-text-secondary/50 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all" 
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs sm:text-sm font-medium text-text-secondary mb-1.5">
                      {t('onboarding.industryLabel')}
                    </label>
                    <CustomSelect 
                      value={industry} 
                      onChange={setIndustry} 
                      options={INDUSTRY_OPTIONS}
                      searchable
                      searchPlaceholder={t('onboarding.industrySearch')}
                    />
                  </div>
                  <div>
                    <label className="block text-xs sm:text-sm font-medium text-text-secondary mb-1.5">
                      {t('onboarding.countryLabel')}
                    </label>
                    <CustomSelect 
                      value={country} 
                      onChange={setCountry} 
                      options={COUNTRY_OPTIONS}
                      searchable
                      searchPlaceholder={t('onboarding.countrySearch')}
                    />
                  </div>
                </div>

                <div className="pt-4 flex flex-col-reverse sm:flex-row gap-3">
                  <button 
                    onClick={handleBack} 
                    className="w-full sm:w-1/3 glass-panel text-foreground font-semibold py-3 px-4 rounded-xl hover:bg-white/5 transition-all text-sm sm:text-base"
                  >
                    {t('common.back')}
                  </button>
                  <button 
                    onClick={handleNext} 
                    disabled={!businessName.trim()} 
                    className="w-full sm:w-2/3 bg-primary text-background font-semibold py-3 px-4 rounded-xl hover:opacity-90 transition-all disabled:opacity-40 text-sm sm:text-base shadow-lg shadow-primary/20"
                  >
                    {t('common.continue')}
                  </button>
                </div>
              </motion.div>
            )}

            {step === 3 && (
              <motion.div 
                key="step3" 
                initial={{ opacity: 0, x: 20 }} 
                animate={{ opacity: 1, x: 0 }} 
                exit={{ opacity: 0, x: -20 }} 
                className="space-y-4 sm:space-y-5"
              >
                <div className="border-b border-white/5 pb-2">
                  <h3 className="text-base sm:text-lg font-medium text-primary">{t('onboarding.step3Title')}</h3>
                  <p className="text-xs text-text-secondary">{t('onboarding.step3Desc')}</p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs sm:text-sm font-medium text-text-secondary mb-1.5">
                      {t('onboarding.currencyLabel')}
                    </label>
                    <CustomSelect 
                      value={currency} 
                      onChange={setCurrency} 
                      options={CURRENCY_OPTIONS}
                      searchable
                      searchPlaceholder={t('onboarding.currencySearch')}
                    />
                  </div>
                  <div>
                    <label className="block text-xs sm:text-sm font-medium text-text-secondary mb-1.5">
                      {t('onboarding.timeZoneLabel')}
                    </label>
                    <CustomSelect 
                      value={timeZone} 
                      onChange={setTimeZone} 
                      options={TIMEZONE_OPTIONS}
                      searchable
                      searchPlaceholder={t('onboarding.timeZoneSearch')}
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs sm:text-sm font-medium text-text-secondary mb-1.5">
                    {t('onboarding.taxRateLabel')}
                  </label>
                  <input 
                    type="number" 
                    value={taxRate} 
                    onChange={(e) => setTaxRate(e.target.value)} 
                    placeholder="16" 
                    className="w-full bg-input/50 border border-white/10 rounded-xl px-4 py-3 text-sm text-foreground focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all" 
                  />
                  <p className="text-[11px] text-text-secondary/70 mt-1">
                    {t('onboarding.taxRateHint')}
                  </p>
                </div>

                <div className="pt-4 flex flex-col-reverse sm:flex-row gap-3">
                  <button 
                    onClick={handleBack} 
                    disabled={loading} 
                    className="w-full sm:w-1/3 glass-panel text-foreground font-semibold py-3 px-4 rounded-xl hover:bg-white/5 transition-all disabled:opacity-50 text-sm sm:text-base"
                  >
                    {t('common.back')}
                  </button>
                  <button 
                    onClick={handleFinishSetup} 
                    disabled={loading} 
                    className="w-full sm:w-2/3 bg-gradient-to-r from-primary to-accent text-background font-semibold py-3 px-4 rounded-xl hover:shadow-[0_0_20px_rgba(0,255,194,0.4)] transition-all disabled:opacity-50 text-sm sm:text-base flex items-center justify-center gap-2"
                  >
                    {loading ? (
                      <>
                        <svg className="animate-spin -ml-1 mr-2 h-4 w-4 text-background" fill="none" viewBox="0 0 24 24">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                        </svg>
                        <span>{t('onboarding.creatingWorkspace')}</span>
                      </>
                    ) : (
                      t('onboarding.finishButton')
                    )}
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </motion.div>
    </div>
  );
}
