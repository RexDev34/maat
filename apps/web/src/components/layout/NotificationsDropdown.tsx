"use client";

import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuth } from '@/components/auth/AuthProvider';
import { AppNotification, subscribeToNotifications, markNotificationAsRead, markAllNotificationsAsRead } from '@/lib/notifications';
import Link from 'next/link';
import { useTranslation } from '@/context/LanguageContext';
import AllNotificationsModal from './AllNotificationsModal';

export default function NotificationsDropdown() {
  const { user } = useAuth();
  const { t, language } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [dropdownPos, setDropdownPos] = useState({ top: 0, right: 0 });

  useEffect(() => {
    if (!user?.currentBusinessId) return;
    const unsubscribe = subscribeToNotifications(user.currentBusinessId, (notifs) => {
      setNotifications(notifs);
    }, 15);
    return () => unsubscribe();
  }, [user?.currentBusinessId]);

  useEffect(() => {
    if (isOpen && dropdownRef.current) {
      const rect = dropdownRef.current.getBoundingClientRect();
      setDropdownPos({
        top: rect.bottom + 8,
        right: Math.max(16, window.innerWidth - rect.right)
      });
    }
  }, [isOpen]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        dropdownRef.current && !dropdownRef.current.contains(target) &&
        (!menuRef.current || !menuRef.current.contains(target))
      ) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const unreadCount = notifications.filter(n => !n.isRead).length;

  const handleMarkAsRead = async (e: React.MouseEvent, id: string) => {
    e.preventDefault();
    e.stopPropagation();
    if (user?.currentBusinessId) {
      await markNotificationAsRead(user.currentBusinessId, id);
    }
  };

  const handleMarkAllAsRead = async () => {
    if (user?.currentBusinessId && unreadCount > 0) {
      await markAllNotificationsAsRead(user.currentBusinessId);
    }
  };

  const getNotificationIcon = (type: string) => {
    switch (type) {
      case 'SALE':
        return (
          <div className="w-8 h-8 rounded-xl bg-primary/10 border border-primary/20 text-primary flex items-center justify-center shrink-0">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>
        );
      case 'LOW_STOCK':
        return (
          <div className="w-8 h-8 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center shrink-0">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          </div>
        );
      case 'NEW_CUSTOMER':
        return (
          <div className="w-8 h-8 rounded-xl bg-blue-500/10 border border-blue-500/20 text-blue-400 flex items-center justify-center shrink-0">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" />
            </svg>
          </div>
        );
      default:
        return (
          <div className="w-8 h-8 rounded-xl bg-white/5 border border-white/10 text-text-secondary flex items-center justify-center shrink-0">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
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
          <span className="px-2 py-0.5 rounded-full text-[9px] font-semibold tracking-wider uppercase bg-primary/10 border border-primary/20 text-primary">
            {language === 'en' ? 'Sale' : 'Venta'}
          </span>
        );
      case 'LOW_STOCK':
        return (
          <span className="px-2 py-0.5 rounded-full text-[9px] font-semibold tracking-wider uppercase bg-amber-500/10 border border-amber-500/20 text-amber-400">
            {language === 'en' ? 'Stock' : 'Stock'}
          </span>
        );
      case 'NEW_CUSTOMER':
        return (
          <span className="px-2 py-0.5 rounded-full text-[9px] font-semibold tracking-wider uppercase bg-blue-500/10 border border-blue-500/20 text-blue-400">
            {language === 'en' ? 'Client' : 'Cliente'}
          </span>
        );
      default:
        return null;
    }
  };

  const dateLocale = language === 'en' ? 'en-US' : 'es-MX';

  const formatTime = (ts: number | string) => {
    const d = new Date(ts);
    const now = new Date();
    const diffMs = now.getTime() - d.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    
    if (diffMins < 1) return language === 'en' ? 'Just now' : 'Ahora';
    if (diffMins < 60) return language === 'en' ? `${diffMins}m ago` : `${diffMins}m`;
    const diffHrs = Math.floor(diffMins / 60);
    if (diffHrs < 24) return language === 'en' ? `${diffHrs}h ago` : `${diffHrs}h`;
    return d.toLocaleDateString(dateLocale, { month: 'short', day: 'numeric' });
  };

  return (
    <div className="relative" ref={dropdownRef}>
      <button 
        onClick={() => setIsOpen(!isOpen)}
        className="relative p-2 text-text-secondary hover:text-foreground transition-all hover:bg-white/5 rounded-xl border border-transparent hover:border-white/10 active:scale-95"
        aria-label={t('notifications.title')}
      >
        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
        </svg>
        {unreadCount > 0 && (
          <span className="absolute top-1 right-1 flex h-2.5 w-2.5">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-75"></span>
            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-primary shadow-[0_0_8px_rgba(0,255,194,0.8)]"></span>
          </span>
        )}
      </button>

      {typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {isOpen && (
            <motion.div 
              ref={menuRef}
              initial={{ opacity: 0, y: 10, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.96 }}
              transition={{ duration: 0.18 }}
              style={{ position: 'fixed', top: dropdownPos.top, right: dropdownPos.right }}
              className="bg-[#0C1017]/95 backdrop-blur-2xl border border-white/15 w-[340px] sm:w-[400px] rounded-3xl z-[100] overflow-hidden flex flex-col shadow-[0_20px_60px_rgba(0,0,0,0.85)]"
            >
              {/* Header */}
              <div className="p-4 border-b border-white/10 flex items-center justify-between bg-white/[0.03]">
                <div className="flex items-center gap-2">
                  <h3 className="font-heading font-semibold text-foreground text-sm">{t('notifications.title')}</h3>
                  {unreadCount > 0 && (
                    <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-primary/20 text-primary border border-primary/30">
                      {unreadCount}
                    </span>
                  )}
                </div>
                {unreadCount > 0 && (
                  <button 
                    onClick={handleMarkAllAsRead} 
                    className="text-xs text-primary hover:text-primary/80 font-medium transition-colors"
                  >
                    {t('notifications.markAllRead')}
                  </button>
                )}
              </div>

              {/* Items List */}
              <div className="max-h-[360px] overflow-y-auto custom-scrollbar p-2 space-y-1.5">
                {notifications.length === 0 ? (
                  <div className="py-12 px-6 text-center text-text-secondary text-sm flex flex-col items-center">
                    <div className="w-10 h-10 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center text-text-secondary/50 mb-2">
                      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
                      </svg>
                    </div>
                    {t('notifications.empty')}
                  </div>
                ) : (
                  notifications.slice(0, 6).map(notification => (
                    <div 
                      key={notification.id} 
                      className={`relative p-3 rounded-2xl border transition-all ${
                        !notification.isRead 
                          ? 'bg-gradient-to-r from-primary/10 to-transparent border-primary/20 shadow-sm' 
                          : 'bg-white/[0.02] border-white/5 hover:border-white/15 hover:bg-white/[0.04]'
                      }`}
                    >
                      <div className="flex gap-3 items-start">
                        {getNotificationIcon(notification.type)}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-1.5 mb-1">
                            <div className="flex items-center gap-1.5 min-w-0">
                              {getTypeBadge(notification.type)}
                              <p className={`text-xs font-semibold truncate ${!notification.isRead ? 'text-foreground' : 'text-text-secondary'}`}>
                                {notification.title}
                              </p>
                            </div>
                            <span className="text-[10px] font-mono text-text-secondary shrink-0">
                              {formatTime(notification.createdAt)}
                            </span>
                          </div>

                          <p className="text-[11px] text-text-secondary line-clamp-2 leading-relaxed">
                            {notification.message}
                          </p>
                          
                          <div className="flex items-center justify-between mt-2 pt-1 border-t border-white/5">
                            {notification.link ? (
                              <Link 
                                href={notification.link} 
                                onClick={() => setIsOpen(false)} 
                                className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:text-primary/80 transition-colors"
                              >
                                <span>{t('notifications.viewDetails')}</span>
                                <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                                </svg>
                              </Link>
                            ) : (
                              <div />
                            )}

                            {!notification.isRead && (
                              <button 
                                onClick={(e) => handleMarkAsRead(e, notification.id!)}
                                className="text-[10px] font-semibold text-text-secondary hover:text-primary transition-colors flex items-center gap-1"
                              >
                                <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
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

              {/* Foot of Dialog: Ver todas las notificaciones */}
              <div className="p-3 border-t border-white/10 bg-white/[0.02]">
                <button
                  type="button"
                  onClick={() => {
                    setIsOpen(false);
                    setIsModalOpen(true);
                  }}
                  className="w-full py-2.5 px-4 rounded-2xl text-xs font-semibold text-primary hover:text-black bg-primary/10 hover:bg-primary border border-primary/25 hover:border-primary transition-all duration-200 flex items-center justify-center gap-2 shadow-sm"
                >
                  <span>{t('notifications.viewAllNotifications')}</span>
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" />
                  </svg>
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body
      )}

      {/* Full Notifications History Modal */}
      <AllNotificationsModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        notifications={notifications}
      />
    </div>
  );
}
