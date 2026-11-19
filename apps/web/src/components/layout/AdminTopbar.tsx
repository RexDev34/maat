"use client";

import { useAuth } from '@/components/auth/AuthProvider';
import { signOut } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import { useRouter } from 'next/navigation';
import NotificationsDropdown from './NotificationsDropdown';

export function AdminTopbar({ toggleSidebar }: { toggleSidebar: () => void }) {
  const { user } = useAuth();
  const router = useRouter();

  const handleLogout = async () => {
    await signOut(auth);
    router.push('/');
  };

  return (
    <header className="h-20 bg-background/80 backdrop-blur-xl border-b border-white/5 px-6 flex shrink-0 items-center justify-between z-40 sticky top-0">
      <div className="flex items-center gap-4">
        {/* Mobile menu button */}
        <button 
          onClick={toggleSidebar}
          className="lg:hidden p-2 text-text-secondary hover:text-primary rounded-xl hover:bg-white/5 transition-colors"
        >
          <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </button>
        
        <h2 className="text-xl font-heading font-medium tracking-tight">
          Welcome back
        </h2>
      </div>

      <div className="flex items-center gap-4">
        <NotificationsDropdown />

        <div className="h-8 w-px bg-white/10 mx-2"></div>

        <button 
          onClick={handleLogout}
          className="text-sm font-medium text-text-secondary hover:text-red-400 transition-colors"
        >
          Log out
        </button>
      </div>
    </header>
  );
}
