"use client";

import { useState, useEffect, useRef } from 'react';
import { useAuth } from '@/components/auth/AuthProvider';
import { signOut } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import NotificationsDropdown from './NotificationsDropdown';
import { useTranslation } from '@/context/LanguageContext';
import { hasPermission, Role } from '@/lib/rbac';
import { clearAllCache } from '@/lib/cache';

function getTimeBasedGreeting(hour: number, isEnglish: boolean): string {
  if (hour >= 5 && hour < 12) {
    return isEnglish ? 'Good Morning' : 'Buenos Días';
  }
  if (hour >= 12 && hour < 19) {
    return isEnglish ? 'Good Afternoon' : 'Buenas Tardes';
  }
  return isEnglish ? 'Good Evening' : 'Buenas Noches';
}

export function AdminTopbar({
  toggleSidebar,
  sidebarOpen = false,
}: {
  toggleSidebar: () => void;
  sidebarOpen?: boolean;
}) {
  const { user } = useAuth();
  const router = useRouter();
  const { t, language } = useTranslation();
  const [isLogoutModalOpen, setIsLogoutModalOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [avatarLoadError, setAvatarLoadError] = useState(false);
  const [currentHour, setCurrentHour] = useState<number | null>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setAvatarLoadError(false);
  }, [user?.photoURL]);

  useEffect(() => {
    const syncHour = () => setCurrentHour(new Date().getHours());
    syncHour();
    const interval = setInterval(syncHour, 60_000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!isProfileOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (profileRef.current && !profileRef.current.contains(event.target as Node)) {
        setIsProfileOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isProfileOpen]);

  const confirmLogout = async () => {
    try {
      setIsLoggingOut(true);
      clearAllCache();
      await signOut(auth);
      router.push('/login');
    } catch (err) {
      console.error('Logout error:', err);
      setIsLoggingOut(false);
    }
  };

  const displayName = user?.displayName || user?.email?.split('@')[0] || '';
  const firstName = displayName ? displayName.split(' ')[0] : '';
  const initial = (displayName || 'A').charAt(0).toUpperCase();
  const roleLabel = user?.isSuperAdmin ? 'SUPER ADMIN' : (user?.role || 'Admin');
  const canManageSettings = hasPermission(user?.role as Role, 'MANAGE_SETTINGS', Boolean(user?.isSuperAdmin));

  const greetingText =
    currentHour !== null
      ? getTimeBasedGreeting(currentHour, language === 'en')
      : t('nav.welcomeBack');

  return (
    <>
      <header className="h-16 sm:h-18 bg-background/80 backdrop-blur-2xl border-b border-white/[0.08] px-4 sm:px-6 flex shrink-0 items-center justify-between z-40 sticky top-0 shadow-[0_4px_30px_rgba(0,0,0,0.25)]">
        {/* Top subtle glow highlight */}
        <div className="absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-primary/30 to-transparent pointer-events-none" />

        {/* Left: Mobile minimalist MAAT hamburger + Time-based Greeting (sm+) */}
        <div className="flex items-center gap-3 sm:gap-4 min-w-0 flex-1 mr-3">
          <button 
            type="button"
            onClick={toggleSidebar}
            aria-label={sidebarOpen ? "Cerrar menú de navegación" : "Abrir menú de navegación"}
            aria-expanded={sidebarOpen}
            className={`lg:hidden w-11 h-11 rounded-xl border flex items-center justify-center transition-all duration-300 shrink-0 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
              sidebarOpen
                ? 'bg-primary/15 border-primary/50 shadow-[0_0_16px_rgba(32,201,151,0.28)]'
                : 'bg-white/[0.04] hover:bg-primary/10 border-white/10 hover:border-primary/40'
            }`}
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <motion.path
                initial={false}
                d="M 4 7 L 20 7"
                animate={{
                  d: sidebarOpen ? "M 5 5 L 19 19" : "M 4 7 L 20 7",
                }}
                stroke="#20C997"
                strokeWidth="2.2"
                strokeLinecap="round"
                transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              />
              <motion.path
                initial={{ opacity: 0.9, x: 0 }}
                d="M 8 12 L 20 12"
                animate={{
                  opacity: sidebarOpen ? 0 : 0.9,
                  x: sidebarOpen ? 4 : 0,
                }}
                stroke="#FFFFFF"
                strokeWidth="2.2"
                strokeLinecap="round"
                transition={{ duration: 0.18 }}
              />
              <motion.path
                initial={false}
                d="M 11 17 L 20 17"
                animate={{
                  d: sidebarOpen ? "M 5 19 L 19 5" : "M 11 17 L 20 17",
                }}
                stroke="#20C997"
                strokeWidth="2.2"
                strokeLinecap="round"
                transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              />
            </svg>
          </button>

          {/* Time-of-day Greeting only (hidden on mobile < sm) */}
          <div className="hidden sm:flex items-center min-w-0">
            <h2 className="text-sm sm:text-base font-heading font-semibold text-foreground truncate tracking-tight">
              {firstName ? `${greetingText}, ${firstName}` : greetingText}
            </h2>
          </div>
        </div>

        {/* Right: Notifications + Circular Green Initial Avatar Dropdown (all screen sizes) */}
        <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
          <NotificationsDropdown />

          <div className="h-5 w-px bg-white/10 shrink-0" />

          <div className="relative" ref={profileRef}>
            <button
              type="button"
              onClick={() => setIsProfileOpen((prev) => !prev)}
              aria-label="Menú de usuario"
              aria-haspopup="menu"
              aria-expanded={isProfileOpen}
              className={`w-10 h-10 rounded-full overflow-hidden bg-gradient-to-br from-primary/25 to-primary/5 border flex items-center justify-center text-primary font-bold text-sm transition-all cursor-pointer select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                isProfileOpen
                  ? 'border-primary shadow-[0_0_20px_rgba(0,255,194,0.35)] scale-[1.03]'
                  : 'border-primary/40 shadow-[0_0_15px_rgba(0,255,194,0.18)] hover:border-primary/70 hover:bg-primary/15'
              }`}
            >
              {user?.photoURL && !avatarLoadError ? (
                <img
                  src={user.photoURL}
                  alt={displayName || 'Perfil'}
                  onError={() => setAvatarLoadError(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                initial
              )}
            </button>

            <AnimatePresence>
              {isProfileOpen && (
                <motion.div
                  role="menu"
                  initial={{ opacity: 0, y: 8, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 8, scale: 0.96 }}
                  transition={{ duration: 0.16 }}
                  className="absolute right-0 top-full mt-2.5 w-64 rounded-2xl bg-[#0C1017]/95 backdrop-blur-2xl border border-white/15 shadow-[0_18px_50px_rgba(0,0,0,0.85)] p-2 z-50"
                >
                  {/* User Name + Role Badge (without greeting) */}
                  <div className="px-3 py-2.5 border-b border-white/10 mb-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-heading font-semibold text-foreground truncate">
                        {displayName || 'Admin'}
                      </p>
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-primary/10 border border-primary/25 text-primary shrink-0">
                        {roleLabel}
                      </span>
                    </div>
                    {user?.email && (
                      <p className="text-[11px] text-text-secondary/75 truncate mt-0.5">
                        {user.email}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1">
                    {canManageSettings && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setIsProfileOpen(false);
                          router.push('/admin/settings');
                        }}
                        className="w-full min-h-[44px] px-3 py-2.5 rounded-xl text-xs font-semibold text-foreground hover:bg-primary/10 hover:text-primary border border-transparent hover:border-primary/25 flex items-center gap-2.5 transition-all cursor-pointer"
                      >
                        <svg className="w-4 h-4 shrink-0 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M12 15a3 3 0 100-6 3 3 0 000 6z M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 01-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 012.83-2.83l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z" />
                        </svg>
                        <span>{t('nav.settings')}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setIsProfileOpen(false);
                        setIsLogoutModalOpen(true);
                      }}
                      className="w-full min-h-[44px] px-3 py-2.5 rounded-xl text-xs font-semibold text-red-400 hover:bg-red-500/10 border border-transparent hover:border-red-500/25 flex items-center gap-2.5 transition-all cursor-pointer"
                    >
                      <svg className="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                      </svg>
                      <span>{t('nav.logout')}</span>
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </header>

      {/* Animated Logout Confirmation Modal */}
      <AnimatePresence>
        {isLogoutModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => !isLoggingOut && setIsLogoutModalOpen(false)}
              className="absolute inset-0 bg-black/60 backdrop-blur-md"
            />

            {/* Modal Dialog Card */}
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby="logout-modal-title"
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              transition={{ type: "spring", duration: 0.3, bounce: 0.15 }}
              className="relative w-full max-w-sm rounded-3xl bg-[#0C1017]/95 border border-white/15 p-6 shadow-[0_25px_60px_rgba(0,0,0,0.85)] backdrop-blur-2xl text-center space-y-5 z-10"
            >
              <div className="w-14 h-14 rounded-2xl bg-red-500/10 border border-red-500/25 flex items-center justify-center mx-auto text-red-400 shadow-[0_0_20px_rgba(239,68,68,0.2)]">
                <svg className="w-7 h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                </svg>
              </div>

              <div className="space-y-2">
                <h3 id="logout-modal-title" className="text-lg font-heading font-bold text-foreground">
                  {t('nav.logoutConfirmTitle')}
                </h3>
                <p className="text-xs text-text-secondary leading-relaxed max-w-xs mx-auto">
                  {t('nav.logoutConfirmDesc')}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-2">
                <button
                  type="button"
                  disabled={isLoggingOut}
                  onClick={() => setIsLogoutModalOpen(false)}
                  className="w-full h-11 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-text-secondary hover:text-foreground transition-all cursor-pointer disabled:opacity-50"
                >
                  {t('nav.logoutCancel')}
                </button>
                <button
                  type="button"
                  disabled={isLoggingOut}
                  onClick={confirmLogout}
                  className="w-full h-11 rounded-xl bg-red-500/20 hover:bg-red-500/30 border border-red-500/40 text-xs font-bold text-red-300 hover:text-red-200 transition-all flex items-center justify-center gap-2 cursor-pointer shadow-sm disabled:opacity-50"
                >
                  {isLoggingOut ? (
                    <>
                      <svg className="animate-spin w-4 h-4" fill="none" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"></path>
                      </svg>
                      <span>{t('nav.loggingOut')}</span>
                    </>
                  ) : (
                    t('nav.logoutConfirmBtn')
                  )}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
