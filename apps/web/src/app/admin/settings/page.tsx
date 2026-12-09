"use client";

import { useState, useEffect, useRef } from 'react';
import { useAuth } from '@/components/auth/AuthProvider';
import {
  getBusinessSettings,
  updateBusinessSettings,
  uploadBusinessLogo,
  uploadBusinessBanner,
  BusinessSettings,
  BusinessPromotion,
  getBusinessPromotions,
  createBusinessPromotion,
  toggleBusinessPromotion,
  deleteBusinessPromotion,
} from '@/lib/business';
import { NICHE_SCHEMAS } from '@/lib/inventory';
import { hasPermission, isSuperAdminUser, Role } from '@/lib/rbac';
import BranchQrCard from '@/components/settings/BranchQrCard';
import { CLIENT_QR_ENABLED } from '@/lib/flags';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import { CustomSelect } from '@/components/ui/CustomSelect';
import { useLanguage } from '@/context/LanguageContext';
import { useAlertModal } from '@/context/AlertModalContext';
import LocationPickerModal, { reverseGeocodeCoords } from '@/components/settings/LocationPickerModal';
import {
  COUNTRY_CODES,
  formatPhoneWithCountryCode,
  getCountryByIso2,
  parsePhoneWithCountryCode,
} from '@/lib/country-codes';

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
    logoUrl: '',
    bannerUrl: ''
  });
  const [taxRateInput, setTaxRateInput] = useState<string>('');
  const [phoneCountryIso, setPhoneCountryIso] = useState<string>('MX');
  const [phoneLocalNumber, setPhoneLocalNumber] = useState<string>('');
  
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [bannerFile, setBannerFile] = useState<File | null>(null);
  const [bannerPreview, setBannerPreview] = useState<string | null>(null);
  const [languageFeedback, setLanguageFeedback] = useState<string | null>(null);
  const [promotions, setPromotions] = useState<BusinessPromotion[]>([]);
  const [newPromo, setNewPromo] = useState({
    title: '',
    description: '',
    discountTag: '15% OFF',
    couponCode: '',
    originalPricePesos: '',
    discountedPricePesos: '',
  });
  const [creatingPromo, setCreatingPromo] = useState(false);
  const [isMapPickerOpen, setIsMapPickerOpen] = useState(false);
  const [detectingLocation, setDetectingLocation] = useState(false);
  const [locationNotice, setLocationNotice] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const bannerInputRef = useRef<HTMLInputElement>(null);
  const bannerObjectUrlRef = useRef<string | null>(null);

  const hasSettingsPermission = user
    ? hasPermission(user.role as Role, 'MANAGE_SETTINGS', Boolean(user.isSuperAdmin))
    : false;
  const canManageAISettings = isSuperAdminUser(user);

  const loadPromotions = async (bid: string) => {
    try {
      const list = await getBusinessPromotions(bid);
      setPromotions(list);
    } catch {
      // ignore if empty
    }
  };

  useEffect(() => {
    if (!user) return;
    
    // Check permission
    if (!hasSettingsPermission) {
      router.push('/admin');
      return;
    }

    const fetchSettings = async () => {
      if (user.currentBusinessId) {
        const [data] = await Promise.all([
          getBusinessSettings(user.currentBusinessId),
          loadPromotions(user.currentBusinessId),
        ]);
        if (data) {
          setSettings(data);
          setTaxRateInput(
            data.taxRate !== undefined && data.taxRate !== null ? String(data.taxRate) : ''
          );
          const parsedPhone = parsePhoneWithCountryCode(data.phone, 'MX');
          setPhoneCountryIso(parsedPhone.countryIso2);
          setPhoneLocalNumber(parsedPhone.nationalNumber);
          if (data.logoUrl) setLogoPreview(data.logoUrl);
          if (data.bannerUrl) setBannerPreview(data.bannerUrl);
        }
      }
      setLoading(false);
    };
    
    fetchSettings();
  }, [user, hasSettingsPermission, router]);

  useEffect(() => {
    return () => {
      if (bannerObjectUrlRef.current) {
        URL.revokeObjectURL(bannerObjectUrlRef.current);
        bannerObjectUrlRef.current = null;
      }
    };
  }, []);

  const handleAddPromotion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.currentBusinessId || !newPromo.title.trim()) return;
    setCreatingPromo(true);
    try {
      const orig = parseFloat(newPromo.originalPricePesos);
      const disc = parseFloat(newPromo.discountedPricePesos);
      await createBusinessPromotion(user.currentBusinessId, {
        businessName: settings.name || 'Comercio MAAT',
        title: newPromo.title.trim(),
        description: newPromo.description.trim(),
        discountTag: newPromo.discountTag.trim() || 'OFERTA',
        couponCode: newPromo.couponCode.trim() || undefined,
        originalPrice: !isNaN(orig) && orig > 0 ? Math.round(orig * 100) : null,
        discountedPrice: !isNaN(disc) && disc > 0 ? Math.round(disc * 100) : null,
        active: true,
        validUntil: Date.now() + 30 * 86400000,
      });
      setNewPromo({
        title: '',
        description: '',
        discountTag: '15% OFF',
        couponCode: '',
        originalPricePesos: '',
        discountedPricePesos: '',
      });
      await loadPromotions(user.currentBusinessId);
    } catch (err: any) {
      await showAlert({ type: 'error', message: err?.message || 'Error al crear promoción.' });
    } finally {
      setCreatingPromo(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setLogoFile(file);
      setLogoPreview(URL.createObjectURL(file));
    }
  };

  const handleBannerFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      if (bannerObjectUrlRef.current) {
        URL.revokeObjectURL(bannerObjectUrlRef.current);
      }
      const previewUrl = URL.createObjectURL(file);
      bannerObjectUrlRef.current = previewUrl;
      setBannerFile(file);
      setBannerPreview(previewUrl);
    }
  };

  const handleRemoveBanner = () => {
    if (bannerObjectUrlRef.current) {
      URL.revokeObjectURL(bannerObjectUrlRef.current);
      bannerObjectUrlRef.current = null;
    }
    setBannerFile(null);
    setBannerPreview(null);
    if (bannerInputRef.current) {
      bannerInputRef.current.value = '';
    }
    setSettings((prev) => ({ ...prev, bannerUrl: '' }));
  };

  const handleSave = async () => {
    if (!user?.currentBusinessId) return;
    setSaving(true);
    
    try {
      let finalLogoUrl = settings.logoUrl;
      let finalBannerUrl = settings.bannerUrl ?? '';
      
      if (logoFile) {
        finalLogoUrl = await uploadBusinessLogo(
          user.currentBusinessId,
          logoFile,
          settings.name
        );
      }

      if (bannerFile) {
        finalBannerUrl = await uploadBusinessBanner(
          user.currentBusinessId,
          bannerFile,
          settings.name
        );
      }
      
      const parsedTax = parseFloat(taxRateInput);
      const finalTaxRate = Number.isFinite(parsedTax) && parsedTax >= 0 ? parsedTax : 0;
      const selectedCountry = getCountryByIso2(phoneCountryIso);
      const finalPhone = formatPhoneWithCountryCode(selectedCountry.dialCode, phoneLocalNumber);

      const updates = {
        ...settings,
        taxRate: finalTaxRate,
        phone: finalPhone,
        logoUrl: finalLogoUrl,
        bannerUrl: finalBannerUrl,
      };
      
      await updateBusinessSettings(user.currentBusinessId, updates);
      
      if (bannerObjectUrlRef.current) {
        URL.revokeObjectURL(bannerObjectUrlRef.current);
        bannerObjectUrlRef.current = null;
      }

      setSettings(updates);
      setTaxRateInput(String(finalTaxRate));
      setBannerPreview(finalBannerUrl || null);
      setLogoFile(null);
      setBannerFile(null);
      
      await showAlert({
        type: 'success',
        message: t('settings.savedSuccessAlert')
      });
    } catch (err: any) {
      console.error("Error saving settings:", err);
      const errCode = typeof err?.code === 'string' ? err.code : '';
      const errDetail =
        errCode === 'storage/unauthorized'
          ? (isSpanish
              ? 'No tienes permisos para subir archivos a Storage. Verifica tu sesión e intenta de nuevo.'
              : 'You do not have permission to upload files to Storage.')
          : typeof err?.message === 'string' && err.message.trim()
            ? err.message.trim()
            : '';
      await showAlert({
        type: 'error',
        message: errDetail ? `${t('settings.savedErrorAlert')} (${errDetail})` : t('settings.savedErrorAlert')
      });
    }
    
    setSaving(false);
  };

  const handleLanguageChange = (lang: 'es' | 'en') => {
    setLanguage(lang);
    setLanguageFeedback(lang === 'es' ? 'Idioma cambiado a Español' : 'Language switched to English');
    setTimeout(() => setLanguageFeedback(null), 3000);
  };

  const handleUseCurrentLocation = () => {
    if (!navigator.geolocation) {
      showAlert({
        type: 'error',
        message: 'Tu navegador no soporta geolocalización automática.',
      });
      return;
    }
    setDetectingLocation(true);
    setLocationNotice(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        const geo = await reverseGeocodeCoords(lat, lng);
        setSettings((prev) => ({
          ...prev,
          lat,
          lng,
          address: geo.address || prev.address,
          city: geo.city || prev.city,
          state: geo.state || prev.state,
        }));
        setLocationNotice('Ubicación detectada automáticamente. Recuerda guardar cambios.');
        setDetectingLocation(false);
      },
      () => {
        setDetectingLocation(false);
        showAlert({
          type: 'error',
          message: 'No se pudo obtener tu ubicación. Verifica los permisos de ubicación en tu navegador o usa el mapa.',
        });
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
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
                <span className="text-2xl">🇲🇽</span>
                <div>
                  <p className="font-semibold text-foreground">{t('settings.spanishOption')}</p>
                  <p className="text-xs text-text-secondary">Español (México y Latinoamérica)</p>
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

        {CLIENT_QR_ENABLED && user?.currentBusinessId && (
          <BranchQrCard businessId={user.currentBusinessId} businessName={settings.name || 'Mi negocio'} />
        )}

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
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="bg-white/10 text-foreground font-medium py-2 px-4 rounded-xl hover:bg-white/20 transition-all text-sm mb-2 cursor-pointer"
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

            <div className="pt-2">
              <label className="block text-sm font-medium text-text-secondary mb-2">{t('settings.coverPhoto')}</label>
              <button
                type="button"
                onClick={() => bannerInputRef.current?.click()}
                aria-label={bannerPreview ? t('settings.changeCover') : t('settings.uploadCover')}
                className="w-full h-44 sm:h-52 rounded-2xl border-2 border-dashed border-primary/45 hover:border-primary bg-primary/[0.03] hover:bg-primary/[0.07] flex flex-col items-center justify-center overflow-hidden relative group cursor-pointer transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                {bannerPreview ? (
                  <>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={bannerPreview}
                      alt={t('settings.coverPhoto')}
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-black/55 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity flex items-center justify-center">
                      <span className="px-4 py-2 rounded-xl bg-black/70 border border-white/15 text-white text-sm font-medium flex items-center gap-2">
                        <svg className="w-4 h-4 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                        </svg>
                        {t('settings.changeCover')}
                      </span>
                    </div>
                  </>
                ) : (
                  <div className="px-4 text-center">
                    <svg className="w-9 h-9 mx-auto mb-2 text-primary/80 group-hover:text-primary transition-colors" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.6} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                    </svg>
                    <p className="text-sm font-medium text-foreground group-hover:text-primary transition-colors">
                      {t('settings.coverPlaceholder')}
                    </p>
                    <p className="text-xs text-text-secondary/80 mt-1 max-w-md mx-auto">
                      {t('settings.coverSizeHint')}
                    </p>
                  </div>
                )}
              </button>

              <div className="mt-3 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => bannerInputRef.current?.click()}
                  className="min-h-[40px] bg-white/10 text-foreground font-medium py-2 px-4 rounded-xl hover:bg-white/20 transition-all text-sm cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  {bannerPreview ? t('settings.changeCover') : t('settings.uploadCover')}
                </button>
                {bannerPreview && (
                  <button
                    type="button"
                    onClick={handleRemoveBanner}
                    className="min-h-[40px] bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/25 font-medium py-2 px-4 rounded-xl transition-all text-sm cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
                  >
                    {t('settings.removeCover')}
                  </button>
                )}
                <p className="text-xs text-text-secondary">{t('settings.coverSizeHint')}</p>
              </div>

              <input
                type="file"
                ref={bannerInputRef}
                onChange={handleBannerFileChange}
                className="hidden"
                accept="image/png,image/jpeg,image/webp,image/avif"
              />
            </div>
          </div>
        </section>

        <hr className="border-white/5" />
        
        {/* Financial Settings */}
        <section>
          <h2 className="text-xl font-medium mb-4">{t('settings.financialPreferences')}</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label htmlFor="default-tax-rate" className="block text-sm font-medium text-text-secondary mb-2">
                {t('settings.defaultTaxRate')}
              </label>
              <input
                id="default-tax-rate"
                type="text"
                inputMode="decimal"
                value={taxRateInput}
                onChange={(e) => {
                  const raw = e.target.value.replace(/,/g, '.');
                  if (raw === '') {
                    setTaxRateInput('');
                    setSettings((prev) => ({ ...prev, taxRate: 0 }));
                    return;
                  }
                  if (!/^\d*\.?\d*$/.test(raw)) return;
                  const normalized = raw.replace(/^0+(\d)/, '$1');
                  setTaxRateInput(normalized);
                  const parsed = parseFloat(normalized);
                  setSettings((prev) => ({
                    ...prev,
                    taxRate: Number.isFinite(parsed) && parsed >= 0 ? parsed : 0,
                  }));
                }}
                className="w-full min-h-[44px] bg-input/50 border border-white/10 rounded-xl px-4 py-3 text-foreground focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all"
                placeholder="16"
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
        <section className="space-y-5">
          <div>
            <h2 className="text-xl font-medium">{t('settings.receiptAppearance')}</h2>
            <p className="text-xs text-text-secondary mt-1">
              Personaliza tus tickets térmicos de Nota de Remisión y Nota de Servicio. El logo, teléfono y dirección se toman automáticamente del perfil de tu negocio.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <label htmlFor="receipt-tagline" className="block text-sm font-medium text-text-secondary mb-2">
                Slogan o frase del encabezado
              </label>
              <input
                id="receipt-tagline"
                type="text"
                value={settings.receiptTagline || ''}
                onChange={(e) => setSettings({ ...settings, receiptTagline: e.target.value })}
                className="w-full min-h-[44px] bg-input/50 border border-white/10 rounded-xl px-4 py-3 text-foreground focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all"
                placeholder="Ej. Repara • Conecta • Disfruta"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-text-secondary mb-2">
                Ancho de impresora térmica
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                {(['80mm', '58mm'] as const).map((width) => {
                  const selected = (settings.receiptPaperWidth || '80mm') === width;
                  return (
                    <button
                      key={width}
                      type="button"
                      onClick={() => setSettings({ ...settings, receiptPaperWidth: width })}
                      className={`min-h-[44px] rounded-xl border px-4 py-2.5 text-sm font-semibold transition-all cursor-pointer ${
                        selected
                          ? 'bg-primary/15 border-primary text-primary'
                          : 'bg-input/50 border-white/10 text-text-secondary hover:text-foreground'
                      }`}
                    >
                      {width === '80mm' ? '80mm (Estándar)' : '58mm (Compacto)'}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div>
            <label htmlFor="receipt-policies" className="block text-sm font-medium text-text-secondary mb-2">
              Políticas de garantía y devoluciones en el ticket
            </label>
            <textarea
              id="receipt-policies"
              value={settings.receiptPolicies || ''}
              onChange={(e) => setSettings({ ...settings, receiptPolicies: e.target.value })}
              rows={3}
              className="w-full bg-input/50 border border-white/10 rounded-xl px-4 py-3 text-foreground focus:border-primary focus:ring-1 focus:ring-primary transition-all resize-none"
              placeholder="Ej. Garantía de 30 días en refacciones y mano de obra. Conserva tu ticket para aclaraciones o garantías."
            ></textarea>
            <p className="text-xs text-text-secondary mt-1.5">
              Si lo dejas vacío, se imprimirá automáticamente la política estándar de garantía y resguardo.
            </p>
          </div>

          <div>
            <label className="block text-sm font-medium text-text-secondary mb-2">{t('settings.footerMessage')}</label>
            <textarea 
              value={settings.receiptFooterMessage}
              onChange={(e) => setSettings({...settings, receiptFooterMessage: e.target.value})}
              rows={2}
              className="w-full bg-input/50 border border-white/10 rounded-xl px-4 py-3 text-foreground focus:border-primary focus:ring-1 focus:ring-primary transition-all resize-none"
              placeholder={t('settings.footerPlaceholder')}
            ></textarea>
            <p className="text-xs text-text-secondary mt-2">{t('settings.footerHint')}</p>
          </div>
        </section>

        <hr className="border-white/5" />

        {/* Public Marketplace Storefront, Location & Hours */}
        <section className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-medium">{t('settings.marketplaceTitle')}</h2>
              <p className="text-xs text-text-secondary mt-1">
                {t('settings.marketplaceDesc')}
              </p>
            </div>
            <label className="flex items-center gap-2.5 cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={settings.isPublic !== false}
                onChange={(e) => setSettings({ ...settings, isPublic: e.target.checked })}
                className="w-4 h-4 rounded accent-primary"
              />
              <span className="text-sm font-medium text-foreground">{t('settings.visibleInMarketplace')}</span>
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-text-secondary mb-1.5">
                {t('settings.slugLabel')}
              </label>
              <input
                type="text"
                value={settings.slug || ''}
                onChange={(e) => setSettings({ ...settings, slug: e.target.value })}
                placeholder={t('settings.slugPlaceholder')}
                className="w-full bg-input/50 border border-white/10 rounded-xl px-4 py-2.5 text-sm text-foreground font-mono"
              />
              {settings.slug && (
                <a
                  href={`/store/${settings.slug}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-block mt-1 text-xs text-primary hover:underline"
                >
                  {t('settings.viewPublicStore', { slug: settings.slug })}
                </a>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-text-secondary mb-1.5">
                {t('settings.nicheLabel')}
              </label>
              <CustomSelect
                value={settings.nicheId || 'celulares'}
                onChange={(id) => {
                  const schema = NICHE_SCHEMAS[id];
                  setSettings({
                    ...settings,
                    nicheId: id,
                    businessTypeName: schema?.name || id,
                  });
                }}
                options={Object.values(NICHE_SCHEMAS).map((n) => ({
                  value: n.id,
                  label: isSpanish ? n.name : (t(`niches.${n.id}`) || n.name),
                }))}
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-text-secondary mb-1.5">
                {t('settings.publicDescriptionLabel')}
              </label>
              <textarea
                rows={2}
                value={settings.description || ''}
                onChange={(e) => setSettings({ ...settings, description: e.target.value })}
                placeholder={t('settings.publicDescriptionPlaceholder')}
                className="w-full bg-input/50 border border-white/10 rounded-xl px-4 py-2.5 text-sm text-foreground resize-none"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-text-secondary mb-1.5">
                {t('settings.whatsappLabel')}
              </label>
              <input
                type="text"
                value={settings.whatsapp || ''}
                onChange={(e) => setSettings({ ...settings, whatsapp: e.target.value })}
                placeholder="523312345678"
                className="w-full bg-input/50 border border-white/10 rounded-xl px-4 py-2.5 text-sm text-foreground font-mono"
              />
            </div>

            <div>
              <label htmlFor="business-counter-phone" className="block text-sm font-medium text-text-secondary mb-1.5">
                {t('settings.counterPhoneLabel')}
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <CustomSelect
                  value={phoneCountryIso}
                  onChange={(iso) => {
                    setPhoneCountryIso(iso);
                    const country = getCountryByIso2(iso);
                    setSettings((prev) => ({
                      ...prev,
                      phone: formatPhoneWithCountryCode(country.dialCode, phoneLocalNumber),
                    }));
                  }}
                  searchable
                  searchPlaceholder={isSpanish ? 'Buscar país o código...' : 'Search country or code...'}
                  className="w-full sm:w-[140px] shrink-0"
                  dropdownClassName="min-w-[260px]"
                  options={COUNTRY_CODES.map((c) => ({
                    value: c.iso2,
                    label: `${c.flag} ${c.dialCode}`,
                    sublabel: isSpanish ? c.name : c.nameEn,
                  }))}
                />
                <input
                  id="business-counter-phone"
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  value={phoneLocalNumber}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/\D/g, '').slice(0, 10);
                    setPhoneLocalNumber(digits);
                    const country = getCountryByIso2(phoneCountryIso);
                    setSettings((prev) => ({
                      ...prev,
                      phone: formatPhoneWithCountryCode(country.dialCode, digits),
                    }));
                  }}
                  placeholder="6643984282"
                  className="w-full flex-1 min-w-0 min-h-[44px] bg-input/50 border border-white/10 rounded-xl px-4 py-2.5 text-sm text-foreground font-mono focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all"
                />
              </div>
              <p className="text-[11px] text-text-secondary mt-1">
                {isSpanish
                  ? `${phoneLocalNumber.length}/10 dígitos`
                  : `${phoneLocalNumber.length}/10 digits`}
              </p>
            </div>

            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-text-secondary mb-1.5">
                {t('settings.addressLabel')}
              </label>
              <input
                type="text"
                value={settings.address || ''}
                onChange={(e) => setSettings({ ...settings, address: e.target.value })}
                placeholder={t('settings.addressPlaceholder')}
                className="w-full bg-input/50 border border-white/10 rounded-xl px-4 py-2.5 text-sm text-foreground"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-text-secondary mb-1.5">
                {t('settings.cityLabel')}
              </label>
              <input
                type="text"
                value={settings.city || ''}
                onChange={(e) => setSettings({ ...settings, city: e.target.value })}
                placeholder={t('settings.cityPlaceholder')}
                className="w-full bg-input/50 border border-white/10 rounded-xl px-4 py-2.5 text-sm text-foreground"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-text-secondary mb-1.5">
                {t('settings.stateLabel')}
              </label>
              <input
                type="text"
                value={settings.state || ''}
                onChange={(e) => setSettings({ ...settings, state: e.target.value })}
                placeholder={t('settings.statePlaceholder')}
                className="w-full bg-input/50 border border-white/10 rounded-xl px-4 py-2.5 text-sm text-foreground"
              />
            </div>

            <div className="md:col-span-2 rounded-2xl bg-white/[0.02] border border-white/10 p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-foreground">
                    {t('settings.mapLocationTitle')}
                  </p>
                  <p className="text-xs text-text-secondary mt-0.5">
                    {t('settings.mapLocationDesc')}
                  </p>
                </div>
                {typeof settings.lat === 'number' && typeof settings.lng === 'number' && (
                  <a
                    href={`https://www.google.com/maps?q=${settings.lat},${settings.lng}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-primary/15 text-primary border border-primary/30 hover:bg-primary/25 transition-colors self-start sm:self-auto shrink-0"
                  >
                    <span className="w-2 h-2 rounded-full bg-primary" />
                    {t('settings.pinConfigured')}
                  </a>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={handleUseCurrentLocation}
                  disabled={detectingLocation}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl bg-primary/15 hover:bg-primary/25 border border-primary/35 text-primary font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <svg className="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4-1.79-4-4-4zm8.94 3A8.994 8.994 0 0013 3.06V1h-2v2.06A8.994 8.994 0 003.06 11H1v2h2.06A8.994 8.994 0 0011 20.94V23h2v-2.06A8.994 8.994 0 0020.94 13H23v-2h-2.06z" />
                  </svg>
                  <span>{detectingLocation ? t('settings.detectingLocation') : t('settings.useCurrentLocation')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsMapPickerOpen(true)}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/10 border border-white/15 text-foreground font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <svg className="w-4 h-4 text-primary shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                  </svg>
                  <span>{t('settings.placePinGoogleMaps')}</span>
                </button>
              </div>

              {locationNotice && (
                <p className="text-xs text-primary font-medium">{locationNotice}</p>
              )}
            </div>
          </div>

          {/* Weekly Hours */}
          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-text-secondary uppercase tracking-wider">
              {t('settings.weeklyHoursTitle')}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {[
                { key: 'lun', label: t('settings.days.lun') },
                { key: 'mar', label: t('settings.days.mar') },
                { key: 'mie', label: t('settings.days.mie') },
                { key: 'jue', label: t('settings.days.jue') },
                { key: 'vie', label: t('settings.days.vie') },
                { key: 'sab', label: t('settings.days.sab') },
                { key: 'dom', label: t('settings.days.dom') },
              ].map(({ key, label }) => {
                const day = settings.hours?.[key] || { open: '09:00', close: '19:00', closed: false };
                return (
                  <div
                    key={key}
                    className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 flex flex-col gap-2.5 overflow-hidden"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-foreground">{label}</span>
                      <label className="flex items-center gap-1.5 text-xs text-text-secondary cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={!day.closed}
                          onChange={(e) =>
                            setSettings({
                              ...settings,
                              hours: {
                                ...(settings.hours || {}),
                                [key]: { ...day, closed: !e.target.checked },
                              },
                            })
                          }
                          className="w-4 h-4 accent-primary rounded cursor-pointer"
                        />
                        {day.closed ? t('settings.dayClosed') : t('settings.dayOpen')}
                      </label>
                    </div>
                    {!day.closed && (
                      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 w-full">
                        <input
                          type="time"
                          aria-label={`Hora de apertura ${label}`}
                          value={day.open}
                          onChange={(e) =>
                            setSettings({
                              ...settings,
                              hours: {
                                ...(settings.hours || {}),
                                [key]: { ...day, open: e.target.value },
                              },
                            })
                          }
                          className="w-full min-w-0 bg-input/70 border border-white/10 rounded-lg px-2.5 py-2 text-xs text-foreground [color-scheme:dark] focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all"
                        />
                        <span className="text-xs text-text-secondary font-medium select-none">-</span>
                        <input
                          type="time"
                          aria-label={`Hora de cierre ${label}`}
                          value={day.close}
                          onChange={(e) =>
                            setSettings({
                              ...settings,
                              hours: {
                                ...(settings.hours || {}),
                                [key]: { ...day, close: e.target.value },
                              },
                            })
                          }
                          className="w-full min-w-0 bg-input/70 border border-white/10 rounded-lg px-2.5 py-2 text-xs text-foreground [color-scheme:dark] focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all"
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        <hr className="border-white/5" />

        {/* Promotions for Maat Mobile & Storefront */}
        <section className="space-y-4">
          <div>
            <h2 className="text-xl font-medium">{t('settings.activePromosTitle')}</h2>
            <p className="text-xs text-text-secondary mt-1">
              {t('settings.activePromosDesc')}
            </p>
          </div>

          <form
            onSubmit={handleAddPromotion}
            className="p-4 rounded-2xl bg-white/[0.02] border border-white/10 grid grid-cols-1 md:grid-cols-3 gap-3"
          >
            <input
              required
              type="text"
              value={newPromo.title}
              onChange={(e) => setNewPromo({ ...newPromo, title: e.target.value })}
              placeholder={t('settings.promoTitlePlaceholder')}
              className="bg-input/60 border border-white/10 rounded-xl px-3.5 py-2 text-xs text-foreground"
            />
            <input
              type="text"
              value={newPromo.discountTag}
              onChange={(e) => setNewPromo({ ...newPromo, discountTag: e.target.value })}
              placeholder={t('settings.promoTagPlaceholder')}
              className="bg-input/60 border border-white/10 rounded-xl px-3.5 py-2 text-xs text-foreground"
            />
            <input
              type="text"
              value={newPromo.couponCode}
              onChange={(e) => setNewPromo({ ...newPromo, couponCode: e.target.value })}
              placeholder={t('settings.promoCouponPlaceholder')}
              className="bg-input/60 border border-white/10 rounded-xl px-3.5 py-2 text-xs text-foreground font-mono"
            />
            <input
              type="text"
              value={newPromo.description}
              onChange={(e) => setNewPromo({ ...newPromo, description: e.target.value })}
              placeholder={t('settings.promoDescPlaceholder')}
              className="md:col-span-2 bg-input/60 border border-white/10 rounded-xl px-3.5 py-2 text-xs text-foreground"
            />
            <button
              type="submit"
              disabled={creatingPromo}
              className="bg-primary/20 hover:bg-primary/30 text-primary border border-primary/30 rounded-xl px-4 py-2 text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {creatingPromo ? t('settings.publishingPromo') : t('settings.publishPromoBtn')}
            </button>
          </form>

          {promotions.length > 0 && (
            <div className="space-y-2">
              {promotions.map((promo) => (
                <div
                  key={promo.id}
                  className="p-3.5 rounded-xl bg-white/[0.03] border border-white/5 flex flex-wrap items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-primary bg-primary/10 px-2 py-0.5 rounded-full">
                        {promo.discountTag}
                      </span>
                      <span className="text-sm font-semibold text-foreground">{promo.title}</span>
                    </div>
                    {promo.description && (
                      <p className="text-xs text-text-secondary mt-0.5">{promo.description}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        if (!user?.currentBusinessId || !promo.id) return;
                        await toggleBusinessPromotion(user.currentBusinessId, promo.id, !promo.active);
                        await loadPromotions(user.currentBusinessId);
                      }}
                      className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                        promo.active
                          ? 'bg-emerald-500/15 text-emerald-400'
                          : 'bg-white/5 text-text-secondary'
                      }`}
                    >
                      {promo.active ? t('settings.promoActive') : t('settings.promoPaused')}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!user?.currentBusinessId || !promo.id) return;
                        await deleteBusinessPromotion(user.currentBusinessId, promo.id);
                        await loadPromotions(user.currentBusinessId);
                      }}
                      className="px-2.5 py-1 rounded-lg text-xs text-rose-400 bg-rose-500/10 hover:bg-rose-500/20 cursor-pointer"
                    >
                      {t('settings.deletePromoBtn')}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {canManageAISettings && (
          <>
            <hr className="border-white/5" />

            {/* AI Assistant & Support Settings (SUPER_ADMIN only) */}
            <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-xl font-medium">{t('settings.aiSectionTitle')}</h2>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-primary/15 text-primary border border-primary/30">
                    Super Admin
                  </span>
                </div>
                <p className="text-sm text-text-secondary mt-1">
                  {t('settings.aiSectionDesc')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => router.push('/admin/chat')}
                className="min-h-[44px] shrink-0 bg-white/10 hover:bg-white/15 border border-white/15 text-foreground font-semibold py-2.5 px-5 rounded-xl transition-colors text-sm cursor-pointer"
              >
                {t('settings.openAiSettings')}
              </button>
            </section>
          </>
        )}
        
        <div className="flex justify-center pt-4">
          <button 
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="w-full sm:w-auto sm:min-w-[240px] min-h-[44px] bg-primary text-background font-bold py-3 px-6 rounded-xl hover:shadow-[0_0_20px_rgba(32,201,151,0.4)] transition-all disabled:opacity-50 flex items-center justify-center gap-2 text-sm cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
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

      <LocationPickerModal
        isOpen={isMapPickerOpen}
        onClose={() => setIsMapPickerOpen(false)}
        initialLat={settings.lat}
        initialLng={settings.lng}
        initialAddress={settings.address}
        businessPreview={{
          name: settings.name,
          logoUrl: logoPreview || settings.logoUrl,
          ratingAverage: settings.ratingAverage,
          ratingCount: settings.ratingCount,
          description: settings.description,
          nicheName:
            NICHE_SCHEMAS[settings.nicheId || 'celulares']?.name ||
            settings.businessTypeName,
        }}
        onConfirm={(loc) => {
          setSettings((prev) => ({
            ...prev,
            lat: loc.lat,
            lng: loc.lng,
            address: loc.address || prev.address,
            city: loc.city || prev.city,
            state: loc.state || prev.state,
          }));
          setLocationNotice(t('settings.locationPinNotice'));
        }}
      />
    </div>
  );
}
