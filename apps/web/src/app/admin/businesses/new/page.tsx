"use client";

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/components/auth/AuthProvider';
import { createBranch } from '@/lib/subscriptions';
import { usePlan } from '@/context/PlanContext';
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
  const { view } = usePlan();
  const branchLimit = view?.check('branches') ?? null;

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
      if (!user.currentBusinessId) {
        throw new Error(isEn ? 'No active business found.' : 'No hay un negocio principal activo.');
      }

      // Alta en servidor: valida el limite de sucursales del plan y copia plan y limites.
      await createBranch(user.currentBusinessId, {
        name: cleanName,
        nicheId,
        businessTypeName: schema?.name || nicheId,
        country,
        city: city.trim(),
        address: address.trim(),
        phone: phone.trim(),
        currency,
        timeZone,
        taxRate: parseFloat(taxRate) || 0,
      });

      await showAlert({
        type: 'success',
        message: isEn
          ? `Business "${cleanName}" registered! Switching workspace...`
          : `¡Negocio "${cleanName}" registrado con éxito! Cambiando de espacio de trabajo...`,
      });

      window.location.href = '/admin';
    } catch (err) {
      console.error('Error creating new business:', err);
      setError(
        (err as Error)?.message ||
          (isEn ? 'Could not register the new business.' : 'No se pudo registrar el nuevo negocio.')
      );
      setSubmitting(false);
    }
  };

  if (branchLimit && !branchLimit.allowed) {
    return (
      <div className="max-w-xl mx-auto mt-10 rounded-2xl border border-border bg-card p-6 flex flex-col gap-3">
        <h1 className="text-xl font-bold">{isEn ? 'Establishment limit reached' : 'Llegaste al límite de establecimientos'}</h1>
        <p className="text-sm text-text-secondary">{branchLimit.message}</p>
        <Link href="/admin/plan" className="self-start rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">
          {isEn ? 'Upgrade plan' : 'Mejorar plan'}
        </Link>
      </div>
    );
  }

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
