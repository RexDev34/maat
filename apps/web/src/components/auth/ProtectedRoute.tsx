"use client";

import { useEffect } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { useAuth } from '@/components/auth/AuthProvider';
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
  const { user, loading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  const hasAccess = !requiredPermission || (user?.role && hasPermission(user.role, requiredPermission));

  useEffect(() => {
    if (!loading) {
      if (!user) {
        router.push('/login');
      } else if (user.needsOnboarding && !pathname.startsWith('/onboarding')) {
        router.push('/onboarding');
      } else if (requiredPermission && !hasAccess) {
        router.push(fallbackUrl);
      }
    }
  }, [user, loading, router, pathname, requiredPermission, hasAccess, fallbackUrl]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="w-8 h-8 border-4 border-primary/20 border-t-primary rounded-full animate-spin"></div>
      </div>
    );
  }

  if (!user || (user.needsOnboarding && !pathname.startsWith('/onboarding')) || (requiredPermission && !hasAccess)) {
    return null;
  }

  return <>{children}</>;
}
