"use client";

import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { Customer } from '@/lib/customers';
import { getCustomerSales, Sale } from '@/lib/sales';
import { useAuth } from '@/components/auth/AuthProvider';
import { useTranslation } from '@/context/LanguageContext';

interface CustomerDetailsModalProps {
  isOpen: boolean;
  onClose: () => void;
  customer: Customer;
}

export default function CustomerDetailsModal({ isOpen, onClose, customer }: CustomerDetailsModalProps) {
  const { user } = useAuth();
  const { t, language } = useTranslation();
  const [sales, setSales] = useState<Sale[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchHistory = async () => {
      if (!user?.currentBusinessId || !customer?.id) return;
      setLoading(true);
      try {
        const history = await getCustomerSales(user.currentBusinessId, customer.id);
        setSales(history);
      } catch (error) {
        console.error("Error fetching customer history:", error);
      }
      setLoading(false);
    };

    if (isOpen) {
      fetchHistory();
    }
  }, [isOpen, customer?.id, user?.currentBusinessId]);

  if (!isOpen) return null;

  const totalSpent = sales.reduce((sum, sale) => sum + sale.total, 0);
  const dateLocale = language === 'en' ? 'en-US' : 'es-MX';

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6">
      <motion.div 
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="absolute inset-0 bg-background/80 backdrop-blur-sm"
        onClick={onClose}
      />
      <motion.div 
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 20 }}
        className="relative w-full max-w-4xl bg-card glass-panel border border-white/10 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90dvh]"
      >
        <div className="p-5 sm:p-6 border-b border-white/5 flex items-center justify-between sticky top-0 bg-card/80 backdrop-blur-md z-10 shrink-0">
          <h2 className="text-xl font-semibold text-foreground flex items-center gap-2 truncate min-w-0 pr-4">
            <svg className="w-5 h-5 text-primary shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
            </svg>
            <span className="truncate">{t('customers.detailsTitle')}</span>
          </h2>
          <button onClick={onClose} className="p-2 text-text-secondary hover:text-foreground hover:bg-white/5 rounded-full transition-all shrink-0 cursor-pointer">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="flex flex-col md:flex-row flex-1 min-h-0 overflow-y-auto md:overflow-hidden custom-scrollbar">
          {/* Left Column: Customer Details */}
          <div className="w-full md:w-1/3 border-b md:border-b-0 md:border-r border-white/5 p-5 sm:p-6 space-y-6 md:overflow-y-auto bg-black/20 shrink-0 md:shrink custom-scrollbar">
            <div>
              <h3 className="text-2xl font-heading font-semibold text-foreground mb-1">{customer.name}</h3>
              <p className="text-sm text-text-secondary">ID: {customer.id?.substring(0, 8)}...</p>
            </div>

            <div className="space-y-4">
              <div>
                <p className="text-xs text-text-secondary uppercase tracking-wider mb-1">{t('customers.colContact')}</p>
                <div className="space-y-2 text-sm text-foreground">
                  <div className="flex items-center gap-2">
                    <svg className="w-4 h-4 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" /></svg>
                    {customer.email || '-'}
                  </div>
                  <div className="flex items-center gap-2">
                    <svg className="w-4 h-4 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" /></svg>
                    {customer.phone || '-'}
                  </div>
                </div>
              </div>

              <div>
                <p className="text-xs text-text-secondary uppercase tracking-wider mb-1">{t('customers.address')}</p>
                <p className="text-sm text-foreground">{customer.address || '-'}</p>
              </div>

              <div>
                <p className="text-xs text-text-secondary uppercase tracking-wider mb-1">{t('customers.totalSpent')}</p>
                <p className="text-xl font-semibold text-secondary">${totalSpent.toFixed(2)}</p>
                <p className="text-xs text-text-secondary">{sales.length} {t('customers.totalOrders')}</p>
              </div>

              {customer.notes && (
                <div>
                  <p className="text-xs text-text-secondary uppercase tracking-wider mb-1">{t('customers.notes')}</p>
                  <div className="p-3 bg-white/5 rounded-xl border border-white/5 text-sm text-foreground">
                    {customer.notes}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Purchase History */}
          <div className="w-full md:w-2/3 p-5 sm:p-6 md:overflow-y-auto custom-scrollbar">
            <h3 className="text-sm font-semibold text-primary uppercase tracking-wider mb-4">{t('customers.purchaseHistory')}</h3>
            
            {loading ? (
              <div className="flex flex-col items-center justify-center py-12 gap-3">
                <div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin"></div>
                <p className="text-text-secondary text-sm">{t('common.loading')}</p>
              </div>
            ) : sales.length === 0 ? (
              <div className="text-center py-12 bg-white/5 rounded-xl border border-white/5">
                <svg className="w-12 h-12 text-white/20 mx-auto mb-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z" />
                </svg>
                <p className="text-text-secondary">{t('customers.noHistory')}</p>
              </div>
            ) : (
              <div className="space-y-4">
                {sales.map((sale) => (
                  <div key={sale.id} className="bg-white/[0.02] border border-white/5 rounded-xl p-4 hover:bg-white/[0.04] transition-colors">
                    <div className="flex justify-between items-start mb-3 border-b border-white/5 pb-3">
                      <div>
                        <span className="text-sm font-medium text-foreground">{t('dashboard.orderFolio', { folio: String(sale.folio || '') })}</span>
                        <p className="text-xs text-text-secondary">
                          {sale.createdAt ? new Date(sale.createdAt).toLocaleString(dateLocale) : '-'}
                        </p>
                      </div>
                      <div className="text-right">
                        <span className="text-sm font-bold text-secondary">${sale.total.toFixed(2)}</span>
                        <p className="text-xs text-text-secondary">{sale.paymentMethod}</p>
                      </div>
                    </div>
                    <div className="space-y-2">
                      {sale.items.map((item, idx) => (
                        <div key={idx} className="flex justify-between text-sm">
                          <span className="text-text-secondary">{item.quantity}x {item.name}</span>
                          <span className="text-foreground">${item.total.toFixed(2)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </motion.div>
    </div>
  );
}
