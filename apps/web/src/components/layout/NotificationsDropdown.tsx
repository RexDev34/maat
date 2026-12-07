"use client";

import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuth } from '@/components/auth/AuthProvider';
import { AppNotification, subscribeToNotifications, markNotificationAsRead, markAllNotificationsAsRead } from '@/lib/notifications';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslation } from '@/context/LanguageContext';
import {
  BrowserNotificationPermission,
  getBrowserNotificationPermission,
  getBrowserNotificationsEnabledPref,
  getBrowserNotifPromptDismissed,
  registerNotificationServiceWorker,
  requestBrowserNotificationPermission,
  setBrowserNotificationsEnabledPref,
  setBrowserNotifPromptDismissed,
  showBrowserNotification,
  syncWebPushTokenIfConfigured,
} from '@/lib/browser-notifications';
import AllNotificationsModal from './AllNotificationsModal';
import { ScrollIndicatorArea } from '@/components/ui/ScrollIndicatorArea';

export default function NotificationsDropdown() {
  const { user } = useAuth();
  const { t, language } = useTranslation();
  const router = useRouter();
  const routerRef = useRef(router);
  routerRef.current = router;

  const [mounted, setMounted] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [browserPermission, setBrowserPermission] =
    useState<BrowserNotificationPermission>('unsupported');
  const [browserNotifsEnabled, setBrowserNotifsEnabled] = useState(true);
  const [showEnablePrompt, setShowEnablePrompt] = useState(false);
  const [requestingPermission, setRequestingPermission] = useState(false);

  const dropdownRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const initializedSnapshotRef = useRef(false);
  const seenNotificationsRef = useRef<Map<string, { ts: number; isRead: boolean }>>(new Map());
  const [dropdownStyle, setDropdownStyle] = useState<React.CSSProperties>({
    position: 'fixed',
    top: 72,
    right: 16,
  });

  useEffect(() => {
    setMounted(true);
    const perm = getBrowserNotificationPermission();
    const enabledPref = getBrowserNotificationsEnabledPref();
    setBrowserPermission(perm);
    setBrowserNotifsEnabled(enabledPref);

    if (perm === 'granted') {
      void registerNotificationServiceWorker();
    } else if (perm === 'default' && !getBrowserNotifPromptDismissed()) {
      setShowEnablePrompt(true);
    }
  }, []);

  useEffect(() => {
    if (browserPermission === 'granted' && user?.currentBusinessId) {
      void syncWebPushTokenIfConfigured(user.currentBusinessId);
    }
  }, [browserPermission, user?.currentBusinessId]);

  useEffect(() => {
    if (!user?.currentBusinessId) return;
    const businessId = user.currentBusinessId;
    initializedSnapshotRef.current = false;
    seenNotificationsRef.current.clear();

    let unsubscribe: (() => void) | null = null;
    let hidePauseTimer: ReturnType<typeof setTimeout> | null = null;

    const startListener = () => {
      if (unsubscribe) return;
      unsubscribe = subscribeToNotifications(
        businessId,
        (notifs) => {
          setNotifications(notifs);

          if (!initializedSnapshotRef.current) {
            notifs.forEach((n) => {
              if (n.id) {
                const ts = Number(new Date(n.updatedAt || n.createdAt).getTime()) || 0;
                seenNotificationsRef.current.set(n.id, { ts, isRead: Boolean(n.isRead) });
              }
            });
            initializedSnapshotRef.current = true;
            return;
          }

          for (const n of notifs) {
            if (!n.id) continue;
            const ts = Number(new Date(n.updatedAt || n.createdAt).getTime()) || 0;
            const prev = seenNotificationsRef.current.get(n.id);
            const isNewOrUpdatedUnread =
              !n.isRead && (!prev || ts > prev.ts || prev.isRead);

            seenNotificationsRef.current.set(n.id, {
              ts: Math.max(prev?.ts ?? 0, ts),
              isRead: Boolean(n.isRead),
            });

            if (isNewOrUpdatedUnread) {
              void showBrowserNotification({
                title: n.title,
                body: n.message,
                tag: n.id,
                link: n.link,
                onClick: () => {
                  if (n.link) {
                    routerRef.current.push(n.link);
                  }
                },
              });
            }
          }
        },
        10
      );
    };

    const stopListener = () => {
      if (unsubscribe) {
        unsubscribe();
        unsubscribe = null;
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        // Pause idle background tab listener after 60s to prevent wasted re-reads
        if (hidePauseTimer) clearTimeout(hidePauseTimer);
        hidePauseTimer = setTimeout(() => {
          if (document.visibilityState === 'hidden') {
            stopListener();
          }
        }, 60_000);
      } else {
        if (hidePauseTimer) {
          clearTimeout(hidePauseTimer);
          hidePauseTimer = null;
        }
        startListener();
      }
    };

    if (typeof document === 'undefined' || document.visibilityState !== 'hidden') {
      startListener();
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    return () => {
      if (hidePauseTimer) clearTimeout(hidePauseTimer);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
      stopListener();
    };
  }, [user?.currentBusinessId]);

  useEffect(() => {
    if (!isOpen) return;

    const updatePosition = () => {
      if (!dropdownRef.current) return;
      const rect = dropdownRef.current.getBoundingClientRect();
      const vw = window.innerWidth;
      const top = Math.min(rect.bottom + 8, window.innerHeight - 120);

      if (vw < 640) {
        // Mobile: cleanly centered full-width inset panel so it NEVER overflows left or right
        setDropdownStyle({
          position: 'fixed',
          top,
          left: 12,
          right: 12,
          width: 'auto',
        });
      } else {
        // Desktop/tablet: align right edge to trigger button, clamped safely within viewport
        const panelWidth = Math.min(400, vw - 32);
        const idealLeft = rect.right - panelWidth;
        const clampedLeft = Math.max(16, Math.min(idealLeft, vw - panelWidth - 16));
        setDropdownStyle({
          position: 'fixed',
          top,
          left: clampedLeft,
          width: panelWidth,
        });
      }
    };

    updatePosition();
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };

    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
      window.removeEventListener('keydown', handleKeyDown);
    };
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

  const handleMarkAsRead = async (e: React.MouseEvent, notification: AppNotification) => {
    e.preventDefault();
    e.stopPropagation();
    if (user?.currentBusinessId && notification.id) {
      await markNotificationAsRead(user.currentBusinessId, notification.id, notification);
    }
  };

  const handleMarkAllAsRead = async () => {
    if (user?.currentBusinessId && unreadCount > 0) {
      await markAllNotificationsAsRead(user.currentBusinessId);
    }
  };

  const handleEnableBrowserNotifications = async () => {
    if (requestingPermission) return;
    setRequestingPermission(true);
    try {
      const perm = await requestBrowserNotificationPermission(user?.currentBusinessId);
      setBrowserPermission(perm);
      setShowEnablePrompt(false);
      if (perm === 'granted') {
        setBrowserNotifsEnabled(true);
        void showBrowserNotification({
          title: language === 'en' ? 'Notifications enabled' : 'Notificaciones activadas',
          body:
            language === 'en'
              ? 'You will receive real-time browser alerts for sales, orders, and messages.'
              : 'Recibirás alertas en el explorador en tiempo real de ventas, órdenes y mensajes.',
          tag: 'maat-browser-notifications-ready',
          link: '/admin',
          onClick: () => routerRef.current.push('/admin'),
        });
      }
    } finally {
      setRequestingPermission(false);
    }
  };

  const handleToggleBrowserNotifications = () => {
    if (browserPermission !== 'granted') {
      void handleEnableBrowserNotifications();
      return;
    }
    const next = !browserNotifsEnabled;
    setBrowserNotifsEnabled(next);
    setBrowserNotificationsEnabledPref(next);
  };

  const handleDismissPrompt = () => {
    setShowEnablePrompt(false);
    setBrowserNotifPromptDismissed(true);
  };

  const isChatMessageNotification = (notification: AppNotification) =>
    (notification.eventType || notification.metadata?.eventType) === 'CHAT_NEW_CUSTOMER_MESSAGE';

  const getNotificationIcon = (notification: AppNotification) => {
    if (isChatMessageNotification(notification)) {
      return (
        <div className="w-8 h-8 rounded-xl bg-primary/10 border border-primary/20 text-primary flex items-center justify-center shrink-0">
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" />
          </svg>
        </div>
      );
    }

    switch (notification.type) {
      case 'SALE':
        return (
          <div className="w-8 h-8 rounded-xl bg-primary/10 border border-primary/20 text-primary flex items-center justify-center shrink-0">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>
        );
      case 'SERVICE_ORDER':
        return (
          <div className="w-8 h-8 rounded-xl bg-blue-500/10 border border-blue-500/20 text-blue-400 flex items-center justify-center shrink-0">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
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

  const getTypeBadge = (notification: AppNotification) => {
    if (isChatMessageNotification(notification)) {
      return (
        <span className="px-2 py-0.5 rounded-full text-[9px] font-semibold tracking-wider uppercase bg-primary/10 border border-primary/20 text-primary shrink-0">
          Chat
        </span>
      );
    }

    switch (notification.type) {
      case 'SALE':
        return (
          <span className="px-2 py-0.5 rounded-full text-[9px] font-semibold tracking-wider uppercase bg-primary/10 border border-primary/20 text-primary">
            {language === 'en' ? 'Sale' : 'Venta'}
          </span>
        );
      case 'SERVICE_ORDER':
        return (
          <span className="px-2 py-0.5 rounded-full text-[9px] font-semibold tracking-wider uppercase bg-blue-500/10 border border-blue-500/20 text-blue-400">
            {language === 'en' ? 'Order' : 'Orden'}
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
              style={dropdownStyle}
              className="bg-[#0C1017]/95 backdrop-blur-2xl border border-white/15 rounded-3xl z-[100] overflow-hidden flex flex-col shadow-[0_20px_60px_rgba(0,0,0,0.85)]"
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

              {/* Browser Notification Status Strip */}
              {browserPermission !== 'unsupported' && (
                <div className="px-4 py-2 border-b border-white/10 bg-black/25 flex items-center justify-between gap-2 text-[11px]">
                  {browserPermission === 'default' && (
                    <button
                      type="button"
                      disabled={requestingPermission}
                      onClick={handleEnableBrowserNotifications}
                      className="w-full py-1.5 px-2.5 rounded-xl bg-primary/10 hover:bg-primary/20 border border-primary/30 text-primary font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-50"
                    >
                      <svg className="w-3.5 h-3.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
                      </svg>
                      <span>
                        {requestingPermission
                          ? (language === 'en' ? 'Enabling...' : 'Activando...')
                          : (language === 'en'
                            ? 'Enable browser notifications'
                            : 'Activar notificaciones del navegador')}
                      </span>
                    </button>
                  )}

                  {browserPermission === 'granted' && (
                    <>
                      <span className="flex items-center gap-1.5 text-text-secondary truncate">
                        <span
                          className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                            browserNotifsEnabled ? 'bg-primary' : 'bg-white/30'
                          }`}
                        />
                        <span className="truncate">
                          {browserNotifsEnabled
                            ? (language === 'en' ? 'Browser alerts: Active' : 'Alertas del navegador: Activas')
                            : (language === 'en' ? 'Browser alerts: Muted' : 'Alertas del navegador: Silenciadas')}
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={handleToggleBrowserNotifications}
                        className={`px-2 py-1 rounded-lg border font-semibold transition cursor-pointer shrink-0 ${
                          browserNotifsEnabled
                            ? 'bg-card border-border text-text-secondary hover:text-foreground'
                            : 'bg-primary/10 border-primary text-primary'
                        }`}
                      >
                        {browserNotifsEnabled
                          ? (language === 'en' ? 'Mute' : 'Silenciar')
                          : (language === 'en' ? 'Enable' : 'Activar')}
                      </button>
                    </>
                  )}

                  {browserPermission === 'denied' && (
                    <span className="text-amber-300/90 leading-snug">
                      {language === 'en'
                        ? 'Browser notifications are blocked. Allow them in your browser site settings.'
                        : 'Las notificaciones están bloqueadas en el navegador. Habilítalas en permisos del sitio.'}
                    </span>
                  )}
                </div>
              )}

              {/* Items List */}
              <ScrollIndicatorArea
                direction="vertical"
                contentClassName="max-h-[360px] p-2 space-y-1.5"
                fadeFromClass="from-[#0C1017]/90"
              >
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
                        {getNotificationIcon(notification)}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-1.5 mb-1">
                            <div className="flex items-center gap-1.5 min-w-0">
                              {getTypeBadge(notification)}
                              {!notification.isRead && Number(notification.metadata?.unreadMessages) > 1 && (
                                <span className="px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-primary/20 text-primary border border-primary/30 shrink-0">
                                  {notification.metadata.unreadMessages} {language === 'en' ? 'new' : 'nuevos'}
                                </span>
                              )}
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
                                onClick={() => {
                                  if (!notification.isRead && notification.id && user?.currentBusinessId) {
                                    setNotifications((prev) =>
                                      prev.map((n) => (n.id === notification.id ? { ...n, isRead: true } : n))
                                    );
                                    void markNotificationAsRead(user.currentBusinessId, notification.id, notification);
                                  }
                                  setIsOpen(false);
                                }} 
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
                                onClick={(e) => handleMarkAsRead(e, notification)}
                                className="text-[10px] font-semibold text-text-secondary hover:text-primary transition-colors flex items-center gap-1 cursor-pointer"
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
              </ScrollIndicatorArea>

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

      {/* Floating one-time Browser Notification opt-in prompt */}
      {mounted && typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {showEnablePrompt && browserPermission === 'default' && !isOpen && !isModalOpen && (
            <motion.div
              initial={{ opacity: 0, y: 16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 16, scale: 0.96 }}
              transition={{ duration: 0.2 }}
              className="fixed bottom-4 right-4 z-[95] w-[calc(100vw-2rem)] max-w-sm bg-[#0C1017]/95 backdrop-blur-2xl border border-primary/35 rounded-2xl p-4 shadow-[0_18px_50px_rgba(0,0,0,0.85)]"
            >
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-primary/15 border border-primary/30 text-primary flex items-center justify-center shrink-0 mt-0.5">
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
                  </svg>
                </div>
                <div className="min-w-0 flex-1 space-y-2.5">
                  <div>
                    <p className="text-xs sm:text-sm font-semibold text-foreground">
                      {language === 'en' ? 'Enable browser alerts' : 'Activar alertas en el navegador'}
                    </p>
                    <p className="text-[11px] text-text-secondary leading-snug mt-0.5">
                      {language === 'en'
                        ? 'Get instant alerts for new sales, orders, and customer messages.'
                        : 'Recibe avisos instantáneos de nuevas ventas, órdenes y mensajes de clientes.'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={requestingPermission}
                      onClick={handleEnableBrowserNotifications}
                      className="px-3 py-1.5 rounded-xl bg-primary text-black text-xs font-bold hover:brightness-110 transition cursor-pointer disabled:opacity-50"
                    >
                      {language === 'en' ? 'Enable' : 'Activar'}
                    </button>
                    <button
                      type="button"
                      onClick={handleDismissPrompt}
                      className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium text-text-secondary hover:text-foreground transition cursor-pointer"
                    >
                      {language === 'en' ? 'Not now' : 'Ahora no'}
                    </button>
                  </div>
                </div>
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
        browserPermission={browserPermission}
        browserNotifsEnabled={browserNotifsEnabled}
        onToggleBrowserNotifications={handleToggleBrowserNotifications}
      />
    </div>
  );
}
