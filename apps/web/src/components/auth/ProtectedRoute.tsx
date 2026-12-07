"use client";

import { useEffect } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { useAuth } from '@/components/auth/AuthProvider';
import { auth } from '@/lib/firebase';
import { Permission, hasPermission } from '@/lib/rbac';

export function ProtectedRoute({ 
  children,
  requiredPermission,
  fallbackUrl = '/admin'
}: { 
  children: React.ReactNode;
  requiredPermission?: Permission;
  fallbackUrl?: string;
}) {
  const { user, loading, profileError, retryProfileLoad } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  const hasAccess = !requiredPermission || (user?.role && hasPermission(user.role, requiredPermission));
  const isAwaitingAuthSync = !user && Boolean(auth.currentUser);

  useEffect(() => {
    if (!loading && !isAwaitingAuthSync && !profileError) {
      if (!user) {
        router.push('/login');
      } else if (user.needsOnboarding && !pathname.startsWith('/onboarding')) {
        router.push('/onboarding');
      } else if (requiredPermission && !hasAccess) {
        router.push(fallbackUrl);
      }
    }
  }, [user, loading, isAwaitingAuthSync, profileError, router, pathname, requiredPermission, hasAccess, fallbackUrl]);

  if (loading || isAwaitingAuthSync) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="w-8 h-8 border-4 border-primary/20 border-t-primary rounded-full animate-spin"></div>
      </div>
    );
  }

  if (profileError) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background p-6">
        <div className="max-w-md w-full bg-card border border-white/10 rounded-2xl p-6 text-center space-y-4">
          <h2 className="text-lg font-heading font-bold text-foreground">
            Error al cargar tu cuenta
          </h2>
          <p className="text-sm text-text-secondary">{profileError}</p>
          <button
            type="button"
            onClick={retryProfileLoad}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-primary text-background font-bold text-sm hover:brightness-110 transition-all cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            Reintentar
          </button>
        </div>
      </div>
    );
  }

  if (!user || (user.needsOnboarding && !pathname.startsWith('/onboarding')) || (requiredPermission && !hasAccess)) {
    return null;
  }

  return <>{children}</>;
}
