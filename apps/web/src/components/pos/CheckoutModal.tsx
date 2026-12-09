"use client";

import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { PaymentMethod, SaleExtraMetadata } from '@/lib/sales';
import { getCustomers, Customer } from '@/lib/customers';
import { invalidateCache } from '@/lib/cache';
import { useAuth } from '@/components/auth/AuthProvider';
import { useTranslation } from '@/context/LanguageContext';
import { TermsAndPoliciesModal } from '@/components/legal/TermsAndPoliciesModal';
import { ScrollIndicatorArea } from '@/components/ui/ScrollIndicatorArea';
import ScanCustomerControl from '@/components/pos/ScanCustomerControl';
import { CLIENT_QR_ENABLED } from '@/lib/flags';

interface CheckoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (
    paymentMethod: PaymentMethod,
    amountPaid: number,
    change: number,
    receiptFile?: File,
    customerId?: string,
    customerName?: string,
    extra?: SaleExtraMetadata
  ) => void;
  total: number;
  loading: boolean;
}

export default function CheckoutModal({ isOpen, onClose, onConfirm, total, loading }: CheckoutModalProps) {
  const { user } = useAuth();
  const { t } = useTranslation();
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CASH');
  const [amountPaid, setAmountPaid] = useState<string>('');
  const [authorizationCode, setAuthorizationCode] = useState<string>('');
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [receiptPreview, setReceiptPreview] = useState<string>('');
  
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [isCustomerDropdownOpen, setIsCustomerDropdownOpen] = useState(false);
  const [customerSearch, setCustomerSearch] = useState('');
  // QR de cliente escaneado sin poder validarlo: viaja con la venta y el servidor lo resuelve al guardarla.
  const [pendingClientQrToken, setPendingClientQrToken] = useState<string | undefined>(undefined);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [isTermsModalOpen, setIsTermsModalOpen] = useState(false);
  
  const fileInputRef = useRef<HTMLInputElement>(null);
  
  const numericAmountPaid = parseFloat(amountPaid) || 0;
  const change = Math.max(0, numericAmountPaid - total);
  
  const canConfirm = 
    termsAccepted &&
    (paymentMethod === 'CARD' || 
    (paymentMethod === 'CASH' && numericAmountPaid >= total) ||
    (paymentMethod === 'TRANSFER' && receiptFile !== null));

  useEffect(() => {
    setCustomers([]);
  }, [user?.currentBusinessId]);

  useEffect(() => {
    if (
      user?.currentBusinessId &&
      isOpen &&
      isCustomerDropdownOpen &&
      customers.length === 0
    ) {
      getCustomers(user.currentBusinessId).then(setCustomers);
    }
  }, [user?.currentBusinessId, isOpen, isCustomerDropdownOpen, customers.length]);

  // Reset state when opened
  useEffect(() => {
    if (isOpen) {
      setPaymentMethod('CASH');
      setAmountPaid('');
      setAuthorizationCode('');
      setReceiptFile(null);
      setReceiptPreview('');
      setSelectedCustomerId('');
      setPendingClientQrToken(undefined);
      setIsCustomerDropdownOpen(false);
      setTermsAccepted(false);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <motion.div 
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="absolute inset-0 bg-background/80 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Modal */}
      <motion.div 
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 20 }}
        className="relative w-full max-w-md bg-card glass-panel border border-white/10 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90dvh]"
      >
        <div className="p-5 sm:p-6 border-b border-white/5 flex items-center justify-between shrink-0">
          <h2 className="text-xl sm:text-2xl font-semibold text-foreground font-heading">{t('pos.checkoutTitle')}</h2>
          <button onClick={onClose} className="p-2 text-text-secondary hover:text-foreground hover:bg-white/5 rounded-full transition-all cursor-pointer">
            <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <ScrollIndicatorArea
          direction="vertical"
          className="flex-1 min-h-0"
          contentClassName="p-5 sm:p-8"
          fadeFromClass="from-[#101620]/90"
        >
          <div className="text-center mb-6 sm:mb-8">
            <p className="text-text-secondary mb-1">{t('pos.totalDue')}</p>
            <p className="text-4xl sm:text-5xl font-bold text-primary tracking-tight">${total.toFixed(2)}</p>
          </div>

          <div className="space-y-6">
            <div className="relative">
              <label className="block text-sm font-medium text-text-secondary mb-1.5">{t('pos.assignCustomer')}</label>
              
              <button
                type="button"
                onClick={() => setIsCustomerDropdownOpen(!isCustomerDropdownOpen)}
                aria-haspopup="listbox"
                aria-expanded={isCustomerDropdownOpen}
                className={`w-full bg-input/50 border rounded-xl px-4 py-3 text-foreground flex justify-between items-center cursor-pointer transition-all focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 ${isCustomerDropdownOpen ? 'border-primary ring-2 ring-primary/40' : 'border-white/10 hover:border-primary/40'}`}
              >
                <span className="truncate pr-2">
                  {selectedCustomerId === '' 
                    ? t('pos.walkInCustomer') 
                    : customers.find(c => c.id === selectedCustomerId)?.name || t('pos.walkInCustomer')}
                </span>
                <svg className={`w-5 h-5 text-text-secondary shrink-0 transition-transform ${isCustomerDropdownOpen ? 'rotate-180 text-primary' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                </svg>
              </button>

              <AnimatePresence>
                {isCustomerDropdownOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: -10, scale: 0.95 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -10, scale: 0.95 }}
                    transition={{ duration: 0.2 }}
                    className="absolute z-50 w-full mt-2 bg-black/90 backdrop-blur-xl border border-primary/25 rounded-2xl shadow-[0_10px_40px_rgba(0,0,0,0.65)] overflow-hidden flex flex-col"
                  >
                    <div className="p-2 border-b border-white/10 bg-white/5">
                       <input 
                         type="text" 
                         autoFocus
                         placeholder={t('pos.searchCustomerPlaceholder')} 
                         className="w-full bg-black/40 border border-white/10 rounded-xl px-3 py-2.5 text-sm text-white placeholder-white/40 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all"
                         value={customerSearch}
                         onChange={e => setCustomerSearch(e.target.value)}
                         onClick={e => e.stopPropagation()}
                       />
                    </div>
                    <ScrollIndicatorArea
                      direction="vertical"
                      contentClassName="max-h-48 py-1"
                      fadeFromClass="from-black/90"
                    >
                      <div 
                        onClick={() => { setSelectedCustomerId(''); setIsCustomerDropdownOpen(false); setCustomerSearch(''); }}
                        className="mx-2 mt-1 px-3 py-2.5 rounded-xl text-sm transition-all hover:bg-white/10 hover:text-white cursor-pointer text-white/60 mb-1"
                      >
                        {t('pos.walkInCustomer')}
                      </div>
                      {customers.filter(c => c.name.toLowerCase().includes(customerSearch.toLowerCase()) || (c.phone && c.phone.toLowerCase().includes(customerSearch.toLowerCase()))).map(c => (
                        <div 
                          key={c.id} 
                          onClick={() => { setSelectedCustomerId(c.id!); setIsCustomerDropdownOpen(false); setCustomerSearch(''); }}
                          className={`mx-2 px-3 py-2.5 mb-1 rounded-xl cursor-pointer transition-all flex flex-col gap-0.5 ${selectedCustomerId === c.id ? 'bg-gradient-to-r from-primary/20 to-primary/5 text-white border border-primary/20 shadow-sm' : 'hover:bg-white/10 text-white/60 hover:text-white border border-transparent'}`}
                        >
                          <span>{c.name}</span>
                          {c.phone && <span className="text-xs opacity-70 font-normal">{c.phone}</span>}
                        </div>
                      ))}
                      {customers.filter(c => c.name.toLowerCase().includes(customerSearch.toLowerCase()) || (c.phone && c.phone.toLowerCase().includes(customerSearch.toLowerCase()))).length === 0 && (
                        <div className="px-4 py-3 text-text-secondary text-sm italic">
                          {t('pos.noCustomersFound')}
                        </div>
                      )}
                    </ScrollIndicatorArea>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {CLIENT_QR_ENABLED && user?.currentBusinessId && (
              <ScanCustomerControl
                businessId={user.currentBusinessId}
                pending={Boolean(pendingClientQrToken) && selectedCustomerId === ''}
                onPendingToken={(token) => {
                  setPendingClientQrToken(token);
                  if (token) setSelectedCustomerId('');
                }}
                onCustomer={(customerId, customerName) => {
                  // Selecciona al cliente en el mismo selector de siempre; refresca la lista sin bloquear.
                  setSelectedCustomerId(customerId);
                  setCustomers((prev) =>
                    prev.some((c) => c.id === customerId) ? prev : [...prev, { id: customerId, name: customerName }]
                  );
                  if (user?.currentBusinessId) {
                    invalidateCache(`customers_${user.currentBusinessId}`);
                    getCustomers(user.currentBusinessId).then(setCustomers).catch(() => {});
                  }
                }}
              />
            )}

            <div>
              <p className="text-sm font-medium text-text-secondary mb-3">{t('pos.paymentMethod')}</p>
              <div className="grid grid-cols-3 gap-2 sm:gap-3">
                <button 
                  type="button"
                  onClick={() => setPaymentMethod('CASH')}
                  className={`py-3 px-1.5 rounded-xl text-xs sm:text-sm font-medium border-2 transition-all flex flex-col items-center justify-center gap-1.5 cursor-pointer
                    ${paymentMethod === 'CASH' ? 'border-primary bg-primary/10 text-primary' : 'border-white/5 bg-input/50 text-text-secondary hover:border-white/20'}
                  `}
                >
                  <svg className="w-6 h-6 sm:w-7 sm:h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z" />
                  </svg>
                  <span className="truncate max-w-full">{t('pos.cash')}</span>
                </button>
                <button 
                  type="button"
                  onClick={() => setPaymentMethod('CARD')}
                  className={`py-3 px-1.5 rounded-xl text-xs sm:text-sm font-medium border-2 transition-all flex flex-col items-center justify-center gap-1.5 cursor-pointer
                    ${paymentMethod === 'CARD' ? 'border-primary bg-primary/10 text-primary' : 'border-white/5 bg-input/50 text-text-secondary hover:border-white/20'}
                  `}
                >
                  <svg className="w-6 h-6 sm:w-7 sm:h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
                  </svg>
                  <span className="truncate max-w-full">{t('pos.card')}</span>
                </button>
                <button 
                  type="button"
                  onClick={() => setPaymentMethod('TRANSFER')}
                  className={`py-3 px-1.5 rounded-xl text-xs sm:text-sm font-medium border-2 transition-all flex flex-col items-center justify-center gap-1.5 cursor-pointer
                    ${paymentMethod === 'TRANSFER' ? 'border-primary bg-primary/10 text-primary' : 'border-white/5 bg-input/50 text-text-secondary hover:border-white/20'}
                  `}
                >
                  <svg className="w-6 h-6 sm:w-7 sm:h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4" />
                  </svg>
                  <span className="truncate max-w-full">{t('pos.transfer')}</span>
                </button>
              </div>
            </div>

            <AnimatePresence mode="wait">
              {paymentMethod === 'CASH' && (
                <motion.div 
                  key="cash"
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="space-y-4 overflow-hidden"
                >
                  <div>
                    <label className="block text-sm font-medium text-text-secondary mb-1.5">{t('pos.amountReceived')}</label>
                    <div className="relative">
                      <span className="absolute left-4 top-1/2 -translate-y-1/2 text-2xl text-text-secondary">$</span>
                      <input 
                        type="number" 
                        min="0" 
                        step="0.01" 
                        value={amountPaid} 
                        onChange={(e) => setAmountPaid(e.target.value)} 
                        className="w-full bg-input/50 border border-white/5 rounded-xl pl-10 pr-4 py-4 text-2xl font-bold text-foreground focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-all" 
                        placeholder="0.00" 
                        autoFocus
                      />
                    </div>
                  </div>
                  
                  <div className="flex items-center justify-between p-4 rounded-xl bg-white/5">
                    <span className="text-text-secondary font-medium">{t('pos.change')}</span>
                    <span className={`text-2xl font-bold ${change > 0 ? 'text-secondary' : 'text-foreground'}`}>
                      ${change.toFixed(2)}
                    </span>
                  </div>
                  
                  {/* Quick Cash Buttons */}
                  <div className="grid grid-cols-4 gap-2">
                    {[10, 20, 50, 100].map(bill => (
                      <button 
                        key={bill}
                        onClick={() => setAmountPaid(bill.toString())}
                        className="py-2 bg-white/5 hover:bg-white/10 rounded-lg text-sm font-medium transition-colors"
                      >
                        ${bill}
                      </button>
                    ))}
                  </div>
                </motion.div>
              )}

              {(paymentMethod === 'CARD' || paymentMethod === 'TRANSFER') && (
                <motion.div
                  key="auth-code"
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="overflow-hidden"
                >
                  <label
                    htmlFor="pos-auth-code"
                    className="block text-sm font-medium text-text-secondary mb-1.5"
                  >
                    Código de autorización / Referencia (opcional)
                  </label>
                  <input
                    id="pos-auth-code"
                    type="text"
                    value={authorizationCode}
                    onChange={(e) => setAuthorizationCode(e.target.value)}
                    placeholder="Ej. 654321"
                    className="w-full min-h-[44px] bg-input/50 border border-white/10 rounded-xl px-4 py-2.5 text-sm text-foreground font-mono focus:outline-none focus:border-primary"
                  />
                </motion.div>
              )}

              {paymentMethod === 'TRANSFER' && (
                <motion.div 
                  key="transfer"
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="space-y-4 overflow-hidden"
                >
                  <label className="block text-sm font-medium text-text-secondary mb-1.5">{t('pos.transferReceipt')}</label>
                  <div 
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full h-32 rounded-xl border-2 border-dashed border-white/20 bg-input/50 flex flex-col items-center justify-center cursor-pointer hover:border-primary/50 hover:bg-white/5 transition-all group overflow-hidden relative"
                  >
                    {receiptPreview ? (
                      <>
                        <img src={receiptPreview} alt="Receipt preview" className="w-full h-full object-cover opacity-60 group-hover:opacity-30 transition-opacity" />
                        <div className="absolute inset-0 flex flex-col items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                          <svg className="w-6 h-6 text-white mb-1" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
                          </svg>
                          <span className="text-white text-xs font-medium">{t('pos.changePhoto')}</span>
                        </div>
                      </>
                    ) : (
                      <div className="text-text-secondary flex flex-col items-center group-hover:text-primary transition-colors">
                        <svg className="w-8 h-8 mb-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
                        </svg>
                        <span className="text-sm font-medium">{t('pos.uploadReceipt')}</span>
                        <span className="text-xs mt-1">{t('pos.receiptHint')}</span>
                      </div>
                    )}
                    <input 
                      type="file" 
                      accept="image/*" 
                      className="hidden" 
                      ref={fileInputRef}
                      onChange={(e) => {
                        if (e.target.files && e.target.files[0]) {
                          const file = e.target.files[0];
                          setReceiptFile(file);
                          setReceiptPreview(URL.createObjectURL(file));
                        }
                      }}
                    />
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Aceptación Obligatoria de Políticas de Venta y Garantía */}
            <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/10 space-y-1.5">
              <div className="flex items-start gap-2.5">
                <input
                  id="pos-terms-checkbox"
                  type="checkbox"
                  required
                  checked={termsAccepted}
                  onChange={(e) => setTermsAccepted(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded border-white/20 text-primary focus:ring-primary focus:ring-offset-0 bg-black/40 cursor-pointer shrink-0"
                />
                <label
                  htmlFor="pos-terms-checkbox"
                  className="text-xs text-text-secondary leading-snug cursor-pointer select-none"
                >
                  El cliente acepta las{' '}
                  <strong className="text-foreground font-semibold">
                    Políticas de Venta, Devoluciones (7 días) y Garantía
                  </strong>
                  .{' '}
                  <button
                    type="button"
                    onClick={() => setIsTermsModalOpen(true)}
                    className="text-primary hover:underline font-semibold inline-flex items-center"
                  >
                    Ver términos ↗
                  </button>
                </label>
              </div>
            </div>
          </div>
        </ScrollIndicatorArea>

        {/* Footer */}
        <div className="p-6 border-t border-white/5 bg-card/80 backdrop-blur-md shrink-0">
          <button 
            onClick={() => {
              const selectedCustomer = customers.find(c => c.id === selectedCustomerId);
              onConfirm(
                paymentMethod, 
                paymentMethod === 'TRANSFER' || paymentMethod === 'CARD' ? total : numericAmountPaid, 
                paymentMethod === 'CASH' ? change : 0, 
                receiptFile || undefined,
                selectedCustomer?.id,
                selectedCustomer?.name,
                {
                  customerPhone: selectedCustomer?.phone || selectedCustomer?.whatsapp || undefined,
                  customerAddress: selectedCustomer?.address || undefined,
                  authorizationCode: authorizationCode.trim() || undefined,
                  pendingClientQrToken: !selectedCustomer && selectedCustomerId === '' ? pendingClientQrToken : undefined,
                }
              );
            }} 
            disabled={loading || !canConfirm} 
            className="w-full bg-gradient-to-r from-primary to-accent text-background font-bold text-lg py-4 rounded-xl hover:shadow-[0_0_20px_rgba(32,201,151,0.4)] hover:-translate-y-0.5 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? t('pos.processingSale') : paymentMethod === 'CASH' ? t('pos.confirmCash') : paymentMethod === 'TRANSFER' ? t('pos.confirmTransfer') : t('pos.chargeCard')}
          </button>
        </div>
      </motion.div>

      {/* Modal de Políticas Legales */}
      <TermsAndPoliciesModal
        isOpen={isTermsModalOpen}
        onClose={() => setIsTermsModalOpen(false)}
        onAccept={() => setTermsAccepted(true)}
        initialSectionId="claims-returns"
      />
    </div>
  );
}
