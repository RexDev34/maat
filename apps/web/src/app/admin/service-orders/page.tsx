"use client";

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useAuth } from '@/components/auth/AuthProvider';
import { getServiceOrders } from '@/lib/service-orders';
import { ServiceOrder, ServiceOrderStatus } from '@maat/types';
import { motion, AnimatePresence } from 'framer-motion';
import { useTranslation } from '@/context/LanguageContext';
import { calculatePickupWaitingPeriod } from '@maat/core';
import { OrderPickupNotificationModal } from '@/components/services/OrderPickupNotificationModal';
import { ScrollIndicatorArea } from '@/components/ui/ScrollIndicatorArea';

export default function ServiceOrdersPage() {
  const { user } = useAuth();
  const { t } = useTranslation();
  const [orders, setOrders] = useState<ServiceOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | ServiceOrderStatus>('ALL');
  const [notifyingOrder, setNotifyingOrder] = useState<ServiceOrder | null>(null);

  const statusFilters: Array<{ key: 'ALL' | ServiceOrderStatus; label: string }> = [
    { key: 'ALL', label: t('serviceOrders.filterAll') },
    { key: 'RECIBIDO', label: t('serviceOrders.statusReceived') },
    { key: 'EN_PROCESO', label: t('serviceOrders.statusInProgress') },
    { key: 'LISTO', label: t('serviceOrders.statusReady') },
    { key: 'ABANDONADO', label: 'En Abandono (Venta)' },
    { key: 'ENTREGADO', label: t('serviceOrders.statusDelivered') },
    { key: 'CANCELADO', label: t('serviceOrders.statusCancelled') },
  ];

  const fetchOrders = async () => {
    if (!user?.currentBusinessId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await getServiceOrders(user.currentBusinessId, 200);
      setOrders(data);
    } catch (err: any) {
      console.error('Error fetching service orders:', err);
      setError(t('serviceOrders.errorLoadingOrders'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOrders();
  }, [user?.currentBusinessId]);

  // Status counts for pills
  const statusCounts = useMemo(() => {
    const counts: Record<string, number> = {
      ALL: orders.length,
      RECIBIDO: 0,
      EN_PROCESO: 0,
      LISTO: 0,
      ABANDONADO: 0,
      ENTREGADO: 0,
      CANCELADO: 0,
    };
    orders.forEach((o) => {
      if (counts[o.status] !== undefined) {
        counts[o.status]++;
      }
    });
    return counts;
  }, [orders]);

  // Filtered orders
  const filteredOrders = useMemo(() => {
    return orders.filter((order) => {
      // Status filter
      if (statusFilter !== 'ALL' && order.status !== statusFilter) {
        return false;
      }

      // Search term
      if (search.trim()) {
        const query = search.toLowerCase();
        const matchesFolio = order.folio?.toLowerCase().includes(query);
        const matchesCustomer = order.customerName?.toLowerCase().includes(query);
        const matchesBrand = order.device?.brand?.toLowerCase().includes(query);
        const matchesModel = order.device?.model?.toLowerCase().includes(query);
        const matchesImei = order.device?.imeiOrSerial?.toLowerCase().includes(query);
        const matchesTech = order.assignedTechName?.toLowerCase().includes(query);

        if (
          !matchesFolio &&
          !matchesCustomer &&
          !matchesBrand &&
          !matchesModel &&
          !matchesImei &&
          !matchesTech
        ) {
          return false;
        }
      }

      return true;
    });
  }, [orders, statusFilter, search]);

  const getStatusBadge = (status: ServiceOrderStatus) => {
    switch (status) {
      case 'RECIBIDO':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-blue-500/10 text-blue-400 border border-blue-500/20">
            <span className="w-1.5 h-1.5 rounded-full bg-blue-400"></span>
            {t('serviceOrders.statusReceived')}
          </span>
        );
      case 'EN_PROCESO':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-amber-500/10 text-amber-400 border border-amber-500/20">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse"></span>
            {t('serviceOrders.statusInProgress')}
          </span>
        );
      case 'LISTO':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-cyan-500/10 text-primary border border-cyan-500/20">
            <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
            {t('serviceOrders.statusReady')}
          </span>
        );
      case 'ABANDONADO':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-rose-950/60 text-rose-300 border border-rose-500/40">
            <span className="w-1.5 h-1.5 rounded-full bg-rose-500"></span>
            Abandono (Venta)
          </span>
        );
      case 'ENTREGADO':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
            {t('serviceOrders.statusDelivered')}
          </span>
        );
      case 'CANCELADO':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-rose-500/10 text-rose-400 border border-rose-500/20">
            <span className="w-1.5 h-1.5 rounded-full bg-rose-400"></span>
            {t('serviceOrders.statusCancelled')}
          </span>
        );
    }
  };

  return (
    <div className="p-4 sm:p-6 md:p-8 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-3xl font-heading font-bold text-foreground tracking-tight">
            {t('serviceOrders.title')}
          </h1>
          <p className="text-text-secondary mt-1 text-sm font-light">
            {t('serviceOrders.subtitle')}
          </p>
        </div>
        <Link
          href="/admin/service-orders/new"
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl font-medium text-black bg-primary hover:bg-primary/90 transition shadow-lg shadow-primary/20"
        >
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
          {t('serviceOrders.newOrder')}
        </Link>
      </div>

      {/* Status Bar Filter Pills with subtle horizontal scroll cue */}
      <ScrollIndicatorArea
        direction="horizontal"
        contentClassName="flex gap-2 pb-2"
        fadeFromClass="from-[#0B0E14]/90"
      >
        {statusFilters.map((f) => {
          const count = statusCounts[f.key] || 0;
          const isActive = statusFilter === f.key;
          return (
            <button
              key={f.key}
              onClick={() => setStatusFilter(f.key)}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm whitespace-nowrap shrink-0 transition border cursor-pointer ${
                isActive
                  ? 'bg-primary/10 border-primary text-primary font-medium shadow-sm shadow-primary/10'
                  : 'bg-card border-border text-text-secondary hover:text-foreground hover:border-border/80'
              }`}
            >
              <span>{f.label}</span>
              <span
                className={`text-xs px-2 py-0.5 rounded-full ${
                  isActive ? 'bg-primary text-black font-semibold' : 'bg-white/5 text-text-secondary'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </ScrollIndicatorArea>

      {/* Search Bar */}
      <div className="relative">
        <svg
          className="w-5 h-5 absolute left-3.5 top-1/2 -translate-y-1/2 text-text-secondary pointer-events-none"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
          />
        </svg>
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('serviceOrders.searchPlaceholder')}
          className="w-full pl-11 pr-4 py-3 bg-card border border-border rounded-xl text-foreground placeholder:text-text-secondary/50 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all text-sm"
        />
        {search && (
          <button
            onClick={() => setSearch('')}
            className="absolute right-3.5 top-1/2 -translate-y-1/2 text-text-secondary hover:text-foreground text-xs"
          >
            {t('serviceOrders.clear')}
          </button>
        )}
      </div>

      {/* Main Content Area */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="p-5 rounded-2xl bg-card border border-border/50 animate-pulse flex items-center justify-between"
            >
              <div className="space-y-2">
                <div className="w-24 h-4 bg-white/10 rounded"></div>
                <div className="w-48 h-5 bg-white/10 rounded"></div>
                <div className="w-32 h-3 bg-white/10 rounded"></div>
              </div>
              <div className="w-24 h-8 bg-white/10 rounded-xl"></div>
            </div>
          ))}
        </div>
      ) : error ? (
        <div className="p-8 rounded-2xl bg-card border border-rose-500/20 text-center space-y-3">
          <p className="text-rose-400 text-sm">{error}</p>
          <button
            onClick={fetchOrders}
            className="px-4 py-2 rounded-lg text-sm bg-white/5 hover:bg-white/10 text-foreground transition"
          >
            {t('serviceOrders.retry')}
          </button>
        </div>
      ) : filteredOrders.length === 0 ? (
        <div className="p-12 rounded-2xl bg-card border border-border/60 text-center space-y-4">
          <div className="w-16 h-16 rounded-2xl bg-white/5 border border-border flex items-center justify-center mx-auto text-text-secondary">
            <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={1.5}
                d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
              />
            </svg>
          </div>
          <div>
            <h3 className="text-lg font-medium text-foreground">
              {orders.length === 0 ? t('serviceOrders.noOrdersYet') : t('serviceOrders.noResultsFound')}
            </h3>
            <p className="text-text-secondary text-sm mt-1 max-w-md mx-auto">
              {orders.length === 0
                ? t('serviceOrders.startReceiving')
                : t('serviceOrders.noOrdersFound')}
            </p>
          </div>
          {orders.length === 0 ? (
            <Link
              href="/admin/service-orders/new"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-black bg-primary hover:bg-primary/90 font-medium text-sm transition"
            >
              {t('serviceOrders.receiveFirstDevice')}
            </Link>
          ) : (
            <button
              onClick={() => {
                setSearch('');
                setStatusFilter('ALL');
              }}
              className="px-4 py-2 rounded-lg text-sm bg-white/5 hover:bg-white/10 text-text-secondary transition"
            >
              {t('serviceOrders.resetFilters')}
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <AnimatePresence>
            {filteredOrders.map((order) => {
              const hasBalance = (order.balanceDue || 0) > 0;
              return (
                <motion.div
                  key={order.id}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  className="p-5 rounded-2xl bg-card border border-border/80 hover:border-primary/40 transition group flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  {/* Left: Device & Customer info */}
                  <div className="space-y-1.5 flex-1 min-w-0">
                    <div className="flex items-center gap-3 flex-wrap">
                      <span className="font-mono text-xs font-semibold px-2.5 py-1 rounded-md bg-white/5 border border-border text-primary">
                        {order.folio}
                      </span>
                      {getStatusBadge(order.status)}
                      {order.assignedTechName ? (
                        <span className="text-xs text-text-secondary flex items-center gap-1">
                          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                          </svg>
                          {order.assignedTechName}
                        </span>
                      ) : (
                        <span className="text-xs text-text-secondary/60 italic">{t('serviceOrders.unassigned')}</span>
                      )}
                      {order.status === 'LISTO' && (
                        <span
                          className={`text-[11px] font-mono font-semibold px-2 py-0.5 rounded-md border ${
                            calculatePickupWaitingPeriod(order.readyAt).isExpired
                              ? 'bg-rose-500/20 border-rose-500 text-rose-300 animate-pulse'
                              : calculatePickupWaitingPeriod(order.readyAt).urgencyLevel === 'URGENT'
                              ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                              : 'bg-white/5 border-white/10 text-primary'
                          }`}
                        >
                          ⏳ {calculatePickupWaitingPeriod(order.readyAt).badgeLabel}
                        </span>
                      )}
                    </div>

                    <div className="flex items-baseline gap-2">
                      <h4 className="text-base font-semibold text-foreground group-hover:text-primary transition truncate">
                        {order.device?.brand} {order.device?.model}
                      </h4>
                      {order.device?.color && (
                        <span className="text-xs text-text-secondary font-light">
                          ({order.device.color})
                        </span>
                      )}
                    </div>

                    <div className="text-xs text-text-secondary flex items-center gap-3 flex-wrap">
                      <span>{t('serviceOrders.clientLabel')} <strong className="text-foreground/90 font-medium">{order.customerName}</strong></span>
                      {order.device?.imeiOrSerial && (
                        <span>{t('serviceOrders.imeiSerialLabel')} <span className="font-mono">{order.device.imeiOrSerial}</span></span>
                      )}
                    </div>

                    {order.device?.problemDescription && (
                      <p className="text-xs text-text-secondary/80 line-clamp-1 italic">
                        &quot;{order.device.problemDescription}&quot;
                      </p>
                    )}
                  </div>

                  {/* Right: Financials and Action */}
                  <div className="flex flex-wrap items-center justify-between md:justify-end gap-3 sm:gap-6 pt-3 md:pt-0 border-t md:border-t-0 border-border/50">
                    <div className="text-right">
                      <div className="text-sm font-semibold text-foreground font-mono">
                        ${order.totalQuoted?.toFixed(2)}
                      </div>
                      {hasBalance ? (
                        <span className="text-xs font-medium text-amber-400">
                          {t('serviceOrders.balanceRemaining', { amount: order.balanceDue?.toFixed(2) || '0.00' })}
                        </span>
                      ) : (
                        <span className="text-xs font-medium text-emerald-400">
                          {t('serviceOrders.settled')}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      {order.status === 'LISTO' && (
                        <button
                          type="button"
                          onClick={() => setNotifyingOrder(order)}
                          className="px-3 py-2 rounded-xl text-xs font-semibold text-emerald-400 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/20 transition flex items-center gap-1.5"
                          title="Notificar al cliente (Avisos 30 Días)"
                        >
                          <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 24 24">
                            <path d="M12.04 2c-5.46 0-9.91 4.45-9.91 9.91 0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.816 9.816 0 0012.04 2z" />
                          </svg>
                          Notificar
                        </button>
                      )}

                      <Link
                        href={`/admin/service-orders/${order.id}`}
                        className="px-4 py-2 rounded-xl text-xs font-medium bg-white/5 hover:bg-primary hover:text-black border border-border group-hover:border-primary/40 text-foreground transition"
                      >
                        {t('serviceOrders.manage')}
                      </Link>
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>
      )}

      {/* Modal de Aviso de Recolección */}
      {notifyingOrder && (
        <OrderPickupNotificationModal
          isOpen={notifyingOrder !== null}
          onClose={() => setNotifyingOrder(null)}
          order={notifyingOrder}
          businessName={user?.memberships?.[0]?.businessName || 'Taller'}
          userId={user?.uid || ''}
          userName={user?.displayName || user?.email || 'Personal de taller'}
          onOrderUpdated={fetchOrders}
        />
      )}
    </div>
  );
}
