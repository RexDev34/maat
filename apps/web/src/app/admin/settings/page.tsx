"use client";

import { useState, useEffect, useRef } from 'react';
import { useAuth } from '@/components/auth/AuthProvider';
import { getBusinessSettings, updateBusinessSettings, uploadBusinessLogo, BusinessSettings } from '@/lib/business';
import { hasPermission, Role } from '@/lib/rbac';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import { CustomSelect } from '@/components/ui/CustomSelect';
import { useLanguage } from '@/context/LanguageContext';
import { useAlertModal } from '@/context/AlertModalContext';

export default function SettingsPage() {
  const { user } = useAuth();
  const router = useRouter();
  const { language, setLanguage, t, isSpanish } = useLanguage();
  const { showAlert } = useAlertModal();
  
  const [settings, setSettings] = useState<BusinessSettings>({
    name: '',
    taxRate: 0,
    currency: 'USD',
    receiptFooterMessage: '',
    logoUrl: ''
  });
  
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [languageFeedback, setLanguageFeedback] = useState<string | null>(null);
  
  const fileInputRef = useRef<HTMLInputElement>(null);

  const hasSettingsPermission = user?.role ? hasPermission(user.role as Role, 'MANAGE_SETTINGS') : false;

  useEffect(() => {
    if (!user) return;
    
    // Check permission
    if (!hasSettingsPermission) {
      router.push('/admin');
      return;
    }

    const fetchSettings = async () => {
      if (user.currentBusinessId) {
        const data = await getBusinessSettings(user.currentBusinessId);
        if (data) {
          setSettings(data);
          if (data.logoUrl) setLogoPreview(data.logoUrl);
        }
      }
      setLoading(false);
    };
    
    fetchSettings();
  }, [user, hasSettingsPermission, router]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setLogoFile(file);
      setLogoPreview(URL.createObjectURL(file));
    }
  };

  const handleSave = async () => {
    if (!user?.currentBusinessId) return;
    setSaving(true);
    
    try {
      let finalLogoUrl = settings.logoUrl;
      
      if (logoFile) {
        finalLogoUrl = await uploadBusinessLogo(user.currentBusinessId, logoFile);
      }
      
      const updates = {
        ...settings,
        logoUrl: finalLogoUrl
      };
      
      await updateBusinessSettings(user.currentBusinessId, updates);
      
      setSettings(updates);
      setLogoFile(null);
      
      await showAlert({
        type: 'success',
        message: t('settings.savedSuccessAlert')
      });
    } catch (err) {
      console.error("Error saving settings:", err);
      await showAlert({
        type: 'error',
        message: t('settings.savedErrorAlert')
      });
    }
    
    setSaving(false);
  };

  const handleLanguageChange = (lang: 'es' | 'en') => {
    setLanguage(lang);
    setLanguageFeedback(lang === 'es' ? 'Idioma cambiado a Español' : 'Language switched to English');
    setTimeout(() => setLanguageFeedback(null), 3000);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="animate-spin w-8 h-8 border-2 border-primary border-t-transparent rounded-full"></div>
      </div>
    );
  }

  if (!user || !hasSettingsPermission) {
    return null;
  }

  return (
    <div className="max-w-4xl mx-auto space-y-8 pb-12 animate-in fade-in duration-500">
      <div>
        <h1 className="text-3xl font-heading font-bold text-foreground">{t('settings.title')}</h1>
        <p className="text-text-secondary mt-1">{t('settings.subtitle')}</p>
      </div>
      
      <div className="bg-card glass-panel border border-white/5 rounded-3xl p-6 sm:p-8 space-y-8">
        
        {/* Language Selection Card */}
        <section className="bg-white/[0.02] border border-white/5 rounded-2xl p-6 relative overflow-hidden">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
            <div>
              <h2 className="text-xl font-heading font-semibold text-foreground flex items-center gap-2">
                <svg className="w-5 h-5 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5h12M9 3v2m1.048 9.5A18.022 18.022 0 016.412 9m6.088 9h7M11 21l5-10 5 10M12.751 5C11.783 10.77 8.07 15.61 3 18.129" />
                </svg>
                {t('settings.languageSectionTitle')}
              </h2>
              <p className="text-sm text-text-secondary mt-1">
                {t('settings.languageSectionDesc')}
              </p>
            </div>
            {languageFeedback && (
              <span className="text-xs px-3 py-1 bg-primary/20 text-primary border border-primary/30 rounded-full font-semibold animate-pulse self-start sm:self-auto">
                {languageFeedback}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
            <button
              type="button"
              onClick={() => handleLanguageChange('es')}
              className={`p-4 rounded-xl border text-left transition-all flex items-center justify-between group ${
                isSpanish
                  ? 'border-primary bg-primary/10 shadow-[0_0_20px_rgba(32,201,151,0.15)] ring-1 ring-primary'
                  : 'border-white/10 bg-input/40 hover:border-white/25 hover:bg-white/5'
              }`}
            >
              <div className="flex items-center gap-3">
                <span className="text-2xl">🇪🇸</span>
                <div>
                  <p className="font-semibold text-foreground">{t('settings.spanishOption')}</p>
                  <p className="text-xs text-text-secondary">Español de América Latina y España</p>
                </div>
              </div>
              {isSpanish && (
                <div className="w-5 h-5 rounded-full bg-primary flex items-center justify-center text-black">
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                  </svg>
                </div>
              )}
            </button>

            <button
              type="button"
              onClick={() => handleLanguageChange('en')}
              className={`p-4 rounded-xl border text-left transition-all flex items-center justify-between group ${
                !isSpanish
                  ? 'border-primary bg-primary/10 shadow-[0_0_20px_rgba(32,201,151,0.15)] ring-1 ring-primary'
                  : 'border-white/10 bg-input/40 hover:border-white/25 hover:bg-white/5'
              }`}
            >
              <div className="flex items-center gap-3">
                <span className="text-2xl">🇺🇸</span>
                <div>
                  <p className="font-semibold text-foreground">{t('settings.englishOption')}</p>
                  <p className="text-xs text-text-secondary">International & US English</p>
                </div>
              </div>
              {!isSpanish && (
                <div className="w-5 h-5 rounded-full bg-primary flex items-center justify-center text-black">
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                  </svg>
                </div>
              )}
            </button>
          </div>
        </section>

        <hr className="border-white/5" />
        
        {/* Basic Information */}
        <section>
          <h2 className="text-xl font-medium mb-4">{t('settings.basicInfo')}</h2>
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-text-secondary mb-2">{t('settings.businessName')}</label>
              <input 
                type="text" 
                value={settings.name}
                onChange={(e) => setSettings({...settings, name: e.target.value})}
                className="w-full bg-input/50 border border-white/10 rounded-xl px-4 py-3 text-foreground focus:border-primary focus:ring-1 focus:ring-primary transition-all"
                placeholder="My Store"
              />
            </div>
            
            <div>
              <label className="block text-sm font-medium text-text-secondary mb-2">{t('settings.storeLogo')}</label>
              <div className="flex flex-col sm:flex-row sm:items-center gap-6">
                <div 
                  className="w-24 h-24 shrink-0 rounded-2xl bg-input/50 border-2 border-dashed border-white/10 flex flex-col items-center justify-center overflow-hidden cursor-pointer hover:border-primary transition-colors"
                  onClick={() => fileInputRef.current?.click()}
                >
                  {logoPreview ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={logoPreview} alt="Logo" className="w-full h-full object-contain" />
                  ) : (
                    <svg className="w-8 h-8 text-text-secondary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                    </svg>
                  )}
                </div>
                <div>
                  <button 
                    onClick={() => fileInputRef.current?.click()}
                    className="bg-white/10 text-foreground font-medium py-2 px-4 rounded-xl hover:bg-white/20 transition-all text-sm mb-2"
                  >
                    {t('settings.uploadImage')}
                  </button>
                  <p className="text-xs text-text-secondary">{t('settings.logoSizeHint')}</p>
                  <input 
                    type="file" 
                    ref={fileInputRef}
                    onChange={handleFileChange}
                    className="hidden"
                    accept="image/*"
                  />
                </div>
              </div>
            </div>
          </div>
        </section>

        <hr className="border-white/5" />
        
        {/* Financial Settings */}
        <section>
          <h2 className="text-xl font-medium mb-4">{t('settings.financialPreferences')}</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label className="block text-sm font-medium text-text-secondary mb-2">{t('settings.defaultTaxRate')}</label>
              <input 
                type="number" 
                value={settings.taxRate}
                onChange={(e) => setSettings({...settings, taxRate: parseFloat(e.target.value) || 0})}
                min="0"
                step="0.1"
                className="w-full bg-input/50 border border-white/10 rounded-xl px-4 py-3 text-foreground focus:border-primary focus:ring-1 focus:ring-primary transition-all"
                placeholder="16.0"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-text-secondary mb-2">{t('settings.currency')}</label>
              <CustomSelect 
                value={settings.currency}
                onChange={(val) => setSettings({...settings, currency: val})}
                options={[
                  { value: 'USD', label: 'USD ($)' },
                  { value: 'MXN', label: 'MXN ($)' },
                  { value: 'EUR', label: 'EUR (€)' },
                  { value: 'GBP', label: 'GBP (£)' },
                ]}
              />
            </div>
          </div>
        </section>

        <hr className="border-white/5" />
        
        {/* Receipt Settings */}
        <section>
          <h2 className="text-xl font-medium mb-4">{t('settings.receiptAppearance')}</h2>
          <div>
            <label className="block text-sm font-medium text-text-secondary mb-2">{t('settings.footerMessage')}</label>
            <textarea 
              value={settings.receiptFooterMessage}
              onChange={(e) => setSettings({...settings, receiptFooterMessage: e.target.value})}
              rows={3}
              className="w-full bg-input/50 border border-white/10 rounded-xl px-4 py-3 text-foreground focus:border-primary focus:ring-1 focus:ring-primary transition-all resize-none"
              placeholder={t('settings.footerPlaceholder')}
            ></textarea>
            <p className="text-xs text-text-secondary mt-2">{t('settings.footerHint')}</p>
          </div>
        </section>

        <hr className="border-white/5" />

        {/* AI Assistant & Support Settings */}
        <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-medium">{t('settings.aiSectionTitle')}</h2>
            <p className="text-sm text-text-secondary mt-1">
              {t('settings.aiSectionDesc')}
            </p>
          </div>
          <button
            type="button"
            onClick={() => router.push('/admin/chat')}
            className="min-h-[44px] shrink-0 bg-white/10 hover:bg-white/15 border border-white/15 text-foreground font-semibold py-2.5 px-5 rounded-xl transition-colors text-sm"
          >
            {t('settings.openAiSettings')}
          </button>
        </section>
        
        <div className="flex justify-end pt-4">
          <button 
            onClick={handleSave}
            disabled={saving}
            className="bg-primary text-background font-bold py-3 px-8 rounded-xl hover:shadow-[0_0_20px_rgba(32,201,151,0.4)] transition-all disabled:opacity-50 flex items-center gap-2"
          >
            {saving ? (
              <>
                <div className="animate-spin w-4 h-4 border-2 border-background border-t-transparent rounded-full"></div>
                {t('settings.savingButton')}
              </>
            ) : (
              t('settings.saveButton')
            )}
          </button>
        </div>
        
      </div>
    </div>
  );
}
