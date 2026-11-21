"use client";

import { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { AppNotification, markNotificationAsRead, markAllNotificationsAsRead } from '@/lib/notifications';
import { useTranslation } from '@/context/LanguageContext';
import { useAuth } from '@/components/auth/AuthProvider';
import Link from 'next/link';

interface AllNotificationsModalProps {
  isOpen: boolean;
  onClose: () => void;
  notifications: AppNotification[];
}

export default function AllNotificationsModal({
  isOpen,
  onClose,
  notifications
}: AllNotificationsModalProps) {
  const { t, language } = useTranslation();
  const { user } = useAuth();
  const [filter, setFilter] = useState<'ALL' | 'UNREAD' | 'READ'>('ALL');
  const [search, setSearch] = useState('');

  const dateLocale = language === 'en' ? 'en-US' : 'es-MX';

  const unreadCount = notifications.filter(n => !n.isRead).length;

  const filteredNotifications = useMemo(() => {
    return notifications.filter(n => {
      if (filter === 'UNREAD' && n.isRead) return false;
      if (filter === 'READ' && !n.isRead) return false;

      if (search.trim()) {
        const q = search.toLowerCase();
        const matchesTitle = n.title?.toLowerCase().includes(q);
        const matchesMessage = n.message?.toLowerCase().includes(q);
        if (!matchesTitle && !matchesMessage) return false;
      }

      return true;
    });
  }, [notifications, filter, search]);

  const handleMarkAsRead = async (id: string) => {
    if (user?.currentBusinessId) {
      await markNotificationAsRead(user.currentBusinessId, id);
    }
  };

  const handleMarkAllAsRead = async () => {
    if (user?.currentBusinessId && unreadCount > 0) {
      await markAllNotificationsAsRead(user.currentBusinessId);
    }
  };

  const formatTimestamp = (ts: number | string) => {
    const d = new Date(ts);
    return d.toLocaleString(dateLocale, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  const getNotificationIcon = (type: string) => {
    switch (type) {
      case 'SALE':
        return (
          <div className="w-10 h-10 rounded-xl bg-primary/10 border border-primary/20 text-primary flex items-center justify-center shrink-0">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>
        );
      case 'LOW_STOCK':
        return (
          <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center shrink-0">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          </div>
        );
      case 'NEW_CUSTOMER':
        return (
          <div className="w-10 h-10 rounded-xl bg-blue-500/10 border border-blue-500/20 text-blue-400 flex items-center justify-center shrink-0">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" />
            </svg>
          </div>
        );
      default:
        return (
          <div className="w-10 h-10 rounded-xl bg-white/5 border border-white/10 text-text-secondary flex items-center justify-center shrink-0">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
            </svg>
          </div>
        );
    }
  };

  const getTypeBadge = (type: string) => {
    switch (type) {
      case 'SALE':
        return (
          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold tracking-wider uppercase bg-primary/10 border border-primary/20 text-primary">
            {language === 'en' ? 'Sale' : 'Venta'}
          </span>
        );
      case 'LOW_STOCK':
        return (
          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold tracking-wider uppercase bg-amber-500/10 border border-amber-500/20 text-amber-400">
            {language === 'en' ? 'Stock Alert' : 'Alerta Stock'}
          </span>
        );
      case 'NEW_CUSTOMER':
        return (
          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold tracking-wider uppercase bg-blue-500/10 border border-blue-500/20 text-blue-400">
            {language === 'en' ? 'Customer' : 'Cliente'}
          </span>
        );
      default:
        return (
          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold tracking-wider uppercase bg-white/5 border border-white/10 text-text-secondary">
            {type}
          </span>
        );
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/80 backdrop-blur-md"
          />

          {/* Modal Card */}
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 15 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 15 }}
            transition={{ duration: 0.2 }}
            className="relative w-full max-w-2xl max-h-[85vh] bg-[#0C1017] border border-white/10 rounded-3xl shadow-[0_24px_70px_rgba(0,0,0,0.85)] flex flex-col overflow-hidden"
          >
            {/* Header */}
            <div className="p-6 border-b border-white/10 bg-white/[0.02] flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-primary/10 border border-primary/20 text-primary flex items-center justify-center">
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
                  </svg>
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-xl font-heading font-bold text-foreground">
                      {t('notifications.allTitle')}
                    </h2>
                    {unreadCount > 0 && (
                      <span className="px-2 py-0.5 text-xs font-semibold rounded-full bg-primary/15 border border-primary/30 text-primary">
                        {unreadCount} {t('notifications.filterUnread').toLowerCase()}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-text-secondary mt-0.5">
                    {t('notifications.allSubtitle')}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {unreadCount > 0 && (
                  <button
                    onClick={handleMarkAllAsRead}
                    className="min-w-[125px] px-3 py-1.5 rounded-xl text-xs font-medium text-primary hover:bg-primary/10 border border-primary/20 transition-all text-center flex items-center justify-center shrink-0"
                  >
                    {t('notifications.markAllRead')}
                  </button>
                )}
                <button
                  onClick={onClose}
                  className="p-2 rounded-xl text-text-secondary hover:text-foreground hover:bg-white/5 transition-colors shrink-0"
                >
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            </div>

            {/* Filter Bar & Search */}
            <div className="p-4 border-b border-white/5 bg-white/[0.01] flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="flex items-center gap-1.5 w-full sm:w-auto">
                <button
                  onClick={() => setFilter('ALL')}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all border ${
                    filter === 'ALL'
                      ? 'bg-primary/15 border-primary text-primary shadow-sm shadow-primary/10'
                      : 'bg-white/5 border-white/10 text-text-secondary hover:text-foreground'
                  }`}
                >
                  {t('notifications.filterAll')} ({notifications.length})
                </button>
                <button
                  onClick={() => setFilter('UNREAD')}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all border ${
                    filter === 'UNREAD'
                      ? 'bg-primary/15 border-primary text-primary shadow-sm shadow-primary/10'
                      : 'bg-white/5 border-white/10 text-text-secondary hover:text-foreground'
                  }`}
                >
                  {t('notifications.filterUnread')} ({unreadCount})
                </button>
                <button
                  onClick={() => setFilter('READ')}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all border ${
                    filter === 'READ'
                      ? 'bg-primary/15 border-primary text-primary shadow-sm shadow-primary/10'
                      : 'bg-white/5 border-white/10 text-text-secondary hover:text-foreground'
                  }`}
                >
                  {t('notifications.filterRead')} ({notifications.length - unreadCount})
                </button>
              </div>

              <div className="relative w-full sm:w-64">
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t('common.search')}
                  className="w-full pl-9 pr-3.5 py-1.5 bg-black/40 border border-white/10 rounded-xl text-xs text-foreground placeholder:text-text-secondary/50 focus:outline-none focus:border-primary transition"
                />
                <svg
                  className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-text-secondary"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
              </div>
            </div>

            {/* List */}
            <div className="flex-1 overflow-y-auto p-4 space-y-2.5 custom-scrollbar">
              {filteredNotifications.length === 0 ? (
                <div className="py-16 text-center text-text-secondary flex flex-col items-center">
                  <div className="w-12 h-12 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center text-text-secondary mb-3">
                    <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4" />
                    </svg>
                  </div>
                  <p className="text-sm font-medium">{t('notifications.noNotificationsFound')}</p>
                </div>
              ) : (
                filteredNotifications.map((notification) => (
                  <div
                    key={notification.id}
                    className={`p-4 rounded-2xl border transition-all ${
                      !notification.isRead
                        ? 'bg-gradient-to-r from-primary/10 to-transparent border-primary/30 shadow-sm'
                        : 'bg-white/[0.02] border-white/5 hover:border-white/15 hover:bg-white/[0.04]'
                    }`}
                  >
                    <div className="flex items-start gap-3.5">
                      {getNotificationIcon(notification.type)}
                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                          <div className="flex items-center gap-2">
                            {getTypeBadge(notification.type)}
                            <h4 className={`text-sm font-semibold truncate ${!notification.isRead ? 'text-foreground' : 'text-text-secondary'}`}>
                              {notification.title}
                            </h4>
                          </div>
                          <span className="text-xs font-mono text-text-secondary">
                            {formatTimestamp(notification.createdAt)}
                          </span>
                        </div>

                        <p className="text-xs text-text-secondary leading-relaxed mb-2">
                          {notification.message}
                        </p>

                        <div className="flex items-center justify-between gap-4 pt-1">
                          {notification.link ? (
                            <Link
                              href={notification.link}
                              onClick={onClose}
                              className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:text-primary/80 transition-colors"
                            >
                              <span>{t('notifications.viewDetails')}</span>
                              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" />
                              </svg>
                            </Link>
                          ) : (
                            <div />
                          )}

                          {!notification.isRead && (
                            <button
                              onClick={() => handleMarkAsRead(notification.id!)}
                              className="text-[11px] font-medium text-primary hover:underline"
                            >
                              {t('common.done')}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
