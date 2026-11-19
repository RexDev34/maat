"use client";

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import Image from 'next/image';
import { useAuth } from '@/components/auth/AuthProvider';
import { db } from '@/lib/firebase';
import { doc, setDoc, collection, arrayUnion, updateDoc, getDoc } from 'firebase/firestore';
import { CustomSelect } from '@/components/ui/CustomSelect';

export default function OnboardingPage() {
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const router = useRouter();
  const { user } = useAuth();

  // Step 1: Personal Info
  const [phone, setPhone] = useState('');
  const [fullName, setFullName] = useState(user?.displayName || '');

  // Step 2: Business Details
  const [businessName, setBusinessName] = useState('');
  const [industry, setIndustry] = useState('Retail');
  const [country, setCountry] = useState('Mexico');

  // Step 3: Operational Setup
  const [currency, setCurrency] = useState('MXN');
  const [timeZone, setTimeZone] = useState('America/Mexico_City');
  const [taxRate, setTaxRate] = useState('16');

  const handleNext = () => setStep(prev => prev + 1);
  const handleBack = () => setStep(prev => prev - 1);

  const handleFinishSetup = async () => {
    if (!user) return;
    setError('');
    setLoading(true);
    
    try {
      // 1. Create the business document
      const businessRef = doc(collection(db, 'businesses'));
      await setDoc(businessRef, {
        name: businessName,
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

      // 2. Add the user as an employee/owner in the business's subcollection
      const employeeRef = doc(db, `businesses/${businessRef.id}/employees`, user.uid);
      await setDoc(employeeRef, {
        email: user.email,
        displayName: fullName,
        phone: phone,
        role: 'OWNER',
        joinedAt: new Date(),
        isActive: true
      });

      // 3. Update the global user document
      const userRef = doc(db, 'users', user.uid);
      const userSnap = await getDoc(userRef);
      
      const membershipData = {
        businessId: businessRef.id,
        businessName: businessName,
        role: 'OWNER'
      };

      if (userSnap.exists()) {
        // If user document already exists, append the new business to their memberships
        await updateDoc(userRef, {
          memberships: arrayUnion(membershipData),
          currentBusinessId: businessRef.id, // Set the newly created one as active
          displayName: fullName,
          phone: phone,
        });
      } else {
        // If this is their first time logging into the app
        await setDoc(userRef, {
          email: user.email,
          displayName: fullName,
          phone: phone,
          memberships: [membershipData],
          currentBusinessId: businessRef.id,
          createdAt: new Date(),
        });
      }
      
      // Force reload to update the auth context with the new Firestore data
      window.location.href = '/admin';
    } catch (err: any) {
      setError(err.message || 'Error setting up your business.');
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background text-foreground font-sans p-4 relative overflow-hidden selection:bg-primary/30">
      
      {/* Background elements */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,_var(--tw-gradient-stops))] from-secondary/5 via-background to-background"></div>
      
      <motion.div 
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6 }}
        className="w-full max-w-2xl relative z-10 glass-panel p-8 sm:p-10 rounded-3xl border border-white/5 shadow-2xl"
      >
        <div className="text-center mb-8">
          <div className="w-16 h-16 bg-card rounded-2xl flex items-center justify-center mx-auto mb-6 shadow-lg border border-white/10">
             <Image src="/logo-icon.png" alt="MAAT Icon" width={40} height={40} className="object-contain" />
          </div>
          <h2 className="text-2xl font-heading font-semibold mb-2">Welcome to MAAT</h2>
          <p className="text-text-secondary font-light text-sm">Let's set up your business profile to get started.</p>
        </div>

        {/* Progress Bar */}
        <div className="flex items-center justify-center space-x-2 mb-8">
          {[1, 2, 3].map((item) => (
            <div key={item} className={`h-2 rounded-full transition-all duration-300 ${step >= item ? 'w-12 bg-primary' : 'w-4 bg-white/10'}`}></div>
          ))}
        </div>

        {error && (
          <div className="p-3 mb-6 rounded-xl bg-red-500/10 border border-red-500/20 text-red-500 text-sm text-center">
            {error}
          </div>
        )}

        <div className="min-h-[300px] relative">
          <AnimatePresence mode="wait">
            {step === 1 && (
              <motion.div key="step1" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="space-y-5">
                <h3 className="text-lg font-medium mb-4 text-primary">1. Personal Information</h3>
                <div>
                  <label className="block text-sm font-medium text-text-secondary mb-1.5">Full Name</label>
                  <input type="text" value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="John Doe" className="w-full bg-input/50 border border-white/5 rounded-xl px-4 py-3 text-foreground focus:border-secondary focus:ring-1 focus:ring-secondary transition-all" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-text-secondary mb-1.5">Phone Number (Optional)</label>
                  <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+1 234 567 890" className="w-full bg-input/50 border border-white/5 rounded-xl px-4 py-3 text-foreground focus:border-secondary focus:ring-1 focus:ring-secondary transition-all" />
                </div>
                <div className="pt-4">
                  <button onClick={handleNext} disabled={!fullName.trim()} className="w-full bg-primary text-background font-semibold py-3 px-4 rounded-xl hover:opacity-90 transition-all disabled:opacity-50">Continue</button>
                </div>
              </motion.div>
            )}

            {step === 2 && (
              <motion.div key="step2" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="space-y-5">
                <h3 className="text-lg font-medium mb-4 text-primary">2. Business Details</h3>
                <div>
                  <label className="block text-sm font-medium text-text-secondary mb-1.5">Business Name *</label>
                  <input type="text" value={businessName} onChange={(e) => setBusinessName(e.target.value)} placeholder="Acme Corp" className="w-full bg-input/50 border border-white/5 rounded-xl px-4 py-3 text-foreground focus:border-secondary focus:ring-1 focus:ring-secondary transition-all" />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-text-secondary mb-1.5">Industry</label>
                    <CustomSelect 
                      value={industry} 
                      onChange={setIndustry} 
                      options={[
                        { value: 'Retail', label: 'Retail' },
                        { value: 'Restaurant', label: 'Restaurant' },
                        { value: 'Services', label: 'Services' },
                        { value: 'Healthcare', label: 'Healthcare' },
                        { value: 'Other', label: 'Other' },
                      ]} 
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-text-secondary mb-1.5">Country</label>
                    <CustomSelect 
                      value={country} 
                      onChange={setCountry} 
                      options={[
                        { value: 'United States', label: 'United States' },
                        { value: 'Mexico', label: 'Mexico' },
                        { value: 'Spain', label: 'Spain' },
                        { value: 'Colombia', label: 'Colombia' },
                        { value: 'Argentina', label: 'Argentina' },
                      ]} 
                    />
                  </div>
                </div>
                <div className="pt-4 flex gap-3">
                  <button onClick={handleBack} className="w-1/3 glass-panel text-foreground font-semibold py-3 px-4 rounded-xl hover:bg-white/5 transition-all">Back</button>
                  <button onClick={handleNext} disabled={!businessName.trim()} className="w-2/3 bg-primary text-background font-semibold py-3 px-4 rounded-xl hover:opacity-90 transition-all disabled:opacity-50">Continue</button>
                </div>
              </motion.div>
            )}

            {step === 3 && (
              <motion.div key="step3" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="space-y-5">
                <h3 className="text-lg font-medium mb-4 text-primary">3. Operational Setup</h3>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-text-secondary mb-1.5">Currency</label>
                    <CustomSelect 
                      value={currency} 
                      onChange={setCurrency} 
                      options={[
                        { value: 'USD', label: 'USD ($)' },
                        { value: 'MXN', label: 'MXN ($)' },
                        { value: 'EUR', label: 'EUR (€)' },
                      ]} 
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-text-secondary mb-1.5">Time Zone</label>
                    <CustomSelect 
                      value={timeZone} 
                      onChange={setTimeZone} 
                      options={[
                        { value: 'America/Mexico_City', label: 'Mexico City' },
                        { value: 'America/New_York', label: 'New York' },
                        { value: 'America/Los_Angeles', label: 'Los Angeles' },
                        { value: 'Europe/Madrid', label: 'Madrid' },
                      ]} 
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-text-secondary mb-1.5">Default Tax Rate (%)</label>
                  <input type="number" value={taxRate} onChange={(e) => setTaxRate(e.target.value)} placeholder="16" className="w-full bg-input/50 border border-white/5 rounded-xl px-4 py-3 text-foreground focus:border-secondary focus:ring-1 focus:ring-secondary transition-all" />
                </div>
                <div className="pt-4 flex gap-3">
                  <button onClick={handleBack} disabled={loading} className="w-1/3 glass-panel text-foreground font-semibold py-3 px-4 rounded-xl hover:bg-white/5 transition-all">Back</button>
                  <button onClick={handleFinishSetup} disabled={loading} className="w-2/3 bg-gradient-to-r from-primary to-accent text-background font-semibold py-3 px-4 rounded-xl hover:shadow-[0_0_20px_rgba(32,201,151,0.4)] transition-all disabled:opacity-50">
                    {loading ? 'Creating workspace...' : 'Finish Setup'}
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
