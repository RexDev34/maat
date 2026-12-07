"use client";

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/components/auth/AuthProvider';
import { db } from '@/lib/firebase';
import { doc, setDoc, collection, arrayUnion, updateDoc, getDoc } from 'firebase/firestore';
import { CustomSelect } from '@/components/ui/CustomSelect';
import { PhoneInput } from '@/components/ui/PhoneInput';
import { useTranslation } from '@/context/LanguageContext';
import { useAlertModal } from '@/context/AlertModalContext';
import { NICHE_SCHEMAS } from '@/lib/inventory';
import {
  COUNTRY_OPTIONS,
  CURRENCY_OPTIONS,
  TIMEZONE_OPTIONS,
} from '@/lib/constants/onboarding';

export default function NewBusinessPage() {
  const { user } = useAuth();
  const router = useRouter();
  const { t, language } = useTranslation();
  const { showAlert } = useAlertModal();
  const isEn = language === 'en';

  const [businessName, setBusinessName] = useState('');
  const [nicheId, setNicheId] = useState('celulares');
  const [phone, setPhone] = useState('');
  const [country, setCountry] = useState('Mexico');
  const [currency, setCurrency] = useState('MXN');
  const [timeZone, setTimeZone] = useState('America/Mexico_City');
  const [taxRate, setTaxRate] = useState('16');
  const [city, setCity] = useState('');
  const [address, setAddress] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      setError(isEn ? 'Session expired. Please sign in again.' : 'Sesión no disponible. Vuelve a iniciar sesión.');
      return;
    }
    if (!businessName.trim()) {
      setError(isEn ? 'Please enter your business name.' : 'Ingresa el nombre del negocio.');
      return;
    }

    setError('');
    setSubmitting(true);

    try {
      const schema = NICHE_SCHEMAS[nicheId];
      const cleanName = businessName.trim();
      const slug = cleanName
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');

      const businessRef = doc(collection(db, 'businesses'));
      const now = new Date();

      await setDoc(businessRef, {
        name: cleanName,
        slug: `${slug || 'negocio'}-${businessRef.id.slice(0, 5).toLowerCase()}`,
        industry: nicheId,
        nicheId,
        businessTypeName: schema?.name || nicheId,
        country,
        city: city.trim(),
        address: address.trim(),
        phone: phone.trim(),
        currency,
        timeZone,
        taxRate: parseFloat(taxRate) || 0,
        isPublic: true,
        createdAt: now,
        updatedAt: now,
        subscriptionStatus: 'active',
        plan: 'FREE',
        ownerId: user.uid,
      });

      const ownerDisplayName = user.displayName || user.email?.split('@')[0] || 'Propietario';

      await setDoc(doc(db, 'businessMembers', `${businessRef.id}_${user.uid}`), {
        businessId: businessRef.id,
        userId: user.uid,
        email: user.email || '',
        displayName: ownerDisplayName,
        phone: phone.trim(),
        role: 'OWNER',
        status: 'active',
        joinedAt: now,
        createdAt: now,
        updatedAt: now,
      });

      const userRef = doc(db, 'users', user.uid);
      const userSnap = await getDoc(userRef);
      const membershipData = {
        businessId: businessRef.id,
        businessName: cleanName,
        role: 'OWNER',
      };

      if (userSnap.exists()) {
        await updateDoc(userRef, {
          memberships: arrayUnion(membershipData),
          currentBusinessId: businessRef.id,
        });
      } else {
        await setDoc(userRef, {
          email: user.email || '',
          displayName: ownerDisplayName,
          memberships: [membershipData],
          currentBusinessId: businessRef.id,
          createdAt: now,
        });
      }

      await showAlert({
        type: 'success',
        message: isEn
          ? `Business "${cleanName}" registered! Switching workspace...`
          : `¡Negocio "${cleanName}" registrado con éxito! Cambiando de espacio de trabajo...`,
      });

      window.location.href = '/admin';
    } catch (err: any) {
      console.error('Error creating new business:', err);
      setError(
        err?.message ||
          (isEn ? 'Could not register the new business.' : 'No se pudo registrar el nuevo negocio.')
      );
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6 pb-12 animate-in fade-in duration-300">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <Link
            href="/admin"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-text-secondary hover:text-primary transition-colors mb-2"
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
            <span>{isEn ? 'Back to dashboard' : 'Volver al panel'}</span>
          </Link>
          <h1 className="text-2xl sm:text-3xl font-heading font-bold text-foreground">
            {isEn ? 'Register New Business' : 'Registrar Nuevo Negocio'}
          </h1>
          <p className="text-xs sm:text-sm text-text-secondary mt-1">
            {isEn
              ? 'Create an additional branch or business linked to your account without repeating personal sign-up.'
              : 'Crea una nueva sucursal o negocio vinculado a tu cuenta actual sin volver a pasar por el registro inicial.'}
          </p>
        </div>
      </div>

      {/* Form Card */}
      <div className="bg-card glass-panel border border-white/10 rounded-3xl p-5 sm:p-8 shadow-xl">
        {error && (
          <div className="mb-6 p-4 rounded-xl bg-red-500/10 border border-red-500/25 text-red-400 text-xs sm:text-sm">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Identity Section */}
          <div className="space-y-4">
            <h2 className="text-xs font-bold uppercase tracking-wider text-primary">
              {isEn ? 'Business Identity' : 'Identidad del Negocio'}
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="md:col-span-2">
                <label className="block text-sm font-medium text-text-secondary mb-1.5">
                  {isEn ? 'Business Name *' : 'Nombre del Negocio *'}
                </label>
                <input
                  required
                  type="text"
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  placeholder={isEn ? 'e.g. MAAT Repair Center North' : 'Ej. FixMobile Sucursal Norte'}
                  className="w-full h-11 bg-input/60 border border-white/10 rounded-xl px-4 text-sm text-foreground placeholder:text-text-secondary/50 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-text-secondary mb-1.5">
                  {isEn ? 'Business Industry / Niche' : 'Giro / Nicho del Negocio'}
                </label>
                <CustomSelect
                  value={nicheId}
                  onChange={setNicheId}
                  options={Object.values(NICHE_SCHEMAS).map((n) => ({
                    value: n.id,
                    label: isEn ? (t(`niches.${n.id}`) || n.name) : n.name,
                  }))}
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-text-secondary mb-1.5">
                  {isEn ? 'Business Phone / WhatsApp' : 'Teléfono / WhatsApp del Negocio'}
                </label>
                <PhoneInput value={phone} onChange={setPhone} />
              </div>

              <div>
                <label className="block text-sm font-medium text-text-secondary mb-1.5">
                  {isEn ? 'City' : 'Ciudad'}
                </label>
                <input
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="Guadalajara"
                  className="w-full h-11 bg-input/60 border border-white/10 rounded-xl px-4 text-sm text-foreground placeholder:text-text-secondary/50 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-text-secondary mb-1.5">
                  {isEn ? 'Address (Optional)' : 'Dirección (Opcional)'}
                </label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Av. Vallarta 1250, Col. Americana"
                  className="w-full h-11 bg-input/60 border border-white/10 rounded-xl px-4 text-sm text-foreground placeholder:text-text-secondary/50 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all"
                />
              </div>
            </div>
          </div>

          <hr className="border-white/5" />

          {/* Regional & Operational Config */}
          <div className="space-y-4">
            <h2 className="text-xs font-bold uppercase tracking-wider text-primary">
              {isEn ? 'Regional & Tax Preferences' : 'Preferencias Regionales e Impuestos'}
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-text-secondary mb-1.5">
                  {isEn ? 'Country' : 'País'}
                </label>
                <CustomSelect
                  value={country}
                  onChange={setCountry}
                  options={COUNTRY_OPTIONS}
                  searchable
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-text-secondary mb-1.5">
                  {isEn ? 'Currency' : 'Moneda'}
                </label>
                <CustomSelect
                  value={currency}
                  onChange={setCurrency}
                  options={CURRENCY_OPTIONS}
                  searchable
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-text-secondary mb-1.5">
                  {isEn ? 'Time Zone' : 'Zona Horaria'}
                </label>
                <CustomSelect
                  value={timeZone}
                  onChange={setTimeZone}
                  options={TIMEZONE_OPTIONS}
                  searchable
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-text-secondary mb-1.5">
                  {isEn ? 'Default Tax Rate (%)' : 'Tasa de Impuesto / IVA (%)'}
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.1"
                  value={taxRate}
                  onChange={(e) => setTaxRate(e.target.value)}
                  placeholder="16"
                  className="w-full h-11 bg-input/60 border border-white/10 rounded-xl px-4 text-sm text-foreground placeholder:text-text-secondary/50 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all"
                />
              </div>
            </div>
          </div>

          {/* Actions */}
          <div className="pt-4 border-t border-white/5 flex flex-col-reverse sm:flex-row justify-end gap-3">
            <button
              type="button"
              onClick={() => router.push('/admin')}
              disabled={submitting}
              className="w-full sm:w-auto min-h-[44px] px-6 rounded-xl text-sm font-medium text-text-secondary hover:text-foreground bg-white/5 hover:bg-white/10 border border-white/10 transition-all cursor-pointer disabled:opacity-50"
            >
              {isEn ? 'Cancel' : 'Cancelar'}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="w-full sm:w-auto sm:min-w-[220px] min-h-[44px] px-6 rounded-xl bg-primary text-background font-bold text-sm hover:shadow-[0_0_20px_rgba(0,255,194,0.35)] hover:brightness-110 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {submitting ? (
                <>
                  <div className="w-4 h-4 border-2 border-background border-t-transparent rounded-full animate-spin" />
                  <span>{isEn ? 'Creating...' : 'Registrando...'}</span>
                </>
              ) : (
                <span>{isEn ? 'Register New Business' : 'Registrar Nuevo Negocio'}</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
