"use client";

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { PublicOrderTracking, ServiceOrderStatus } from '@maat/types';
import { useTranslation } from '@/context/LanguageContext';
import { LanguageToggle } from '@/components/layout/LanguageToggle';

export default function PublicTrackingPage() {
  const params = useParams<{ token: string }>();
  const token = params?.token;
  const { t, language } = useTranslation();

  const [tracking, setTracking] = useState<PublicOrderTracking | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [lastRefreshed, setLastRefreshed] = useState<Date>(new Date());

  const fetchTracking = async () => {
    if (!token) {
      setNotFound(true);
      setLoading(false);
      return;
    }

    setLoading(true);
    setNotFound(false);
    try {
      const res = await fetch(`/api/track/${token}`, {
        cache: 'no-store',
      });

      if (!res.ok) {
        setNotFound(true);
        setTracking(null);
      } else {
        const json = await res.json();
        if (json.success && json.order) {
          setTracking(json.order);
          setLastRefreshed(new Date());
        } else {
          setNotFound(true);
        }
      }
    } catch (err) {
      console.error('Error fetching tracking info:', err);
      setNotFound(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTracking();
  }, [token]);

  const getStatusConfig = (status: ServiceOrderStatus) => {
    switch (status) {
      case 'RECIBIDO':
        return {
          title: t('tracking.statusReceivedTitle'),
          subtitle: t('tracking.statusReceivedSub'),
          color: 'text-blue-400',
          bg: 'bg-blue-500/10',
          border: 'border-blue-500/30',
          stepIndex: 0,
        };
      case 'EN_PROCESO':
        return {
          title: t('tracking.statusInProgressTitle'),
          subtitle: t('tracking.statusInProgressSub'),
          color: 'text-amber-400',
          bg: 'bg-amber-500/10',
          border: 'border-amber-500/30',
          stepIndex: 1,
        };
      case 'LISTO':
        return {
          title: t('tracking.statusReadyTitle'),
          subtitle: t('tracking.statusReadySub'),
          color: 'text-primary',
          bg: 'bg-primary/10',
          border: 'border-primary/40',
          stepIndex: 2,
        };
      case 'ENTREGADO':
        return {
          title: t('tracking.statusDeliveredTitle'),
          subtitle: t('tracking.statusDeliveredSub'),
          color: 'text-emerald-400',
          bg: 'bg-emerald-500/10',
          border: 'border-emerald-500/30',
          stepIndex: 3,
        };
      case 'CANCELADO':
        return {
          title: t('tracking.statusCancelledTitle'),
          subtitle: t('tracking.statusCancelledSub'),
          color: 'text-rose-400',
          bg: 'bg-rose-500/10',
          border: 'border-rose-500/30',
          stepIndex: -1,
        };
    }
  };

  const stepsList = [
    { label: t('tracking.stepReceived'), idx: 0 },
    { label: t('tracking.stepInProgress'), idx: 1 },
    { label: t('tracking.stepReady'), idx: 2 },
    { label: t('tracking.stepDelivered'), idx: 3 },
  ];

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col justify-between py-10 px-4 sm:px-6">
      <div className="max-w-xl w-full mx-auto space-y-6">
        {/* Top bar with language switcher */}
        <div className="flex justify-end">
          <LanguageToggle variant="pill" />
        </div>

        {/* Brand Header */}
        <div className="text-center space-y-2">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/5 border border-border text-xs text-text-secondary">
            <span className="w-2 h-2 rounded-full bg-primary animate-pulse"></span>
            {t('tracking.onlineTracking')}
          </div>
          <h1 className="text-2xl font-heading font-bold text-foreground">
            {t('tracking.serviceStatus')}
          </h1>
        </div>

        {/* Loading State */}
        {loading && (
          <div className="p-8 rounded-3xl bg-card border border-border/70 space-y-6 animate-pulse">
            <div className="space-y-3 text-center">
              <div className="h-4 bg-white/10 rounded w-1/3 mx-auto"></div>
              <div className="h-7 bg-white/10 rounded w-2/3 mx-auto"></div>
            </div>
            <div className="h-32 bg-white/5 rounded-2xl"></div>
            <div className="h-24 bg-white/5 rounded-2xl"></div>
          </div>
        )}

        {/* Not Found / Expired State */}
        {!loading && (notFound || !tracking) && (
          <div className="p-8 sm:p-10 rounded-3xl bg-card border border-border/80 text-center space-y-5 shadow-xl">
            <div className="w-16 h-16 rounded-2xl bg-white/5 border border-border flex items-center justify-center mx-auto text-text-secondary">
              <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
            </div>

            <div className="space-y-2">
              <h2 className="text-lg font-heading font-bold text-foreground">
                {t('tracking.orderNotFoundTitle')}
              </h2>
              <p className="text-xs text-text-secondary leading-relaxed max-w-sm mx-auto font-light">
                {t('tracking.orderNotFoundSubtitle')}
              </p>
            </div>

            <div className="p-4 rounded-xl bg-background border border-border/60 text-xs text-text-secondary text-left space-y-1">
              <strong className="text-foreground font-medium block">
                {t('tracking.questionsAboutDevice')}
              </strong>
              <p>{t('tracking.contactShopHelp')}</p>
            </div>

            <button
              onClick={fetchTracking}
              className="px-5 py-2.5 rounded-xl text-xs font-medium text-foreground bg-white/5 hover:bg-white/10 border border-border transition"
            >
              {t('tracking.retry')}
            </button>
          </div>
        )}

        {/* Success Tracking Dashboard */}
        {!loading && tracking && (
          <div className="space-y-6">
            {/* Main Status Card */}
            <div className="p-6 sm:p-8 rounded-3xl bg-card border border-border space-y-6 shadow-2xl relative overflow-hidden">
              {/* Background gradient glow */}
              <div className="absolute top-0 right-0 -mr-20 -mt-20 w-48 h-48 rounded-full bg-primary/10 blur-3xl pointer-events-none"></div>

              {/* Greeting & Device Header */}
              <div className="space-y-1">
                <span className="text-xs text-text-secondary">
                  {t('serviceOrders.colCustomer')}: <strong className="text-foreground font-semibold">{tracking.customerName}</strong>
                </span>
                <h2 className="text-2xl sm:text-3xl font-heading font-bold text-foreground">
                  {tracking.brand} {tracking.model}
                </h2>
              </div>

              {/* Status Hero Badge Card */}
              {(() => {
                const config = getStatusConfig(tracking.status);
                return (
                  <div className={`p-5 rounded-2xl border ${config.bg} ${config.border} space-y-1.5`}>
                    <div className="flex items-center gap-2">
                      <span className={`w-2.5 h-2.5 rounded-full ${config.color} bg-current ${tracking.status === 'EN_PROCESO' ? 'animate-ping' : ''}`}></span>
                      <h3 className={`text-base font-heading font-bold ${config.color}`}>
                        {config.title}
                      </h3>
                    </div>
                    <p className="text-xs text-foreground/85 leading-relaxed">
                      {config.subtitle}
                    </p>
                  </div>
                );
              })()}

              {/* Progress Steps (if not cancelled) */}
              {tracking.status !== 'CANCELADO' && (
                <div className="space-y-2 pt-2">
                  <div className="grid grid-cols-4 gap-2">
                    {stepsList.map((step) => {
                      const currentIdx = getStatusConfig(tracking.status).stepIndex;
                      const isPast = currentIdx >= step.idx;
                      const isCurrent = currentIdx === step.idx;

                      return (
                        <div key={step.idx} className="space-y-1.5">
                          <div
                            className={`h-2 rounded-full transition-all ${
                              isCurrent
                                ? 'bg-primary shadow-md shadow-primary/40'
                                : isPast
                                ? 'bg-primary/50'
                                : 'bg-white/10'
                            }`}
                          />
                          <span
                            className={`text-[10px] block text-center font-medium ${
                              isCurrent
                                ? 'text-primary'
                                : isPast
                                ? 'text-foreground'
                                : 'text-text-secondary/60'
                            }`}
                          >
                            {step.label}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Balance Card */}
              <div className="p-4 rounded-2xl bg-background border border-border/80 flex items-center justify-between">
                <div>
                  <span className="text-[11px] text-text-secondary block">
                    {t('tracking.balanceOnPickup')}
                  </span>
                  <div
                    className={`text-xl font-bold font-mono ${
                      tracking.balanceDue > 0 ? 'text-amber-400' : 'text-emerald-400'
                    }`}
                  >
                    ${tracking.balanceDue.toFixed(2)}
                  </div>
                </div>

                <div className="text-right">
                  {tracking.balanceDue > 0 ? (
                    <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-medium bg-amber-500/10 text-amber-300 border border-amber-500/20">
                      {t('tracking.pendingBalance')}
                    </span>
                  ) : (
                    <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-medium bg-emerald-500/10 text-emerald-300 border border-emerald-500/20">
                      {t('tracking.settledBalance')}
                    </span>
                  )}
                </div>
              </div>

              {/* Public Timeline of Milestones */}
              {tracking.statusHistory && tracking.statusHistory.length > 0 && (
                <div className="space-y-3 pt-2 border-t border-border/50">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-text-secondary">
                    {t('tracking.progressHistory')}
                  </h4>
                  <div className="space-y-2 relative before:absolute before:inset-0 before:left-2 before:w-0.5 before:bg-border/60">
                    {tracking.statusHistory.map((step, idx) => {
                      const dateLocale = language === 'en' ? 'en-US' : 'es-MX';
                      const dateStr = step.timestamp?.toDate
                        ? step.timestamp.toDate().toLocaleDateString(dateLocale, {
                            day: 'numeric',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : '';

                      return (
                        <div key={idx} className="flex items-start gap-3 pl-5 relative text-xs">
                          <div className="absolute left-1 top-1.5 w-2 h-2 rounded-full bg-primary"></div>
                          <div className="flex-1">
                            <span className="font-medium text-foreground">{step.label}</span>
                            {dateStr && (
                              <span className="text-[11px] text-text-secondary block">{dateStr}</span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Refresh Button & Timestamp */}
              <div className="flex items-center justify-between pt-4 border-t border-border/50 text-[11px] text-text-secondary">
                <span>{t('tracking.lastUpdated')} {lastRefreshed.toLocaleTimeString()}</span>
                <button
                  onClick={fetchTracking}
                  className="hover:text-primary transition flex items-center gap-1"
                >
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                  </svg>
                  {t('tracking.refreshButton')}
                </button>
              </div>
            </div>

            {/* Privacy & Security Note */}
            <div className="p-4 rounded-2xl bg-white/5 border border-border/50 text-[11px] text-text-secondary leading-relaxed text-center">
              🔒 <strong>{t('tracking.privacyProtected')}</strong>
            </div>
          </div>
        )}
      </div>

      {/* Public Footer */}
      <footer className="text-center text-xs text-text-secondary/60 py-4">
        {t('tracking.publicFooter')}
      </footer>
    </div>
  );
}
