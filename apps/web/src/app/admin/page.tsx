"use client";

import { useState, useEffect } from 'react';
import { MetricCard } from '@/components/ui/MetricCard';
import { useAuth } from '@/components/auth/AuthProvider';
import { getSales, Sale } from '@/lib/sales';
import { db } from '@/lib/firebase';
import { collection, query, where, getCountFromServer } from 'firebase/firestore';
import { hasPermission, Role } from '@/lib/rbac';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import TransactionReceiptModal from '@/components/pos/TransactionReceiptModal';
import { RevenueChart } from '@/components/dashboard/RevenueChart';
import ReportModal from '@/components/dashboard/ReportModal';
import { getActivePlan, PlanType } from '@/lib/subscriptions';
import { useTranslation } from '@/context/LanguageContext';

export default function AdminDashboardPage() {
  const { user } = useAuth();
  const { t, language } = useTranslation();
  const [sales, setSales] = useState<Sale[]>([]);
  const [metrics, setMetrics] = useState({
    todaysSales: 0,
    salesTrend: "0%",
    salesIsPositive: true,
    totalOrders: 0,
    ordersTrend: "0%",
    ordersIsPositive: true,
    lowStock: 0,
    activeStaff: 0
  });
  const [activePlan, setActivePlan] = useState<PlanType>('FREE');
  const [loading, setLoading] = useState(true);
  const [selectedSale, setSelectedSale] = useState<Sale | null>(null);
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const router = useRouter();

  useEffect(() => {
    if (!user) return;

    if (!hasPermission(user.role as Role, 'VIEW_DASHBOARD')) {
      router.push('/admin/pos');
      return;
    }

    const loadData = async () => {
      if (user?.currentBusinessId && ['OWNER', 'ADMIN', 'MANAGER'].includes(user?.role || '')) {
        try {
          const [salesData, plan, lowStock, activeStaff] = await Promise.all([
            getSales(user.currentBusinessId, 100),
            getActivePlan(user.currentBusinessId),
            getCountFromServer(query(collection(db, `businesses/${user.currentBusinessId}/products`), where('stock', '<=', 5)))
              .then(snap => snap.data().count)
              .catch(() => 0),
            getCountFromServer(query(collection(db, `businesses/${user.currentBusinessId}/employees`), where('isActive', '!=', false)))
              .then(snap => snap.data().count)
              .catch(() => 0)
          ]);
          
          setSales(salesData);
          setActivePlan(plan);

          // Calculate Today's & Yesterday's Sales & Orders
          const todayStart = new Date();
          todayStart.setHours(0, 0, 0, 0);

          const yesterdayStart = new Date(todayStart);
          yesterdayStart.setDate(yesterdayStart.getDate() - 1);
          
          let todaysSales = 0;
          let todaysOrders = 0;
          let yesterdaysSales = 0;
          let yesterdaysOrders = 0;
          
          salesData.forEach(sale => {
            const saleDate = sale.createdAt ? new Date(sale.createdAt) : new Date();
            if (saleDate >= todayStart) {
              todaysSales += sale.total;
              todaysOrders += 1;
            } else if (saleDate >= yesterdayStart && saleDate < todayStart) {
              yesterdaysSales += sale.total;
              yesterdaysOrders += 1;
            }
          });

          // Compute Trends
          let salesTrend = "0%";
          let salesIsPositive = true;
          if (yesterdaysSales > 0) {
            const diff = ((todaysSales - yesterdaysSales) / yesterdaysSales) * 100;
            salesTrend = Math.abs(diff).toFixed(1) + "%";
            salesIsPositive = diff >= 0;
          } else if (todaysSales > 0) {
            salesTrend = "100%";
            salesIsPositive = true;
          }

          let ordersTrend = "0%";
          let ordersIsPositive = true;
          if (yesterdaysOrders > 0) {
            const diff = ((todaysOrders - yesterdaysOrders) / yesterdaysOrders) * 100;
            ordersTrend = Math.abs(diff).toFixed(1) + "%";
            ordersIsPositive = diff >= 0;
          } else if (todaysOrders > 0) {
            ordersTrend = "100%";
            ordersIsPositive = true;
          }

          setMetrics({
            todaysSales,
            salesTrend,
            salesIsPositive,
            totalOrders: todaysOrders,
            ordersTrend,
            ordersIsPositive,
            lowStock,
            activeStaff
          });
        } catch (err) {
          console.error("Error loading dashboard data:", err);
        }
      }
      setLoading(false);
    };

    loadData();
  }, [user?.uid, user?.currentBusinessId, user?.role, router]);

  return (
    <div className="space-y-6 sm:space-y-8 animate-in fade-in duration-500">
      {/* Header section */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-3xl font-heading font-bold text-foreground">{t('dashboard.overviewTitle')}</h1>
            <span className={`px-2.5 py-1 rounded-full text-xs font-bold uppercase tracking-wider ${
              activePlan === 'PRO' ? 'bg-primary/20 text-primary border border-primary/30' : 
              activePlan === 'ENTERPRISE' ? 'bg-purple-500/20 text-purple-400 border border-purple-500/30' : 
              activePlan === 'TRIAL' ? 'bg-orange-500/20 text-orange-400 border border-orange-500/30' :
              'bg-white/10 text-text-secondary border border-white/10'
            }`}>
              {activePlan}
            </span>
          </div>
          <p className="text-text-secondary mt-1">{t('dashboard.overviewSubtitle')}</p>
        </div>
        
        <button 
          onClick={() => setIsReportModalOpen(true)}
          className="bg-secondary/10 hover:bg-secondary/20 text-secondary border border-secondary/20 font-bold py-2.5 px-6 rounded-xl transition-all flex items-center gap-2"
        >
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
          </svg>
          {t('dashboard.generateReport')}
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
        <MetricCard 
          title={t('dashboard.todaysSales')}
          value={`$${metrics.todaysSales.toFixed(2)}`}
          trend={{ value: metrics.salesTrend, isPositive: metrics.salesIsPositive }}
          icon="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
          delay={0.1}
        />
        <MetricCard 
          title={t('dashboard.todaysOrders')}
          value={metrics.totalOrders.toString()}
          trend={{ value: metrics.ordersTrend, isPositive: metrics.ordersIsPositive }}
          icon="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z"
          delay={0.2}
        />
        <MetricCard 
          title={t('dashboard.lowStockItems')}
          value={metrics.lowStock.toString()}
          icon="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
          delay={0.3}
        />
        <MetricCard 
          title={t('dashboard.activeStaff')}
          value={metrics.activeStaff.toString()}
          icon="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z"
          delay={0.4}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 glass-panel p-6 rounded-3xl border border-white/5 h-96 flex flex-col">
          <RevenueChart sales={sales} />
        </div>
        
        <div className="glass-panel p-6 rounded-3xl border border-white/5 h-96 flex flex-col">
          <div className="flex justify-between items-center mb-4">
            <h3 className="text-lg font-medium">{t('dashboard.recentTransactions')}</h3>
            {user?.role === 'OWNER' && (
              <Link href="/admin/transactions" className="text-sm text-primary hover:underline">
                {t('common.viewAll')}
              </Link>
            )}
          </div>
          <div className="flex-1 overflow-y-auto space-y-4 pr-2 custom-scrollbar">
            {user?.role !== 'OWNER' ? (
              <div className="h-full flex items-center justify-center text-text-secondary opacity-50 p-4 text-center text-sm border-2 border-dashed border-white/5 rounded-2xl">
                {t('dashboard.ownerOnlyNotice')}
              </div>
            ) : loading ? (
              <div className="h-full flex items-center justify-center text-text-secondary">
                <div className="animate-spin w-6 h-6 border-2 border-primary border-t-transparent rounded-full mr-3"></div>
                {t('common.loading')}
              </div>
            ) : sales.length === 0 ? (
              <div className="h-full flex items-center justify-center text-text-secondary">
                {t('dashboard.noTransactions')}
              </div>
            ) : (
              sales.map((sale) => {
                const folioStr = sale.folio ? String(sale.folio).padStart(5, '0') : (sale.id?.slice(-5).toUpperCase() || '---');
                const dateLocale = language === 'en' ? 'en-US' : 'es-MX';
                return (
                  <div 
                    key={sale.id} 
                    onClick={() => setSelectedSale(sale)}
                    className="flex items-center justify-between p-3 rounded-2xl bg-white/5 hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    <div>
                      <p className="font-medium">{t('dashboard.orderFolio', { folio: folioStr })}</p>
                      <p className="text-xs text-text-secondary">
                        {sale.createdAt ? new Date(sale.createdAt).toLocaleString(dateLocale) : t('dashboard.justNow')}
                      </p>
                    </div>
                    <div className="font-medium text-primary">+${sale.total.toFixed(2)}</div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {selectedSale && (
        <TransactionReceiptModal 
          isOpen={!!selectedSale} 
          onClose={() => setSelectedSale(null)} 
          sale={selectedSale}
          businessName={user?.memberships?.find(m => m.businessId === user?.currentBusinessId)?.businessName || 'MAAT'}
        />
      )}

      {isReportModalOpen && user?.currentBusinessId && (
        <ReportModal 
          isOpen={isReportModalOpen}
          onClose={() => setIsReportModalOpen(false)}
          businessId={user.currentBusinessId}
          businessName={user?.memberships?.find(m => m.businessId === user?.currentBusinessId)?.businessName || 'MAAT'}
        />
      )}
    </div>
  );
}
