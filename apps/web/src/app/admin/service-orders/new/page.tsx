"use client";

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/components/auth/AuthProvider';
import { useTranslation } from '@/context/LanguageContext';
import { getCustomers, addCustomer, Customer } from '@/lib/customers';
import { getServices, Service } from '@/lib/services';
import { createServiceOrder, CreateServiceOrderInput } from '@/lib/service-orders';
import { ServiceOrderPaymentMethod } from '@maat/types';
import { validateDeposit, validateTermsAcceptance, CURRENT_LEGAL_VERSION } from '@maat/core';
import { CustomSelect } from '@/components/ui/CustomSelect';
import { TermsAndPoliciesModal } from '@/components/legal/TermsAndPoliciesModal';

const COMMON_BRANDS = [
  'Apple',
  'Samsung',
  'Xiaomi',
  'Motorola',
  'Huawei',
  'Oppo',
  'Honor',
  'Google Pixel',
  'ZTE',
  'Otro',
];

const COMMON_ACCESSORIES = [
  'Funda / Case',
  'Cargador / Cubo',
  'Cable USB',
  'Bandeja SIM',
  'Protector de pantalla',
];

export default function NewServiceOrderPage() {
  const { user } = useAuth();
  const { t, language } = useTranslation();
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Existing data
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [services, setServices] = useState<Service[]>([]);

  // Form State: Customer
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('walk-in');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [consentWhatsApp, setConsentWhatsApp] = useState(true);
  const [saveToDirectory, setSaveToDirectory] = useState(false);

  // Form State: Device
  const [deviceType, setDeviceType] = useState('Smartphone');
  const [brand, setBrand] = useState('Apple');
  const [customBrand, setCustomBrand] = useState('');
  const [model, setModel] = useState('');
  const [imeiOrSerial, setImeiOrSerial] = useState('');
  const [color, setColor] = useState('');
  const [condition, setCondition] = useState('');
  const [problemDescription, setProblemDescription] = useState('');
  const [selectedAccessories, setSelectedAccessories] = useState<string[]>([]);
  const [otherAccessories, setOtherAccessories] = useState('');
  const [observations, setObservations] = useState('');

  // Form State: Quotation & Deposit
  const [selectedServiceId, setSelectedServiceId] = useState<string>('');
  const [suggestedPrice, setSuggestedPrice] = useState<number | undefined>(undefined);
  const [totalQuoted, setTotalQuoted] = useState<string>('');
  const [deposit, setDeposit] = useState<string>('0');
  const [depositMethod, setDepositMethod] = useState<ServiceOrderPaymentMethod>('CASH');
  const [warrantyDays, setWarrantyDays] = useState<number>(30);
  const [estimatedDeliveryDate, setEstimatedDeliveryDate] = useState<string>('');
  const [termsAccepted, setTermsAccepted] = useState<boolean>(false);
  const [isTermsModalOpen, setIsTermsModalOpen] = useState<boolean>(false);

  useEffect(() => {
    if (!user?.currentBusinessId) return;

    const loadInitialData = async () => {
      setLoading(true);
      try {
        const [customersData, servicesData] = await Promise.all([
          getCustomers(user.currentBusinessId!),
          getServices(user.currentBusinessId!),
        ]);
        setCustomers(customersData);
        setServices(servicesData);
      } catch (err) {
        console.error('Error loading initial data:', err);
      } finally {
        setLoading(false);
      }
    };

    loadInitialData();
  }, [user?.currentBusinessId]);

  // When customer selection changes
  const handleCustomerSelect = (id: string) => {
    setSelectedCustomerId(id);
    if (id === 'new' || id === 'walk-in') {
      // Keep customerName if user already typed it or clear if switching
    } else if (id.startsWith('custom:')) {
      const typedName = id.replace(/^custom:/, '');
      setCustomerName(typedName);
    } else {
      const found = customers.find((c) => c.id === id);
      if (found) {
        setCustomerName(found.name);
        setCustomerPhone(found.phone || found.whatsapp || '');
        setCustomerEmail(found.email || '');
      }
    }
  };

  // When catalog service is selected
  const handleServiceSelect = (serviceId: string) => {
    setSelectedServiceId(serviceId);
    if (!serviceId) {
      setSuggestedPrice(undefined);
      return;
    }
    const serv = services.find((s) => s.id === serviceId);
    if (serv) {
      setSuggestedPrice(serv.price);
      if (!totalQuoted || totalQuoted === '0') {
        setTotalQuoted(String(serv.price));
      }
    }
  };

  const toggleAccessory = (acc: string) => {
    setSelectedAccessories((prev) =>
      prev.includes(acc) ? prev.filter((a) => a !== acc) : [...prev, acc]
    );
  };

  // Real-time validations
  const numQuoted = parseFloat(totalQuoted) || 0;
  const numDeposit = parseFloat(deposit) || 0;
  const depositValidation = validateDeposit(numDeposit, numQuoted);
  const remainingBalance = Math.max(0, numQuoted - numDeposit);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.currentBusinessId) return;

    setError(null);

    // Basic Validations
    if (!customerName.trim()) {
      setError('El nombre del cliente es obligatorio.');
      return;
    }
    if (!model.trim()) {
      setError('El modelo del equipo es obligatorio.');
      return;
    }
    if (!problemDescription.trim()) {
      setError('La descripción del problema es obligatoria.');
      return;
    }
    if (numQuoted <= 0) {
      setError('La cotización acordada debe ser mayor a 0.');
      return;
    }
    if (!depositValidation.valid) {
      setError(depositValidation.error || 'Anticipo inválido.');
      return;
    }
    const termsCheck = validateTermsAcceptance(termsAccepted);
    if (!termsCheck.valid) {
      setError(termsCheck.error || 'Es obligatorio que el cliente acepte los Términos de Servicio y la Cláusula de Abandono a 30 días.');
      return;
    }

    setSubmitting(true);

    try {
      let finalCustomerId = selectedCustomerId;

      // Only create in directory if explicitly requested and customer is new/walkin/custom
      const isUnregistered = selectedCustomerId === 'new' || selectedCustomerId === 'walk-in' || selectedCustomerId.startsWith('custom:');

      if (isUnregistered && saveToDirectory) {
        finalCustomerId = await addCustomer(user.currentBusinessId, {
          name: customerName.trim(),
          phone: customerPhone.trim() || undefined,
          email: customerEmail.trim() || undefined,
          whatsapp: consentWhatsApp && customerPhone.trim() ? customerPhone.trim() : undefined,
        });
      } else if (isUnregistered || !finalCustomerId) {
        // Direct walk-in / unregistered client: generate lightweight ID without saving to customers module
        finalCustomerId = `walkin_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
      }

      // Prepare accessories string
      const allAccessories = [...selectedAccessories];
      if (otherAccessories.trim()) {
        allAccessories.push(otherAccessories.trim());
      }
      const accessoriesString =
        allAccessories.length > 0 ? allAccessories.join(', ') : 'Ninguno';

      const finalBrand = brand === 'Otro' ? customBrand.trim() || 'Genérico' : brand;
      const selectedService = services.find((s) => s.id === selectedServiceId);

      const identifierLabel =
        deviceType === 'Bicicleta'
          ? 'No. Serie / Cuadro'
          : deviceType === 'Motocicleta'
          ? 'No. Serie / Placa / Motor'
          : ['Smartphone', 'Tablet'].includes(deviceType)
          ? 'IMEI o Número de Serie'
          : 'Identificador / Serie / Folio';

      const input: CreateServiceOrderInput = {
        customerId: finalCustomerId,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim() || undefined,
        customerEmail: customerEmail.trim() || undefined,
        consentWhatsApp,
        device: {
          category: deviceType.toLowerCase(),
          type: deviceType,
          brand: finalBrand,
          model: model.trim(),
          imeiOrSerial: imeiOrSerial.trim() || 'S/N',
          identifierLabel,
          color: color.trim() || 'No especificado',
          condition: condition.trim() || 'Sin detalles previos anotados',
          problemDescription: problemDescription.trim(),
          accessories: accessoriesString,
          observations: observations.trim() || undefined,
        },
        serviceId: selectedService?.id,
        serviceName: selectedService?.name,
        suggestedPrice,
        totalQuoted: numQuoted,
        deposit: numDeposit,
        depositPaymentMethod: numDeposit > 0 ? depositMethod : undefined,
        warrantyDays: warrantyDays || 30,
        estimatedDeliveryAt: estimatedDeliveryDate
          ? new Date(`${estimatedDeliveryDate}T18:00:00`)
          : undefined,
        termsAccepted,
        termsAcceptedAt: termsAccepted ? new Date().toISOString() : undefined,
        termsVersion: CURRENT_LEGAL_VERSION,
      };

      const result = await createServiceOrder(
        user.currentBusinessId,
        input,
        user.uid,
        user.displayName || user.email || 'Personal de recepción'
      );

      // Redirect directly to the created order detail view
      router.push(`/admin/service-orders/${result.orderId}`);
    } catch (err: any) {
      console.error('Error creating service order:', err);
      setError(err.message || 'Ocurrió un error al registrar la orden.');
      setSubmitting(false);
    }
  };

  return (
    <div className="p-4 sm:p-6 md:p-8 max-w-4xl mx-auto space-y-6">
      {/* Breadcrumb / Top Bar */}
      <div className="flex items-center gap-2 text-sm text-text-secondary">
        <Link href="/admin/service-orders" className="hover:text-foreground transition">
          {t('nav.serviceOrders')}
        </Link>
        <span>/</span>
        <span className="text-foreground font-medium">{t('serviceOrders.newOrderTitle')}</span>
      </div>

      <div className="border-b border-border pb-4">
        <h1 className="text-2xl md:text-3xl font-heading font-bold text-foreground">
          {t('serviceOrders.newOrderTitle')}
        </h1>
        <p className="text-text-secondary text-sm mt-1">
          {t('serviceOrders.newOrderSubtitle')}
        </p>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-sm flex items-center gap-3">
          <svg className="w-5 h-5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-8">
        {/* SECCIÓN 1: DATOS DEL CLIENTE */}
        <div className="p-6 rounded-2xl bg-card border border-border space-y-5">
          <div className="flex items-center gap-2 text-primary font-heading font-semibold text-base border-b border-border/50 pb-3">
            <span className="w-6 h-6 rounded-full bg-primary/10 text-primary flex items-center justify-center text-xs">
              1
            </span>
            {t('serviceOrders.customerSection')}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-text-secondary mb-1.5">
                {t('serviceOrders.selectCustomerPlaceholder')}
              </label>
              <CustomSelect
                value={selectedCustomerId}
                onChange={(val) => handleCustomerSelect(val)}
                options={[
                  { 
                    value: 'walk-in', 
                    label: `+ ${t('serviceOrders.unregisteredCustomer')}`,
                    sublabel: language === 'en' ? 'Quick order without saving to Directory' : 'Orden rápida sin registrar en Clientes' 
                  },
                  ...customers.map((c) => ({
                    value: c.id!,
                    label: `${c.name} ${c.phone ? `(${c.phone})` : ''}`,
                    sublabel: c.email || undefined,
                  })),
                ]}
                searchable
                allowCustomValue
                createOptionLabel={(q) => t('serviceOrders.useCustomName', { name: q })}
                onCreateOption={(typedName) => {
                  setCustomerName(typedName);
                  setSelectedCustomerId(`custom:${typedName}`);
                }}
                searchPlaceholder={language === 'en' ? 'Type or search customer name...' : 'Escribe o busca el nombre del cliente...'}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-text-secondary mb-1.5">
                {t('serviceOrders.customerName')}
              </label>
              <input
                type="text"
                required
                value={customerName}
                onChange={(e) => {
                  setCustomerName(e.target.value);
                  if (!selectedCustomerId.startsWith('custom:') && selectedCustomerId !== 'walk-in') {
                    setSelectedCustomerId('walk-in');
                  }
                }}
                placeholder="Ej. Juan Pérez"
                className="w-full px-3.5 py-2.5 bg-background border border-border rounded-xl text-foreground text-sm focus:outline-none focus:border-primary transition"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-text-secondary mb-1.5">
                {t('serviceOrders.customerPhone')}
              </label>
              <input
                type="tel"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="Ej. 5512345678"
                className="w-full px-3.5 py-2.5 bg-background border border-border rounded-xl text-foreground text-sm focus:outline-none focus:border-primary transition"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-text-secondary mb-1.5">
                {t('serviceOrders.customerEmail')}
              </label>
              <input
                type="email"
                value={customerEmail}
                onChange={(e) => setCustomerEmail(e.target.value)}
                placeholder="cliente@ejemplo.com"
                className="w-full px-3.5 py-2.5 bg-background border border-border rounded-xl text-foreground text-sm focus:outline-none focus:border-primary transition"
              />
            </div>

            <div className="md:col-span-2 pt-2 space-y-2.5">
              <label className="flex items-start gap-3 cursor-pointer group select-none">
                <input
                  type="checkbox"
                  checked={consentWhatsApp}
                  onChange={(e) => setConsentWhatsApp(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded text-primary focus:ring-0 bg-background border-border"
                />
                <span className="text-xs text-text-secondary group-hover:text-foreground transition">
                  {t('serviceOrders.whatsappConsent')}
                </span>
              </label>

              <label className="flex items-center gap-3 cursor-pointer group select-none">
                <input
                  type="checkbox"
                  checked={saveToDirectory}
                  onChange={(e) => setSaveToDirectory(e.target.checked)}
                  className="w-4 h-4 rounded text-primary focus:ring-0 bg-background border-border"
                />
                <span className="text-xs text-text-secondary group-hover:text-foreground transition">
                  {t('serviceOrders.saveCustomerToDirectory')}
                </span>
              </label>
            </div>
          </div>
        </div>

        {/* SECCIÓN 2: DATOS DEL EQUIPO */}
        <div className="p-6 rounded-2xl bg-card border border-border space-y-5">
          <div className="flex items-center gap-2 text-primary font-heading font-semibold text-base border-b border-border/50 pb-3">
            <span className="w-6 h-6 rounded-full bg-primary/10 text-primary flex items-center justify-center text-xs">
              2
            </span>
            {t('serviceOrders.deviceSection')}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-text-secondary mb-1.5">
                {t('serviceOrders.deviceType')}
              </label>
              <CustomSelect
                value={deviceType}
                onChange={setDeviceType}
                options={[
                  { value: 'Smartphone', label: 'Celular / Smartphone' },
                  { value: 'Tablet', label: 'Tablet / iPad' },
                  { value: 'Laptop', label: 'Laptop / Computadora' },
                  { value: 'Bicicleta', label: 'Bicicleta' },
                  { value: 'Motocicleta', label: 'Motocicleta / Mecánica' },
                  { value: 'Electrodoméstico', label: 'Electrodoméstico (Línea blanca)' },
                  { value: 'Reloj', label: 'Reloj / Joyería' },
                  { value: 'Audio / Video', label: 'Audio / Video / Pantalla' },
                  { value: 'Prenda / Calzado', label: 'Sastrería / Calzado' },
                  { value: 'Herramienta', label: 'Herramienta / Cerrajería' },
                  { value: 'Otro', label: 'Otro bien o equipo' },
                ]}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-text-secondary mb-1.5">
                {t('serviceOrders.brand')}
              </label>
              <CustomSelect
                value={brand}
                onChange={setBrand}
                options={COMMON_BRANDS.map((b) => ({ value: b, label: b }))}
                searchable
                searchPlaceholder={language === 'en' ? 'Search brand...' : 'Buscar marca...'}
              />
            </div>

            {brand === 'Otro' ? (
              <div>
                <label className="block text-xs font-medium text-text-secondary mb-1.5">
                  {t('serviceOrders.otherBrand')}
                </label>
                <input
                  type="text"
                  required
                  value={customBrand}
                  onChange={(e) => setCustomBrand(e.target.value)}
                  placeholder="Ej. Realme, Vivo"
                  className="w-full px-3.5 py-2.5 bg-background border border-border rounded-xl text-foreground text-sm focus:outline-none focus:border-primary transition"
                />
              </div>
            ) : (
              <div>
                <label className="block text-xs font-medium text-text-secondary mb-1.5">
                  {t('serviceOrders.model')}
                </label>
                <input
                  type="text"
                  required
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  placeholder={t('serviceOrders.modelPlaceholder')}
                  className="w-full px-3.5 py-2.5 bg-background border border-border rounded-xl text-foreground text-sm focus:outline-none focus:border-primary transition"
                />
              </div>
            )}

            {brand === 'Otro' && (
              <div className="md:col-span-3">
                <label className="block text-xs font-medium text-text-secondary mb-1.5">
                  {t('serviceOrders.model')}
                </label>
                <input
                  type="text"
                  required
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  placeholder={t('serviceOrders.modelPlaceholder')}
                  className="w-full px-3.5 py-2.5 bg-background border border-border rounded-xl text-foreground text-sm focus:outline-none focus:border-primary transition"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-text-secondary mb-1.5">
                {deviceType === 'Bicicleta'
                  ? 'No. Serie / Cuadro'
                  : deviceType === 'Motocicleta'
                  ? 'No. Serie / Placa / Motor'
                  : ['Smartphone', 'Tablet'].includes(deviceType)
                  ? t('serviceOrders.imeiOrSerial')
                  : 'Identificador único / No. Serie / Folio'}
              </label>
              <input
                type="text"
                value={imeiOrSerial}
                onChange={(e) => setImeiOrSerial(e.target.value)}
                placeholder={
                  deviceType === 'Bicicleta'
                    ? 'Ej. WTU294C0123S'
                    : deviceType === 'Motocicleta'
                    ? 'Ej. 3ABC123 o Placa 45XYZ'
                    : ['Smartphone', 'Tablet'].includes(deviceType)
                    ? 'Ej. 358291048291039'
                    : 'Ej. S/N o código único'
                }
                className="w-full px-3.5 py-2.5 bg-background border border-border rounded-xl text-foreground font-mono text-sm focus:outline-none focus:border-primary transition"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-text-secondary mb-1.5">
                {t('serviceOrders.color')}
              </label>
              <input
                type="text"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                placeholder="Ej. Azul medianoche, Negro"
                className="w-full px-3.5 py-2.5 bg-background border border-border rounded-xl text-foreground text-sm focus:outline-none focus:border-primary transition"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-text-secondary mb-1.5">
                {t('serviceOrders.warrantyDays')}
              </label>
              <input
                type="number"
                min={1}
                max={365}
                value={warrantyDays}
                onChange={(e) => setWarrantyDays(parseInt(e.target.value) || 30)}
                className="w-full px-3.5 py-2.5 bg-background border border-border rounded-xl text-foreground text-sm focus:outline-none focus:border-primary transition"
              />
            </div>

            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-text-secondary mb-1.5">
                {t('serviceOrders.condition')}
              </label>
              <textarea
                rows={2}
                value={condition}
                onChange={(e) => setCondition(e.target.value)}
                placeholder={t('serviceOrders.conditionPlaceholder')}
                className="w-full px-3.5 py-2.5 bg-background border border-border rounded-xl text-foreground text-sm focus:outline-none focus:border-primary transition"
              />
            </div>

            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-text-secondary mb-1.5">
                {t('serviceOrders.reportedIssue')}
              </label>
              <textarea
                rows={2}
                required
                value={problemDescription}
                onChange={(e) => setProblemDescription(e.target.value)}
                placeholder={t('serviceOrders.reportedIssuePlaceholder')}
                className="w-full px-3.5 py-2.5 bg-background border border-border rounded-xl text-foreground text-sm focus:outline-none focus:border-primary transition"
              />
            </div>

            {/* Accesorios entregados */}
            <div className="md:col-span-3 space-y-2">
              <label className="block text-xs font-medium text-text-secondary">
                {t('serviceOrders.accessories')}
              </label>
              <div className="flex flex-wrap gap-2">
                {COMMON_ACCESSORIES.map((acc) => {
                  const isChecked = selectedAccessories.includes(acc);
                  return (
                    <button
                      type="button"
                      key={acc}
                      onClick={() => toggleAccessory(acc)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition border ${
                        isChecked
                          ? 'bg-primary/10 border-primary text-primary'
                          : 'bg-background border-border text-text-secondary hover:text-foreground'
                      }`}
                    >
                      {acc}
                    </button>
                  );
                })}
              </div>
              <input
                type="text"
                value={otherAccessories}
                onChange={(e) => setOtherAccessories(e.target.value)}
                placeholder={t('serviceOrders.otherAccessories')}
                className="w-full px-3.5 py-2 bg-background border border-border rounded-xl text-foreground text-xs focus:outline-none focus:border-primary transition"
              />
            </div>

            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-text-secondary mb-1.5">
                {t('serviceOrders.observations')}
              </label>
              <input
                type="text"
                value={observations}
                onChange={(e) => setObservations(e.target.value)}
                placeholder="Notas internas..."
                className="w-full px-3.5 py-2.5 bg-background border border-border rounded-xl text-foreground text-sm focus:outline-none focus:border-primary transition"
              />
            </div>
          </div>
        </div>

        {/* SECCIÓN 3: COTIZACIÓN Y ANTICIPO */}
        <div className="p-6 rounded-2xl bg-card border border-border space-y-5">
          <div className="flex items-center gap-2 text-primary font-heading font-semibold text-base border-b border-border/50 pb-3">
            <span className="w-6 h-6 rounded-full bg-primary/10 text-primary flex items-center justify-center text-xs">
              3
            </span>
            {t('serviceOrders.quoteSection')}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-text-secondary mb-1.5">
                {t('serviceOrders.selectServiceTemplate')}
              </label>
              <CustomSelect
                value={selectedServiceId}
                onChange={handleServiceSelect}
                placeholder={language === 'en' ? '-- Custom service (no template) --' : '-- Sin servicio sugerido (personalizado) --'}
                options={[
                  { value: '', label: language === 'en' ? '-- Custom service (no template) --' : '-- Sin servicio sugerido (personalizado) --' },
                  ...services.map((s) => ({
                    value: s.id!,
                    label: `${s.name} ($${s.price.toFixed(2)})`,
                  })),
                ]}
                searchable
                searchPlaceholder={language === 'en' ? 'Search service...' : 'Buscar servicio...'}
              />
              {suggestedPrice !== undefined && (
                <p className="text-xs text-text-secondary mt-1">
                  Precio de catálogo sugerido: <strong>${suggestedPrice.toFixed(2)}</strong>
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-text-secondary mb-1.5">
                {t('serviceOrders.totalQuoted')}
              </label>
              <input
                type="number"
                step="0.50"
                min="0"
                required
                value={totalQuoted}
                onChange={(e) => setTotalQuoted(e.target.value)}
                placeholder="0.00"
                className="w-full px-3.5 py-2.5 bg-background border border-border rounded-xl text-foreground font-mono text-sm focus:outline-none focus:border-primary transition font-semibold"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-text-secondary mb-1.5">
                {t('serviceOrders.depositPaid')}
              </label>
              <input
                type="number"
                step="0.50"
                min="0"
                value={deposit}
                onChange={(e) => setDeposit(e.target.value)}
                placeholder="0.00"
                className={`w-full px-3.5 py-2.5 bg-background border rounded-xl text-foreground font-mono text-sm focus:outline-none transition font-semibold ${
                  !depositValidation.valid ? 'border-rose-500 focus:border-rose-500' : 'border-border focus:border-primary'
                }`}
              />
              {!depositValidation.valid && (
                <p className="text-xs text-rose-400 mt-1 font-medium">{depositValidation.error}</p>
              )}
            </div>

            {numDeposit > 0 && (
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-text-secondary mb-1.5">
                  {t('serviceOrders.depositMethod')}
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(['CASH', 'CARD', 'TRANSFER'] as ServiceOrderPaymentMethod[]).map((method) => {
                    const isSelected = depositMethod === method;
                    const labels: Record<ServiceOrderPaymentMethod, string> = {
                      CASH: t('pos.paymentCash'),
                      CARD: t('pos.paymentCard'),
                      TRANSFER: t('pos.paymentTransfer'),
                    };
                    return (
                      <button
                        type="button"
                        key={method}
                        onClick={() => setDepositMethod(method)}
                        className={`py-2 rounded-xl text-xs font-medium transition border ${
                          isSelected
                            ? 'bg-primary/10 border-primary text-primary'
                            : 'bg-background border-border text-text-secondary hover:text-foreground'
                        }`}
                      >
                        {labels[method]}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Fecha estimada de entrega */}
            <div className="md:col-span-2">
              <label
                htmlFor="estimated-delivery-date"
                className="block text-xs font-medium text-text-secondary mb-1.5"
              >
                Fecha estimada de entrega (opcional, aparece en el ticket)
              </label>
              <input
                id="estimated-delivery-date"
                type="date"
                value={estimatedDeliveryDate}
                onChange={(e) => setEstimatedDeliveryDate(e.target.value)}
                className="w-full sm:w-64 min-h-[42px] bg-background border border-border rounded-xl px-3.5 py-2 text-sm text-foreground focus:outline-none focus:border-primary"
              />
            </div>

            {/* Resumen de cobro */}
            <div className="md:col-span-2 p-4 rounded-xl bg-background border border-border/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <span className="text-xs text-text-secondary">{t('serviceOrders.balanceDueLabel')}</span>
                <div className="text-lg font-bold font-mono text-primary">
                  ${remainingBalance.toFixed(2)}
                </div>
              </div>
              <div className="sm:text-right text-xs text-text-secondary">
                {t('serviceOrders.totalQuoted')}: ${numQuoted.toFixed(2)} | {t('serviceOrders.depositPaid')}: ${numDeposit.toFixed(2)}
              </div>
            </div>

            {/* Aceptación Obligatoria de Términos y Cláusula de Abandono (30 días) */}
            <div className="md:col-span-2 p-4 rounded-2xl bg-amber-500/10 border border-amber-500/25 space-y-2">
              <div className="flex items-start gap-3">
                <input
                  id="terms-acceptance-checkbox"
                  type="checkbox"
                  required
                  checked={termsAccepted}
                  onChange={(e) => setTermsAccepted(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded border-amber-500/40 text-primary focus:ring-primary focus:ring-offset-0 bg-background cursor-pointer shrink-0"
                />
                <label
                  htmlFor="terms-acceptance-checkbox"
                  className="text-xs text-foreground/90 leading-relaxed cursor-pointer select-none"
                >
                  <strong className="text-amber-300">Aceptación Obligatoria de Términos y Cláusula de Abandono (30 días):</strong>{' '}
                  El cliente acepta formalmente los Términos de Servicio, Póliza de Garantía de 30 días, Aviso de Privacidad y la Cláusula de Resguardo y Abandono.
                  Reconoce que a partir de la notificación de "Listo", cuenta con 30 días naturales para liquidar y retirar su equipo; vencido el plazo,
                  el establecimiento queda expresamente facultado para venderlo o disponer de él para recuperar costos de refacciones y almacenaje.{' '}
                  <button
                    type="button"
                    onClick={() => setIsTermsModalOpen(true)}
                    className="text-primary hover:underline font-semibold ml-1 inline-flex items-center"
                  >
                    Ver términos y políticas completas ↗
                  </button>
                </label>
              </div>
            </div>
          </div>
        </div>

        {/* Botón de envío */}
        <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-3 pt-4 border-t border-border">
          <Link
            href="/admin/service-orders"
            className="w-full sm:w-auto text-center px-5 py-2.5 rounded-xl text-sm font-medium text-text-secondary hover:text-foreground border border-white/10 sm:border-transparent transition"
          >
            {t('common.cancel')}
          </Link>
          <button
            type="submit"
            disabled={submitting || !depositValidation.valid || numQuoted <= 0 || !termsAccepted}
            className="w-full sm:w-auto px-6 py-2.5 rounded-xl text-sm font-medium text-black bg-primary hover:bg-primary/90 transition shadow-lg shadow-primary/20 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 cursor-pointer"
          >
            {submitting ? (
              <>
                <svg className="animate-spin w-4 h-4" viewBox="0 0 24 24">
                  <circle
                    className="opacity-25"
                    cx="12"
                    cy="12"
                    r="10"
                    stroke="currentColor"
                    strokeWidth="4"
                    fill="none"
                  />
                  <path
                    className="opacity-75"
                    fill="currentColor"
                    d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                  />
                </svg>
                {t('serviceOrders.creating')}
              </>
            ) : (
              t('serviceOrders.createOrderButton')
            )}
          </button>
        </div>
      </form>

      {/* Modal de Políticas y Términos */}
      <TermsAndPoliciesModal
        isOpen={isTermsModalOpen}
        onClose={() => setIsTermsModalOpen(false)}
        onAccept={() => setTermsAccepted(true)}
      />
    </div>
  );
}
