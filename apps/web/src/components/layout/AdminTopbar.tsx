"use client";

import { useAuth } from '@/components/auth/AuthProvider';
import { signOut } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import { useRouter } from 'next/navigation';
import NotificationsDropdown from './NotificationsDropdown';
import { LanguageToggle } from './LanguageToggle';
import { useTranslation } from '@/context/LanguageContext';

export function AdminTopbar({ toggleSidebar }: { toggleSidebar: () => void }) {
  const { user } = useAuth();
  const router = useRouter();
  const { t } = useTranslation();

  const handleLogout = async () => {
    await signOut(auth);
    router.push('/');
  };

  const displayName = user?.displayName || user?.email?.split('@')[0] || '';
  const initial = (displayName || 'A').charAt(0).toUpperCase();

  return (
    <header className="h-16 sm:h-18 bg-[#0C1017]/90 backdrop-blur-2xl border-b border-white/[0.08] px-4 sm:px-6 flex shrink-0 items-center justify-between z-40 sticky top-0 relative shadow-[0_4px_30px_rgba(0,0,0,0.5)]">
      {/* Top subtle glow highlight */}
      <div className="absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-primary/25 to-transparent pointer-events-none" />

      {/* Left: Mobile hamburger & User identity chip */}
      <div className="flex items-center gap-3 sm:gap-4 min-w-0 flex-1 mr-4">
        <button 
          onClick={toggleSidebar}
          aria-label="Abrir menú de navegación"
          className="lg:hidden w-10 h-10 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 flex items-center justify-center text-text-secondary hover:text-primary transition-all shrink-0 cursor-pointer"
        >
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </button>

        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-primary/20 to-primary/5 border border-primary/25 flex items-center justify-center text-primary font-bold text-xs shadow-[0_0_15px_rgba(0,255,194,0.15)] shrink-0 select-none">
            {initial}
          </div>

          <div className="flex flex-col min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-sm sm:text-base font-heading font-semibold text-foreground truncate tracking-tight">
                {displayName ? `${t('nav.welcomeBack')}, ${displayName.split(' ')[0]}` : t('nav.welcomeBack')}
              </h2>
              <span className="hidden md:inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-primary/10 border border-primary/25 text-primary shrink-0">
                <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse" />
                {user?.role || 'Admin'}
              </span>
            </div>
            {user?.email && (
              <span className="text-[11px] text-text-secondary/70 truncate hidden sm:block">
                {user.email}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Right: Symmetrically calibrated control actions */}
      <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
        <LanguageToggle variant="pill" />

        <div className="h-5 w-px bg-white/10 hidden sm:block shrink-0" />

        <NotificationsDropdown />

        <div className="h-5 w-px bg-white/10 shrink-0" />

        <button 
          onClick={handleLogout}
          title={t('nav.logout')}
          className="min-w-[130px] h-9 px-3.5 rounded-xl border border-white/10 bg-white/[0.03] hover:bg-red-500/10 hover:border-red-500/25 text-text-secondary hover:text-red-400 transition-all duration-200 shrink-0 flex items-center justify-center gap-2 text-xs font-semibold group cursor-pointer"
        >
          <svg className="w-3.5 h-3.5 text-text-secondary group-hover:text-red-400 transition-colors shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
          </svg>
          <span className="truncate">{t('nav.logout')}</span>
        </button>
      </div>
    </header>
  );
}

