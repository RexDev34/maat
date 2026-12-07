"use client";

import { useState } from 'react';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { AdminSidebar } from '@/components/layout/AdminSidebar';
import { AdminTopbar } from '@/components/layout/AdminTopbar';
import { PlanProvider } from '@/context/PlanContext';
import { TrialBanner } from '@/components/plan/TrialBanner';
import { LimitWarnings } from '@/components/plan/UsageMeter';
import { WebAccessGate } from '@/components/plan/WebAccessGate';

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <ProtectedRoute>
      <PlanProvider>
      <div className="fixed inset-0 flex h-[100dvh] w-full overflow-hidden bg-background text-foreground font-sans selection:bg-primary/30 print:static print:h-auto print:overflow-visible">
        <AdminSidebar isOpen={sidebarOpen} setIsOpen={setSidebarOpen} />
        
        <div
          className={`flex-1 flex flex-col min-w-0 h-full overflow-hidden print:h-auto print:overflow-visible transition-[filter,scale,transform] duration-[420ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
            sidebarOpen
              ? 'blur-sm scale-[0.99] pointer-events-none select-none lg:blur-none lg:scale-100 lg:pointer-events-auto lg:select-auto'
              : ''
          }`}
        >
          <AdminTopbar toggleSidebar={() => setSidebarOpen((prev) => !prev)} sidebarOpen={sidebarOpen} />
          
          <main className="flex-1 min-h-0 p-4 sm:p-6 lg:p-8 overflow-y-auto overscroll-y-contain print:overflow-visible custom-scrollbar">
            <TrialBanner />
            <LimitWarnings />
            <WebAccessGate>{children}</WebAccessGate>
          </main>
        </div>
      </div>
      </PlanProvider>
    </ProtectedRoute>
  );
}
