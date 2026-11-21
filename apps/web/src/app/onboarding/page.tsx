"use client";

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import Image from 'next/image';
import { useAuth } from '@/components/auth/AuthProvider';
import { db } from '@/lib/firebase';
import { doc, setDoc, collection, arrayUnion, updateDoc, getDoc } from 'firebase/firestore';
import { CustomSelect } from '@/components/ui/CustomSelect';
import { PhoneInput } from '@/components/ui/PhoneInput';
import { useTranslation } from '@/context/LanguageContext';
import { LanguageToggle } from '@/components/layout/LanguageToggle';
import { 
  INDUSTRY_OPTIONS, 
  COUNTRY_OPTIONS, 
  CURRENCY_OPTIONS, 
  TIMEZONE_OPTIONS 
} from '@/lib/constants/onboarding';

export default function OnboardingPage() {
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const router = useRouter();
  const { user } = useAuth();
  const { t } = useTranslation();

  // Step 1: Personal Info
  const [phone, setPhone] = useState('');
  const [fullName, setFullName] = useState(user?.displayName || '');

  // Step 2: Business Details
  const [businessName, setBusinessName] = useState('');
  const [industry, setIndustry] = useState('restaurant');
  const [country, setCountry] = useState('Mexico');

  // Step 3: Operational Setup
  const [currency, setCurrency] = useState('MXN');
  const [timeZone, setTimeZone] = useState('America/Mexico_City');
  const [taxRate, setTaxRate] = useState('16');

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
      // 1. Create the business document with current user as ownerId
      const businessRef = doc(collection(db, 'businesses'));
      await setDoc(businessRef, {
        name: businessName.trim(),
        industry,
        country,
        currency,
        timeZone,
        taxRate: parseFloat(taxRate) || 0,
        createdAt: new Date(),
        subscriptionStatus: 'active',
        plan: 'TRIAL',
        trialStartDate: new Date(),
        ownerId: user.uid,
      });

      // 2. Add the user as OWNER in the employees subcollection
      const employeeRef = doc(db, `businesses/${businessRef.id}/employees`, user.uid);
      await setDoc(employeeRef, {
        email: user.email || '',
        displayName: fullName.trim() || user.displayName || 'Owner',
        phone: phone.trim(),
        role: 'OWNER',
        joinedAt: new Date(),
        isActive: true
      });

      // Also set in members for backward compatibility with existing legacy checks
      const memberRef = doc(db, `businesses/${businessRef.id}/members`, user.uid);
      await setDoc(memberRef, {
        email: user.email || '',
        displayName: fullName.trim() || user.displayName || 'Owner',
        role: 'OWNER',
        joinedAt: new Date(),
      });

      // 3. Update the global user document
      const userRef = doc(db, 'users', user.uid);
      const userSnap = await getDoc(userRef);
      
      const membershipData = {
        businessId: businessRef.id,
        businessName: businessName.trim(),
        role: 'OWNER'
      };

      if (userSnap.exists()) {
        await updateDoc(userRef, {
          memberships: arrayUnion(membershipData),
          currentBusinessId: businessRef.id,
          displayName: fullName.trim() || user.displayName || '',
          phone: phone.trim(),
        });
      } else {
        await setDoc(userRef, {
          email: user.email || '',
          displayName: fullName.trim() || user.displayName || '',
          phone: phone.trim(),
          memberships: [membershipData],
          currentBusinessId: businessRef.id,
          createdAt: new Date(),
        });
      }
      
      // Redirect to the administration dashboard
      window.location.href = '/admin';
    } catch (err: any) {
      console.error('Error in handleFinishSetup:', err);
      let errorMsg = err.message || 'Error configuring your business.';
      if (errorMsg.includes('permission') || errorMsg.includes('insufficient')) {
        errorMsg = 'Permission error saving business info. Please retry.';
      }
      setError(errorMsg);
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-background text-foreground font-sans p-4 sm:p-6 md:p-8 relative overflow-y-auto selection:bg-primary/30 py-8 sm:py-12">
      {/* Top right language toggle */}
      <div className="absolute top-6 right-6 z-50">
        <LanguageToggle variant="pill" />
      </div>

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
             <Image src="/logo-icon.png" alt="MAAT Icon" width={38} height={38} className="object-contain" priority />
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

                <div>
                  <label className="block text-xs sm:text-sm font-medium text-text-secondary mb-1.5">
                    {t('onboarding.fullNameLabel')}
                  </label>
                  <input 
                    type="text" 
                    value={fullName} 
                    onChange={(e) => setFullName(e.target.value)} 
                    placeholder={t('onboarding.fullNamePlaceholder')} 
                    className="w-full bg-input/50 border border-white/5 rounded-xl px-4 py-3 text-sm text-foreground placeholder:text-text-secondary/50 focus:border-secondary focus:ring-1 focus:ring-secondary transition-all outline-none" 
                  />
                </div>

                <div>
                  <label className="block text-xs sm:text-sm font-medium text-text-secondary mb-1.5">
                    {t('onboarding.phoneLabel')}
                  </label>
                  <PhoneInput
                    value={phone}
                    onChange={setPhone}
                    placeholder="55 1234 5678"
                  />
                  <p className="text-[11px] sm:text-xs text-text-secondary/70 mt-1.5">
                    {t('onboarding.phoneHint')}
                  </p>
                </div>

                <div className="pt-4">
                  <button 
                    onClick={handleNext} 
                    disabled={!fullName.trim()} 
                    className="w-full bg-primary text-background font-semibold py-3 px-4 rounded-xl hover:opacity-90 transition-all disabled:opacity-40 text-sm sm:text-base shadow-lg shadow-primary/20"
                  >
                    {t('common.continue')}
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
                    className="w-full bg-input/50 border border-white/5 rounded-xl px-4 py-3 text-sm text-foreground placeholder:text-text-secondary/50 focus:border-secondary focus:ring-1 focus:ring-secondary transition-all outline-none" 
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
                    className="w-full bg-input/50 border border-white/5 rounded-xl px-4 py-3 text-sm text-foreground focus:border-secondary focus:ring-1 focus:ring-secondary transition-all outline-none" 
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
