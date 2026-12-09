"use client";

import { OverLimitBadge, overLimitReason } from '@/components/plan/OverLimitBadge';
import { useState, useEffect, useRef } from 'react';
import { useAuth } from '@/components/auth/AuthProvider';
import { getCustomers, Customer, addCustomer, updateCustomer, deleteCustomer } from '@/lib/customers';
import { motion, AnimatePresence } from 'framer-motion';
import CustomerDetailsModal from '@/components/customers/CustomerDetailsModal';
import { canCreate } from '@/lib/subscriptions';
import LimitReachedModal from '@/components/subscription/LimitReachedModal';
import { PhoneInput } from '@/components/ui/PhoneInput';
import { ScrollIndicatorArea } from '@/components/ui/ScrollIndicatorArea';
import { useTranslation } from '@/context/LanguageContext';
import ScanClientFlow, { type ScanClientHandle } from '@/components/customers/ScanClientFlow';
import { CLIENT_QR_ENABLED } from '@/lib/flags';
import { invalidateCache } from '@/lib/cache';
import { useAlertModal } from '@/context/AlertModalContext';

export default function CustomersPage() {
  const { user } = useAuth();
  const { t } = useTranslation();
  const { showAlert, showConfirm } = useAlertModal();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  
  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const scanRef = useRef<ScanClientHandle>(null);
  const [editingCustomer, setEditingCustomer] = useState<Customer | undefined>(undefined);
  const [viewingCustomer, setViewingCustomer] = useState<Customer | undefined>(undefined);

  // Form State
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [isLimitReached, setIsLimitReached] = useState(false);

  const fetchCustomers = async () => {
    if (!user?.currentBusinessId) return;
    setLoading(true);
    try {
      const data = await getCustomers(user.currentBusinessId);
      setCustomers(data);
    } catch (err) {
      console.error("Error fetching customers:", err);
    }
    setLoading(false);
  };

  useEffect(() => {
    fetchCustomers();
  }, [user?.currentBusinessId]);

  // Cliente agregado con QR: refresca la lista y abre su ficha.
  const handleQrAdded = async (customerId: string) => {
    if (!user?.currentBusinessId) return;
    invalidateCache(`customers_${user.currentBusinessId}`);
    try {
      const data = await getCustomers(user.currentBusinessId);
      setCustomers(data);
      const found = data.find((c) => c.id === customerId);
      if (found) setViewingCustomer(found);
    } catch (err) {
      console.error('Error refreshing customers after QR add:', err);
    }
  };

  const handleCreate = () => {
    setEditingCustomer(undefined);
    setName(''); setEmail(''); setPhone(''); setAddress(''); setNotes('');
    setIsModalOpen(true);
  };

  const handleEdit = (customer: Customer) => {
    const readOnly = overLimitReason(customer);
    if (readOnly) {
      void showAlert({ type: 'warning', message: readOnly });
      return;
    }
    setEditingCustomer(customer);
    setName(customer.name);
    setEmail(customer.email || '');
    setPhone(customer.phone || '');
    setAddress(customer.address || '');
    setNotes(customer.notes || '');
    setIsModalOpen(true);
  };

  const handleDelete = async (customerId: string) => {
    if (!user?.currentBusinessId || !customerId) return;
    const confirmed = await showConfirm({
      message: t('customers.confirmDelete'),
      isDestructive: true,
    });
    if (confirmed) {
      await deleteCustomer(user.currentBusinessId, customerId);
      fetchCustomers();
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.currentBusinessId) return;
    
    setSaving(true);
    setError('');
    
    try {
      const customerData = { name, email, phone, address, notes };
      
      if (editingCustomer?.id) {
        await updateCustomer(user.currentBusinessId, editingCustomer.id, customerData);
      } else {
        const hasPermission = await canCreate(user.currentBusinessId, 'customers');
        if (!hasPermission) {
          setIsLimitReached(true);
          setSaving(false);
          return;
        }
        await addCustomer(user.currentBusinessId, customerData);
      }
      
      setIsModalOpen(false);
      fetchCustomers();
    } catch (err: any) {
      setError(err.message || 'Error saving customer');
    } finally {
      setSaving(false);
    }
  };

  const filteredCustomers = customers.filter(c => 
    c.name.toLowerCase().includes(search.toLowerCase()) || 
    c.email?.toLowerCase().includes(search.toLowerCase()) ||
    c.phone?.includes(search)
  );

  return (
    <div className="p-4 md:p-8 space-y-8">
      {/* Header section */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-3xl font-heading font-semibold">{t('customers.title')}</h1>
          <p className="text-text-secondary mt-1">{t('customers.subtitle')}</p>
        </div>
        <div className="flex flex-col-reverse md:flex-row gap-3 w-full md:w-auto">
        {CLIENT_QR_ENABLED && user?.currentBusinessId && (
          <ScanClientFlow
            businessId={user.currentBusinessId}
            onAdded={handleQrAdded}
            onLimitReached={() => setIsLimitReached(true)}
            scanRef={scanRef}
          />
        )}
        <button 
          onClick={handleCreate}
          className="w-full md:w-auto sm:min-w-[170px] h-11 bg-primary text-background font-semibold px-5 rounded-xl hover:shadow-[0_0_15px_rgba(32,201,151,0.3)] transition-all flex items-center justify-center gap-2 shrink-0 cursor-pointer"
        >
          <svg className="w-5 h-5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
          <span className="truncate">{t('customers.addCustomer')}</span>
        </button>
        </div>
      </div>

      {/* Toolbar */}
      <div className="flex flex-col md:flex-row gap-4">
        <div className="relative flex-1 max-w-md">
          <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-text-secondary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
             <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
          <input 
            type="text" 
            placeholder={t('customers.searchPlaceholder')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full bg-input/50 border border-white/10 rounded-xl pl-10 pr-4 py-2.5 text-foreground focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all"
          />
        </div>
      </div>

      {/* Data Table */}
      <div className="glass-panel rounded-2xl border border-white/5 overflow-hidden">
        <ScrollIndicatorArea direction="horizontal" fadeFromClass="from-[#101620]/90">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/5 bg-white/[0.02]">
                <th className="px-6 py-4 font-medium text-text-secondary text-sm">{t('customers.colName')}</th>
                <th className="px-6 py-4 font-medium text-text-secondary text-sm">{t('customers.colContact')}</th>
                <th className="px-6 py-4 font-medium text-text-secondary text-sm">{t('customers.colAddress')}</th>
                <th className="px-6 py-4 font-medium text-text-secondary text-sm text-right">{t('customers.colActions')}</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={4} className="px-6 py-8 text-center text-text-secondary">
                    <div className="animate-pulse flex flex-col items-center gap-2">
                      <div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin"></div>
                      {t('customers.loadingCustomers')}
                    </div>
                  </td>
                </tr>
              ) : filteredCustomers.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-6 py-12 text-center text-text-secondary">
                    {t('customers.noCustomers')}
                  </td>
                </tr>
              ) : (
                filteredCustomers.map((customer) => (
                  <tr key={customer.id} className="border-b border-white/5 hover:bg-white/[0.02] transition-colors">
                    <td className="px-6 py-4">
                      <button 
                        onClick={() => setViewingCustomer(customer)}
                        className="font-medium text-foreground hover:text-primary transition-colors text-left flex items-center gap-2 group"
                      >
                        {customer.name}
                        <svg className="w-4 h-4 opacity-0 group-hover:opacity-100 transition-opacity text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                        </svg>
                      </button>
                    </td>
                    <td className="px-6 py-4 text-sm text-text-secondary">
                      <div>{customer.email}</div>
                      <div>{customer.phone}</div>
                    </td>
                    <td className="px-6 py-4 text-sm text-text-secondary max-w-[200px] truncate">
                      {customer.address || '-'} <OverLimitBadge record={customer} />
                    </td>
                    <td className="px-6 py-4 text-right">
                      <div className="flex justify-end gap-2">
                        <button 
                          onClick={() => handleEdit(customer)}
                          aria-disabled={Boolean(customer.overLimit)}
                          className="p-2 text-text-secondary hover:text-primary hover:bg-primary/10 rounded-lg transition-all"
                        >
                          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                          </svg>
                        </button>
                        <button 
                          onClick={() => customer.id && handleDelete(customer.id)}
                          className="p-2 text-text-secondary hover:text-red-400 hover:bg-red-400/10 rounded-lg transition-all"
                        >
                          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                          </svg>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </ScrollIndicatorArea>
      </div>

      {/* Customer Modal */}
      <AnimatePresence>
        {isModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-background/80 backdrop-blur-sm"
              onClick={() => setIsModalOpen(false)}
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="relative w-full max-w-lg bg-card glass-panel border border-white/10 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90dvh]"
            >
              <div className="p-5 sm:p-6 border-b border-white/5 flex items-center justify-between sticky top-0 bg-card/80 backdrop-blur-md z-10 shrink-0">
                <h2 className="text-xl font-semibold text-foreground truncate min-w-0 pr-4">
                  {editingCustomer ? t('customers.modalEditTitle') : t('customers.modalAddTitle')}
                </h2>
                <div className="flex items-center gap-1 shrink-0">
                  {CLIENT_QR_ENABLED && !editingCustomer && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsModalOpen(false);
                        scanRef.current?.open('camera');
                      }}
                      aria-label="Escanear QR del cliente"
                      title="Escanear QR del cliente"
                      className="p-2 text-primary hover:bg-primary/10 rounded-full transition-all cursor-pointer"
                    >
                      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8V6a2 2 0 012-2h2M4 16v2a2 2 0 002 2h2m8-16h2a2 2 0 012 2v2m0 8v2a2 2 0 01-2 2h-2M8 12h8" />
                      </svg>
                    </button>
                  )}
                  <button onClick={() => setIsModalOpen(false)} className="p-2 text-text-secondary hover:text-foreground hover:bg-white/5 rounded-full transition-all cursor-pointer">
                    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>
              </div>

              <ScrollIndicatorArea
                direction="vertical"
                className="flex-1 min-h-0"
                contentClassName="p-4 sm:p-6 overflow-x-hidden"
                fadeFromClass="from-[#101620]/90"
              >
                {error && (
                  <div className="mb-6 p-4 rounded-xl bg-red-500/10 border border-red-500/20 text-red-500 text-sm">
                    {error}
                  </div>
                )}
                <form id="customerForm" onSubmit={handleSave} className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-text-secondary mb-1.5 min-h-[22px] flex items-center">{t('customers.fullName')}</label>
                    <input required type="text" value={name} onChange={(e) => setName(e.target.value)} className="w-full h-11 bg-input/50 border border-white/10 rounded-xl px-4 text-foreground focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all text-sm outline-none" placeholder="John Doe" />
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-text-secondary mb-1.5 min-h-[22px] flex items-center">{t('customers.email')}</label>
                      <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full h-11 bg-input/50 border border-white/10 rounded-xl px-4 text-foreground focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all text-sm outline-none" placeholder="john@example.com" />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-text-secondary mb-1.5 min-h-[22px] flex items-center">{t('customers.phone')}</label>
                      <PhoneInput value={phone} onChange={setPhone} placeholder="55 1234 5678" />
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-text-secondary mb-1.5 min-h-[22px] flex items-center">{t('customers.address')}</label>
                    <input type="text" value={address} onChange={(e) => setAddress(e.target.value)} className="w-full h-11 bg-input/50 border border-white/10 rounded-xl px-4 text-foreground focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all text-sm outline-none" placeholder="123 Main St, City" />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-text-secondary mb-1.5 min-h-[22px] flex items-center">{t('customers.notes')}</label>
                    <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full bg-input/50 border border-white/10 rounded-xl px-4 py-2.5 text-foreground focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all resize-none text-sm outline-none" placeholder="Any special requirements..." />
                  </div>
                </form>
              </ScrollIndicatorArea>

              <div className="p-4 sm:p-6 border-t border-white/5 bg-card/80 backdrop-blur-md flex flex-col-reverse sm:flex-row justify-end gap-2.5 sm:gap-3 shrink-0">
                <button type="button" onClick={() => setIsModalOpen(false)} disabled={saving} className="w-full sm:w-auto sm:min-w-[110px] h-11 px-5 rounded-xl font-medium text-text-secondary hover:text-foreground hover:bg-white/5 border border-white/10 sm:border-transparent transition-all flex items-center justify-center text-center cursor-pointer">
                  {t('common.cancel')}
                </button>
                <button type="submit" form="customerForm" disabled={saving} className="w-full sm:w-auto sm:min-w-[165px] h-11 bg-gradient-to-r from-primary to-accent text-background font-semibold px-6 rounded-xl hover:shadow-[0_0_20px_rgba(32,201,151,0.4)] transition-all disabled:opacity-50 flex items-center justify-center text-center cursor-pointer">
                  {saving ? t('common.saving') : t('customers.saveCustomer')}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Customer Details & History Modal */}
      <AnimatePresence>
        {viewingCustomer && (
          <CustomerDetailsModal
            isOpen={!!viewingCustomer}
            onClose={() => setViewingCustomer(undefined)}
            customer={viewingCustomer}
          />
        )}
      </AnimatePresence>

      <LimitReachedModal 
        isOpen={isLimitReached} 
        onClose={() => setIsLimitReached(false)} 
        resourceName="customers" 
      />
    </div>
  );
}
