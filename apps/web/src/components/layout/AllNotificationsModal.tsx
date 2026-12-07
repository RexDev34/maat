"use client";

import { useState, useMemo, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  AppNotification, 
  NotificationType,
  deduplicateNotifications,
  getNotificationsHistory,
  markNotificationAsRead, 
  markAllNotificationsAsRead,
  deleteNotification 
} from '@/lib/notifications';
import { useTranslation } from '@/context/LanguageContext';
import { useAuth } from '@/components/auth/AuthProvider';
import Link from 'next/link';
import { ScrollIndicatorArea } from '@/components/ui/ScrollIndicatorArea';
import { BrowserNotificationPermission } from '@/lib/browser-notifications';

interface AllNotificationsModalProps {
  isOpen: boolean;
  onClose: () => void;
  notifications?: AppNotification[];
  browserPermission?: BrowserNotificationPermission;
  browserNotifsEnabled?: boolean;
  onToggleBrowserNotifications?: () => void;
}

type StatusFilter = 'ALL' | 'UNREAD' | 'READ';
type CategoryFilter = 'ALL' | NotificationType;

export default function AllNotificationsModal({
  isOpen,
  onClose,
  notifications: initialNotifications = [],
  browserPermission,
  browserNotifsEnabled = true,
  onToggleBrowserNotifications,
}: AllNotificationsModalProps) {
  const { t, language } = useTranslation();
  const { user } = useAuth();
  
  const [mounted, setMounted] = useState(false);
  const [notificationsList, setNotificationsList] = useState<AppNotification[]>(initialNotifications);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('ALL');
  const [search, setSearch] = useState('');
  const [isMarkingAll, setIsMarkingAll] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  // One-shot cached fetch of up to 100 notifications merged with dropdown live updates (avoids duplicate onSnapshot)
  useEffect(() => {
    if (!isOpen || !user?.currentBusinessId) return;
    let active = true;

    getNotificationsHistory(user.currentBusinessId, 100)
      .then((hist) => {
        if (!active) return;
        const mergedMap = new Map<string, AppNotification>();
        hist.forEach((n) => {
          if (n.id) mergedMap.set(n.id, n);
        });
        initialNotifications.forEach((n) => {
          if (n.id) mergedMap.set(n.id, n);
        });
        const merged = deduplicateNotifications(
          Array.from(mergedMap.values()).sort(
            (a, b) => Number(new Date(b.createdAt).getTime()) - Number(new Date(a.createdAt).getTime())
          )
        );
        setNotificationsList(merged);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [isOpen, user?.currentBusinessId]);

  // Keep in sync with initialNotifications when modal opens before subscription updates
  useEffect(() => {
    if (initialNotifications.length > 0 && notificationsList.length === 0) {
      setNotificationsList(initialNotifications);
    }
  }, [initialNotifications, notificationsList.length]);

  // Escape key handler and body scroll lock
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = originalOverflow;
    };
  }, [isOpen, onClose]);

  const dateLocale = language === 'en' ? 'en-US' : 'es-MX';
  const unreadCount = useMemo(() => notificationsList.filter(n => !n.isRead).length, [notificationsList]);

  // Filtered list based on search, status, and category
  const filteredNotifications = useMemo(() => {
    return notificationsList.filter(n => {
      // Status filter
      if (statusFilter === 'UNREAD' && n.isRead) return false;
      if (statusFilter === 'READ' && !n.isRead) return false;

      // Category filter
      if (categoryFilter !== 'ALL' && n.type !== categoryFilter) return false;

      // Search query
      if (search.trim()) {
        const q = search.toLowerCase();
        const matchesTitle = n.title?.toLowerCase().includes(q);
        const matchesMessage = n.message?.toLowerCase().includes(q);
        const matchesType = n.type?.toLowerCase().includes(q);
        const matchesMeta = n.metadata ? JSON.stringify(n.metadata).toLowerCase().includes(q) : false;
        if (!matchesTitle && !matchesMessage && !matchesType && !matchesMeta) return false;
      }

      return true;
    });
  }, [notificationsList, statusFilter, categoryFilter, search]);

  // Group notifications chronologically (Hoy, Ayer, Esta semana, Anteriores)
  const groupedNotifications = useMemo(() => {
    const groups: { [key: string]: AppNotification[] } = {};
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    filteredNotifications.forEach(n => {
      const d = new Date(n.createdAt);
      const notifDay = new Date(d.getFullYear(), d.getMonth(), d.getDate());
      const diffDays = Math.round((today.getTime() - notifDay.getTime()) / (1000 * 60 * 60 * 24));

      let groupKey: string;
      if (diffDays === 0) {
        groupKey = t('notifications.today');
      } else if (diffDays === 1) {
        groupKey = t('notifications.yesterday');
      } else if (diffDays < 7) {
        groupKey = t('notifications.thisWeek');
      } else {
        groupKey = t('notifications.earlier');
      }

      if (!groups[groupKey]) {
        groups[groupKey] = [];
      }
      groups[groupKey].push(n);
    });

    return groups;
  }, [filteredNotifications, t]);

  const isChatMessageNotification = (notification: AppNotification) =>
    (notification.eventType || notification.metadata?.eventType) === 'CHAT_NEW_CUSTOMER_MESSAGE';

  const handleMarkAsRead = async (notification: AppNotification) => {
    const id = notification.id;
    if (!id || !user?.currentBusinessId) return;
    setNotificationsList((prev) =>
      prev.map((n) => (n.id === id ? { ...n, isRead: true } : n))
    );
    await markNotificationAsRead(user.currentBusinessId, id, notification);
  };

  const handleMarkAllAsRead = async () => {
    if (!user?.currentBusinessId || unreadCount === 0 || isMarkingAll) return;
    setIsMarkingAll(true);
    setNotificationsList((prev) => prev.map((n) => ({ ...n, isRead: true })));
    try {
      await markAllNotificationsAsRead(user.currentBusinessId);
    } finally {
      setIsMarkingAll(false);
    }
  };

  const handleDeleteNotification = async (e: React.MouseEvent, id?: string) => {
    e.stopPropagation();
    if (!id || !user?.currentBusinessId) return;
    await deleteNotification(user.currentBusinessId, id);
    setNotificationsList(prev => prev.filter(n => n.id !== id));
  };

  const handleResetFilters = () => {
    setStatusFilter('ALL');
    setCategoryFilter('ALL');
    setSearch('');
  };

  const formatTimestamp = (ts: number | string) => {
    const d = new Date(ts);
    const now = new Date();
    const diffMs = now.getTime() - d.getTime();
    const diffMins = Math.floor(diffMs / 60000);

    if (diffMins < 1) return language === 'en' ? 'Just now' : 'Ahora';
    if (diffMins < 60) return language === 'en' ? `${diffMins}m ago` : `Hace ${diffMins} min`;
    const diffHrs = Math.floor(diffMins / 60);
    if (diffHrs < 24) return language === 'en' ? `${diffHrs}h ago` : `Hace ${diffHrs} h`;
    return d.toLocaleDateString(dateLocale, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  };

  const getNotificationIcon = (notification: AppNotification) => {
    if (isChatMessageNotification(notification)) {
      return (
        <div className="w-10 h-10 rounded-xl bg-primary/10 border border-primary/20 text-primary flex items-center justify-center shrink-0 shadow-[0_0_15px_rgba(0,255,194,0.12)]">
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" />
          </svg>
        </div>
      );
    }

    switch (notification.type) {
      case 'SALE':
        return (
          <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0 shadow-[0_0_15px_rgba(16,185,129,0.15)]">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>
        );
      case 'SERVICE_ORDER':
        return (
          <div className="w-10 h-10 rounded-xl bg-blue-500/10 border border-blue-500/20 text-blue-400 flex items-center justify-center shrink-0 shadow-[0_0_15px_rgba(59,130,246,0.15)]">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
            </svg>
          </div>
        );
      case 'LOW_STOCK':
        return (
          <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center shrink-0 shadow-[0_0_15px_rgba(245,158,11,0.15)]">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          </div>
        );
      case 'NEW_CUSTOMER':
        return (
          <div className="w-10 h-10 rounded-xl bg-cyan-500/10 border border-cyan-500/20 text-cyan-400 flex items-center justify-center shrink-0 shadow-[0_0_15px_rgba(6,182,212,0.15)]">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" />
            </svg>
          </div>
        );
      case 'STAFF':
        return (
          <div className="w-10 h-10 rounded-xl bg-purple-500/10 border border-purple-500/20 text-purple-400 flex items-center justify-center shrink-0 shadow-[0_0_15px_rgba(168,85,247,0.15)]">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
            </svg>
          </div>
        );
      case 'SYSTEM':
      default:
        return (
          <div className="w-10 h-10 rounded-xl bg-white/5 border border-white/10 text-text-secondary flex items-center justify-center shrink-0">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
            </svg>
          </div>
        );
    }
  };

  const getTypeBadge = (notification: AppNotification) => {
    if (isChatMessageNotification(notification)) {
      return (
        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold tracking-wider uppercase bg-primary/10 border border-primary/25 text-primary">
          Chat
        </span>
      );
    }

    switch (notification.type) {
      case 'SALE':
        return (
          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold tracking-wider uppercase bg-emerald-500/10 border border-emerald-500/25 text-emerald-400">
            {t('notifications.categorySales')}
          </span>
        );
      case 'SERVICE_ORDER':
        return (
          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold tracking-wider uppercase bg-blue-500/10 border border-blue-500/25 text-blue-400">
            {t('notifications.categoryOrders')}
          </span>
        );
      case 'LOW_STOCK':
        return (
          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold tracking-wider uppercase bg-amber-500/10 border border-amber-500/25 text-amber-400">
            {t('notifications.categoryStock')}
          </span>
        );
      case 'NEW_CUSTOMER':
        return (
          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold tracking-wider uppercase bg-cyan-500/10 border border-cyan-500/25 text-cyan-400">
            {t('notifications.categoryCustomers')}
          </span>
        );
      case 'STAFF':
        return (
          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold tracking-wider uppercase bg-purple-500/10 border border-purple-500/25 text-purple-400">
            Staff
          </span>
        );
      case 'SYSTEM':
      default:
        return (
          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold tracking-wider uppercase bg-white/5 border border-white/10 text-text-secondary">
            {t('notifications.categorySystem')}
          </span>
        );
    }
  };

  const categoryCounts = useMemo(() => {
    const counts: { [key: string]: number } = {
      ALL: notificationsList.length,
      SALE: 0,
      SERVICE_ORDER: 0,
      LOW_STOCK: 0,
      NEW_CUSTOMER: 0,
      SYSTEM: 0
    };
    notificationsList.forEach(n => {
      if (counts[n.type] !== undefined) {
        counts[n.type]++;
      } else {
        counts.SYSTEM++;
      }
    });
    return counts;
  }, [notificationsList]);

  if (!mounted) return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-3 sm:p-6 md:p-8">
          {/* Backdrop with enhanced blur */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/85 backdrop-blur-xl"
          />

          {/* Redesigned Notification Center Dialog */}
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 16 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="relative w-full max-w-4xl max-h-[90dvh] bg-[#0A0D14] border border-white/10 rounded-3xl shadow-[0_24px_80px_rgba(0,0,0,0.9)] flex flex-col overflow-hidden z-10"
          >
            {/* Specular Top Glow Line */}
            <div className="absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-primary/40 to-transparent pointer-events-none" />

            {/* Header */}
            <div className="px-4 py-4 sm:px-6 sm:py-5 border-b border-white/10 bg-white/[0.02] flex items-start justify-between gap-2.5 sm:gap-4 shrink-0">
              <div className="flex items-start gap-2.5 sm:gap-3.5 min-w-0 flex-1">
                <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl sm:rounded-2xl bg-primary/10 border border-primary/25 text-primary flex items-center justify-center shrink-0 shadow-[0_0_20px_rgba(0,255,194,0.15)] mt-0.5">
                  <svg className="w-4 h-4 sm:w-5 sm:h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
                  </svg>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5 sm:gap-2.5">
                    <h2 className="text-base sm:text-xl font-heading font-bold text-foreground tracking-tight leading-tight">
                      {t('notifications.allTitle')}
                    </h2>
                    {unreadCount > 0 ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] sm:text-xs font-semibold rounded-full bg-primary/15 border border-primary/30 text-primary whitespace-nowrap shrink-0">
                        <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse shrink-0" />
                        {unreadCount} {t('notifications.filterUnread').toLowerCase()}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] sm:text-xs font-medium rounded-full bg-white/5 border border-white/10 text-text-secondary whitespace-nowrap shrink-0">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                        {t('notifications.upToDate')}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] sm:text-xs text-text-secondary mt-1 font-light leading-snug">
                    {t('notifications.allSubtitle')}
                  </p>
                </div>
              </div>

              {/* Actions */}
              <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
                {browserPermission && browserPermission !== 'unsupported' && onToggleBrowserNotifications && (
                  <button
                    type="button"
                    onClick={browserPermission === 'denied' ? undefined : onToggleBrowserNotifications}
                    disabled={browserPermission === 'denied'}
                    title={
                      browserPermission === 'denied'
                        ? (language === 'en'
                          ? 'Blocked in browser site settings'
                          : 'Bloqueadas en la configuración del navegador')
                        : browserPermission === 'default'
                          ? (language === 'en' ? 'Enable browser alerts' : 'Activar alertas en navegador')
                          : browserNotifsEnabled
                            ? (language === 'en' ? 'Mute browser alerts' : 'Silenciar alertas en navegador')
                            : (language === 'en' ? 'Enable browser alerts' : 'Activar alertas en navegador')
                    }
                    className={`h-9 px-2.5 sm:px-3 rounded-xl text-[11px] sm:text-xs font-semibold border transition flex items-center justify-center gap-1.5 whitespace-nowrap ${
                      browserPermission === 'denied'
                        ? 'bg-amber-500/10 border-amber-500/30 text-amber-300 opacity-80 cursor-not-allowed'
                        : browserPermission === 'granted' && browserNotifsEnabled
                          ? 'bg-primary/10 hover:bg-primary/20 border-primary text-primary cursor-pointer'
                          : browserPermission === 'granted'
                            ? 'bg-card hover:bg-white/10 border-border text-text-secondary hover:text-foreground cursor-pointer'
                            : 'bg-primary/10 hover:bg-primary/20 border-primary/35 text-primary cursor-pointer'
                    }`}
                  >
                    <svg className="w-3.5 h-3.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
                    </svg>
                    <span className="hidden md:inline">
                      {browserPermission === 'denied'
                        ? (language === 'en' ? 'Blocked' : 'Bloqueadas')
                        : browserPermission === 'default'
                          ? (language === 'en' ? 'Enable alerts' : 'Activar alertas')
                          : browserNotifsEnabled
                            ? (language === 'en' ? 'Alerts active' : 'Alertas activas')
                            : (language === 'en' ? 'Muted' : 'Silenciadas')}
                    </span>
                  </button>
                )}

                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={handleMarkAllAsRead}
                    disabled={isMarkingAll}
                    title={t('notifications.markAllRead')}
                    className="h-9 px-2.5 sm:px-3.5 rounded-xl text-[11px] sm:text-xs font-semibold text-primary hover:text-black bg-primary/10 hover:bg-primary border border-primary/25 hover:border-primary transition-all duration-200 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    <svg className="w-3.5 h-3.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                    </svg>
                    <span className="hidden sm:inline">{t('notifications.markAllRead')}</span>
                  </button>
                )}
                
                <button
                  type="button"
                  onClick={onClose}
                  title="Cerrar (Esc)"
                  aria-label="Cerrar modal"
                  className="w-9 h-9 rounded-xl text-text-secondary hover:text-foreground bg-white/5 hover:bg-white/10 border border-white/10 transition-colors flex items-center justify-center cursor-pointer shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            </div>

            {/* Subheader Toolbar: Search + Status Segmented Control */}
            <div className="px-4 py-3 sm:px-6 sm:py-4 border-b border-white/5 bg-white/[0.01] flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 sm:gap-3 shrink-0">
              {/* Status Tabs */}
              <div className="flex items-center gap-2 overflow-x-auto pb-0.5 sm:pb-0 w-full sm:w-auto">
                {([
                  { id: 'ALL', label: t('notifications.filterAll'), count: notificationsList.length },
                  { id: 'UNREAD', label: t('notifications.filterUnread'), count: unreadCount },
                  { id: 'READ', label: t('notifications.filterRead'), count: notificationsList.length - unreadCount },
                ] as const).map((tab) => {
                  const isActive = statusFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setStatusFilter(tab.id)}
                      className={`flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm whitespace-nowrap shrink-0 transition border cursor-pointer ${
                        isActive
                          ? 'bg-primary/10 border-primary text-primary font-medium shadow-sm shadow-primary/10'
                          : 'bg-card border-border text-text-secondary hover:text-foreground hover:border-border/80'
                      }`}
                    >
                      <span>{tab.label}</span>
                      <span
                        className={`text-xs px-2 py-0.5 rounded-full ${
                          isActive ? 'bg-primary text-black font-semibold' : 'bg-white/5 text-text-secondary'
                        }`}
                      >
                        {tab.count}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Search Bar */}
              <div className="relative flex-1 sm:max-w-xs">
                <input
                  ref={searchInputRef}
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t('notifications.searchPlaceholder')}
                  className="w-full pl-9 pr-8 py-2 bg-black/50 border border-white/10 rounded-xl text-xs text-foreground placeholder:text-text-secondary/50 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all"
                />
                <svg
                  className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-text-secondary pointer-events-none"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    aria-label="Limpiar búsqueda"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-text-secondary hover:text-foreground p-0.5 cursor-pointer"
                  >
                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                )}
              </div>
            </div>

            {/* Category Filter Pills with subtle horizontal scroll cue */}
            <ScrollIndicatorArea
              direction="horizontal"
              className="border-b border-white/5 bg-black/20 shrink-0"
              contentClassName="px-4 sm:px-6 py-2.5 flex items-center gap-2"
              fadeFromClass="from-[#0A0D14]/90"
            >
              {([
                { id: 'ALL', label: t('notifications.categoryAll'), count: categoryCounts.ALL, dotClass: '' },
                { id: 'SALE', label: t('notifications.categorySales'), count: categoryCounts.SALE || 0, dotClass: 'bg-emerald-400' },
                { id: 'SERVICE_ORDER', label: t('notifications.categoryOrders'), count: categoryCounts.SERVICE_ORDER || 0, dotClass: 'bg-blue-400' },
                { id: 'LOW_STOCK', label: t('notifications.categoryStock'), count: categoryCounts.LOW_STOCK || 0, dotClass: 'bg-amber-400' },
                { id: 'NEW_CUSTOMER', label: t('notifications.categoryCustomers'), count: categoryCounts.NEW_CUSTOMER || 0, dotClass: 'bg-cyan-400' },
              ] as const).map((cat) => {
                const isActive = categoryFilter === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategoryFilter(cat.id)}
                    className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm whitespace-nowrap shrink-0 transition border cursor-pointer ${
                      isActive
                        ? 'bg-primary/10 border-primary text-primary font-medium shadow-sm shadow-primary/10'
                        : 'bg-card border-border text-text-secondary hover:text-foreground hover:border-border/80'
                    }`}
                  >
                    {cat.dotClass && <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${cat.dotClass}`} />}
                    <span>{cat.label}</span>
                    <span
                      className={`text-xs px-2 py-0.5 rounded-full ${
                        isActive ? 'bg-primary text-black font-semibold' : 'bg-white/5 text-text-secondary'
                      }`}
                    >
                      {cat.count}
                    </span>
                  </button>
                );
              })}
            </ScrollIndicatorArea>

            {/* Notifications Timeline List with subtle vertical scroll cue */}
            <ScrollIndicatorArea
              direction="vertical"
              className="flex-1 min-h-0"
              contentClassName="p-4 sm:p-6 space-y-6"
              fadeFromClass="from-[#0A0D14]/90"
            >
              {filteredNotifications.length === 0 ? (
                <div className="py-20 text-center text-text-secondary flex flex-col items-center justify-center">
                  <div className="w-16 h-16 rounded-3xl bg-white/[0.03] border border-white/10 flex items-center justify-center text-text-secondary mb-4 shadow-inner">
                    <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4" />
                    </svg>
                  </div>
                  <h3 className="text-base font-semibold text-foreground mb-1">
                    {t('notifications.noNotificationsFound')}
                  </h3>
                  <p className="text-xs text-text-secondary/70 max-w-sm mb-5">
                    {search || statusFilter !== 'ALL' || categoryFilter !== 'ALL'
                      ? 'Prueba modificando los filtros o el término de búsqueda.'
                      : t('notifications.empty')}
                  </p>
                  {(search || statusFilter !== 'ALL' || categoryFilter !== 'ALL') && (
                    <button
                      type="button"
                      onClick={handleResetFilters}
                      className="px-4 py-2 rounded-xl text-xs font-semibold bg-white/5 hover:bg-white/10 border border-white/10 text-primary transition-all cursor-pointer"
                    >
                      {t('notifications.clearFilters')}
                    </button>
                  )}
                </div>
              ) : (
                Object.entries(groupedNotifications).map(([groupTitle, items]) => (
                  <div key={groupTitle} className="space-y-3">
                    {/* Sticky Date Divider */}
                    <div className="sticky top-0 z-10 flex items-center gap-3 py-1 bg-[#0A0D14]/90 backdrop-blur-md">
                      <span className="text-xs font-bold tracking-wider uppercase text-text-secondary/80">
                        {groupTitle}
                      </span>
                      <div className="h-[1px] flex-1 bg-white/10" />
                      <span className="text-[11px] font-mono text-text-secondary/50">
                        {items.length}
                      </span>
                    </div>

                    {/* Notification Cards in Group */}
                    <div className="space-y-2.5">
                      {items.map((notification) => {
                        const isUnread = !notification.isRead;
                        return (
                          <div
                            key={notification.id}
                            className={`group relative rounded-2xl border p-4 sm:p-5 transition-all duration-200 ${
                              isUnread
                                ? 'bg-gradient-to-r from-primary/[0.08] via-primary/[0.03] to-transparent border-primary/30 shadow-[0_4px_20px_rgba(0,255,194,0.05)]'
                                : 'bg-white/[0.02] border-white/5 hover:border-white/15 hover:bg-white/[0.04]'
                            }`}
                          >
                            {/* Unread Left Neon Accent Dot */}
                            {isUnread && (
                              <div className="absolute left-2 top-1/2 -translate-y-1/2 w-1.5 h-1.5 rounded-full bg-primary shadow-[0_0_8px_rgba(0,255,194,0.8)]" />
                            )}

                            <div className="flex items-start gap-3.5 pl-2">
                              {getNotificationIcon(notification)}

                              <div className="flex-1 min-w-0">
                                {/* Top Row: Badge, Title, Time, Quick Delete */}
                                <div className="flex items-start justify-between gap-3 mb-1.5">
                                  <div className="flex flex-wrap items-center gap-2">
                                    {getTypeBadge(notification)}
                                    {isUnread && Number(notification.metadata?.unreadMessages) > 1 && (
                                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-primary/20 border border-primary/30 text-primary">
                                        {notification.metadata.unreadMessages} {language === 'en' ? 'new' : 'nuevos'}
                                      </span>
                                    )}
                                    <h4 className={`text-sm font-semibold tracking-tight ${isUnread ? 'text-foreground' : 'text-foreground/90'}`}>
                                      {notification.title}
                                    </h4>
                                  </div>

                                  <div className="flex items-center gap-2 shrink-0">
                                    <span className="text-[11px] text-text-secondary/70 whitespace-nowrap">
                                      {formatTimestamp(notification.createdAt)}
                                    </span>
                                    
                                    {/* Action buttons on card */}
                                    <button
                                      type="button"
                                      onClick={(e) => handleDeleteNotification(e, notification.id)}
                                      title={t('notifications.deleteNotification')}
                                      aria-label={t('notifications.deleteNotification')}
                                      className="opacity-70 sm:opacity-0 sm:group-hover:opacity-100 p-1 rounded-lg text-text-secondary hover:text-red-400 hover:bg-red-500/10 transition-all cursor-pointer"
                                    >
                                      <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                      </svg>
                                    </button>
                                  </div>
                                </div>

                                {/* Body Message */}
                                <p className="text-xs sm:text-sm text-text-secondary font-light leading-relaxed mb-3">
                                  {notification.message}
                                </p>

                                {/* Bottom Row: Link Button and Read Action */}
                                <div className="flex items-center justify-between gap-4 pt-1 border-t border-white/5">
                                  {notification.link ? (
                                    <Link
                                      href={notification.link}
                                      onClick={() => {
                                        if (isUnread && notification.id) {
                                          void handleMarkAsRead(notification);
                                        }
                                        onClose();
                                      }}
                                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline group/link"
                                    >
                                      <span>{t('notifications.viewDetails')}</span>
                                      <svg className="w-3.5 h-3.5 group-hover/link:translate-x-0.5 transition-transform" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" />
                                      </svg>
                                    </Link>
                                  ) : (
                                    <div />
                                  )}

                                  {isUnread && (
                                    <button
                                      type="button"
                                      onClick={() => handleMarkAsRead(notification)}
                                      className="inline-flex items-center gap-1 text-xs font-medium text-text-secondary hover:text-primary transition-colors cursor-pointer"
                                    >
                                      <svg className="w-3.5 h-3.5 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                                      </svg>
                                      <span>{t('notifications.markAsRead')}</span>
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </ScrollIndicatorArea>

            {/* Footer Bar */}
            <div className="px-4 sm:px-6 py-3 border-t border-white/10 bg-white/[0.02] flex items-center justify-between text-xs text-text-secondary font-light shrink-0">
              <div>
                <span>{filteredNotifications.length}</span> / <span>{notificationsList.length}</span> notificaciones
              </div>

              <div className="flex items-center gap-3">
                <span className="hidden sm:inline-block text-[11px] text-text-secondary/60">
                  {t('notifications.pressEscToClose')}
                </span>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-foreground font-medium text-xs transition-colors cursor-pointer"
                >
                  {t('common.close')}
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
}
