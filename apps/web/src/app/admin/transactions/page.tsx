"use client";

import { useState, useEffect, useMemo } from 'react';
import { useAuth } from '@/components/auth/AuthProvider';
import { getSales, Sale } from '@/lib/sales';
import { getProducts, Product } from '@/lib/inventory';
import { hasPermission, Role } from '@/lib/rbac';
import { useRouter } from 'next/navigation';
import TransactionReceiptModal from '@/components/pos/TransactionReceiptModal';
import { CustomSelect } from '@/components/ui/CustomSelect';
import { ScrollIndicatorArea } from '@/components/ui/ScrollIndicatorArea';
import { useTranslation } from '@/context/LanguageContext';

export default function TransactionsPage() {
  const { user } = useAuth();
  const router = useRouter();
  const { t, language } = useTranslation();
  
  const [sales, setSales] = useState<Sale[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  
  // Filters
  const [search, setSearch] = useState('');
  const [dateFilter, setDateFilter] = useState<'ALL' | 'TODAY' | 'WEEK' | 'MONTH'>('ALL');
  const [productFilter, setProductFilter] = useState<string>('ALL');
  
  const [selectedSale, setSelectedSale] = useState<Sale | null>(null);

  useEffect(() => {
    if (!user) return;
    
    if (!hasPermission(user.role as Role, 'VIEW_TRANSACTIONS') && user.role !== 'OWNER') {
      router.push('/admin/pos');
      return;
    }

    const fetchData = async () => {
      setLoading(true);
      if (user.currentBusinessId) {
        const [salesData, productsData] = await Promise.all([
          getSales(user.currentBusinessId, 200),
          getProducts(user.currentBusinessId)
        ]);
        setSales(salesData);
        setProducts(productsData);
      }
      setLoading(false);
    };
    
    fetchData();
  }, [user?.uid, user?.currentBusinessId, user?.role, router]);

  const filteredSales = useMemo(() => {
    return sales.filter(sale => {
      // Search
      const searchLower = search.toLowerCase();
      const matchesSearch = 
        String(sale.folio).includes(searchLower) ||
        sale.id?.toLowerCase().includes(searchLower) ||
        (sale.customerName && sale.customerName.toLowerCase().includes(searchLower));

      if (!matchesSearch) return false;

      // Product Filter
      if (productFilter !== 'ALL') {
        const hasProduct = sale.items.some(item => item.productId === productFilter);
        if (!hasProduct) return false;
      }

      // Date Filter
      if (dateFilter !== 'ALL' && sale.createdAt) {
        const saleDate = new Date(sale.createdAt);
        const now = new Date();
        const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        
        if (dateFilter === 'TODAY') {
          if (saleDate < startOfToday) return false;
        } else if (dateFilter === 'WEEK') {
          const startOfWeek = new Date(startOfToday);
          startOfWeek.setDate(startOfWeek.getDate() - 7);
          if (saleDate < startOfWeek) return false;
        } else if (dateFilter === 'MONTH') {
          const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
          if (saleDate < startOfMonth) return false;
        }
      }

      return true;
    });
  }, [sales, search, dateFilter, productFilter]);

  const businessName = user?.memberships?.find(m => m.businessId === user?.currentBusinessId)?.businessName || 'MAAT';
  const dateLocale = language === 'en' ? 'en-US' : 'es-MX';

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-heading font-semibold tracking-tight mb-2">{t('transactions.title')}</h1>
          <p className="text-text-secondary font-light">{t('transactions.subtitle')}</p>
        </div>
      </div>

      <div className="glass-panel p-4 sm:p-6 rounded-3xl border border-white/5 space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="relative">
            <svg className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-text-secondary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <input 
              type="text" 
              placeholder={t('transactions.searchPlaceholder')}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full bg-input/80 border border-white/10 rounded-xl pl-12 pr-4 py-3 text-foreground focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all shadow-inner"
            />
          </div>
          
          <CustomSelect
            value={dateFilter}
            onChange={(val) => setDateFilter(val as any)}
            options={[
              { value: 'ALL', label: t('transactions.allTime') },
              { value: 'TODAY', label: t('transactions.today') },
              { value: 'WEEK', label: t('transactions.last7Days') },
              { value: 'MONTH', label: t('transactions.thisMonth') }
            ]}
            icon={
              <svg className="w-5 h-5 text-text-secondary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
            }
          />

          <CustomSelect
            value={productFilter}
            onChange={setProductFilter}
            options={[
              { value: 'ALL', label: t('transactions.allProducts') },
              ...products.map(p => ({ value: p.id!, label: p.name }))
            ]}
            icon={
              <svg className="w-5 h-5 text-text-secondary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z" />
              </svg>
            }
          />
        </div>

        <ScrollIndicatorArea direction="horizontal" fadeFromClass="from-[#101620]/90">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/10 text-text-secondary">
                <th className="py-4 px-4 font-medium">{t('transactions.colFolio')}</th>
                <th className="py-4 px-4 font-medium">{t('transactions.colDate')}</th>
                <th className="py-4 px-4 font-medium">{t('transactions.colCustomer')}</th>
                <th className="py-4 px-4 font-medium">{t('transactions.colItems')}</th>
                <th className="py-4 px-4 font-medium">{t('transactions.colTotal')}</th>
                <th className="py-4 px-4 font-medium">{t('transactions.colPayment')}</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-text-secondary">
                    <div className="flex justify-center items-center">
                      <div className="animate-spin w-6 h-6 border-2 border-primary border-t-transparent rounded-full mr-3"></div>
                      {t('transactions.loadingTransactions')}
                    </div>
                  </td>
                </tr>
              ) : filteredSales.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-text-secondary">
                    {t('transactions.noTransactions')}
                  </td>
                </tr>
              ) : (
                filteredSales.map((sale) => (
                  <tr 
                    key={sale.id} 
                    onClick={() => setSelectedSale(sale)}
                    className="border-b border-white/5 hover:bg-white/5 cursor-pointer transition-colors group"
                  >
                    <td className="py-4 px-4 font-mono text-sm">
                      #{sale.folio ? String(sale.folio).padStart(5, '0') : sale.id?.slice(-5).toUpperCase()}
                    </td>
                    <td className="py-4 px-4 text-sm text-text-secondary">
                      {sale.createdAt ? new Date(sale.createdAt).toLocaleString(dateLocale) : 'N/A'}
                    </td>
                    <td className="py-4 px-4 text-sm">
                      {sale.customerName || <span className="text-white/30 italic">{t('transactions.walkIn')}</span>}
                    </td>
                    <td className="py-4 px-4 text-sm">
                      {t('transactions.itemsCount', { count: sale.items.length })}
                    </td>
                    <td className="py-4 px-4 font-medium text-primary">
                      ${sale.total.toFixed(2)}
                    </td>
                    <td className="py-4 px-4">
                      <span className="text-xs px-2.5 py-1 rounded-md bg-white/5 text-text-secondary border border-white/10">
                        {sale.paymentMethod}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </ScrollIndicatorArea>
      </div>

      <TransactionReceiptModal
        isOpen={selectedSale !== null}
        onClose={() => setSelectedSale(null)}
        sale={selectedSale}
        businessName={businessName}
      />
    </div>
  );
}
