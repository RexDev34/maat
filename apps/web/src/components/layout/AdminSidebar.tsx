"use client";

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import Image from 'next/image';
import { motion, AnimatePresence } from 'framer-motion';
import { useState, useRef, useEffect } from 'react';

import { hasPermission, Permission } from '@/lib/rbac';
import { useAuth } from '@/components/auth/AuthProvider';
import { db } from '@/lib/firebase';
import { doc, updateDoc } from 'firebase/firestore';
import UpgradeModal from '@/components/subscription/UpgradeModal';
import { useTranslation } from '@/context/LanguageContext';
import { ScrollIndicatorArea } from '@/components/ui/ScrollIndicatorArea';
import { clearAllCache } from '@/lib/cache';

type NavGroupKey = 'nav.groupOperations' | 'nav.groupCatalog' | 'nav.groupRelationships' | 'nav.groupAdmin';

const menuGroups: Array<{
  groupKey: NavGroupKey;
  items: Array<{ key: string; path: string; iconPath: string; requiredPermission: Permission }>;
}> = [
  {
    groupKey: 'nav.groupOperations',
    items: [
      {
        key: 'nav.dashboard',
        path: '/admin',
        requiredPermission: 'VIEW_DASHBOARD',
        iconPath: "M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z"
      },
      {
        key: 'nav.pos',
        path: '/admin/pos',
        requiredPermission: 'MANAGE_POS',
        iconPath: "M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z"
      },
      {
        key: 'nav.transactions',
        path: '/admin/transactions',
        requiredPermission: 'VIEW_TRANSACTIONS',
        iconPath: "M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4"
      },
    ],
  },
  {
    groupKey: 'nav.groupCatalog',
    items: [
      {
        key: 'nav.inventory',
        path: '/admin/inventory',
        requiredPermission: 'VIEW_INVENTORY',
        iconPath: "M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4"
      },
      {
        key: 'nav.services',
        path: '/admin/services',
        requiredPermission: 'MANAGE_SERVICES',
        iconPath: "M21 13.255A23.931 23.931 0 0112 15c-3.183 0-6.22-.62-9-1.745M16 6V4a2 2 0 00-2-2h-4a2 2 0 00-2 2v2m4 6h.01M5 20h14a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"
      },
      {
        key: 'nav.serviceOrders',
        path: '/admin/service-orders',
        requiredPermission: 'WORK_ORDERS',
        iconPath: "M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01"
      },
    ],
  },
  {
    groupKey: 'nav.groupRelationships',
    items: [
      {
        key: 'nav.customers',
        path: '/admin/customers',
        requiredPermission: 'MANAGE_POS',
        iconPath: "M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z"
      },
      {
        key: 'nav.suppliers',
        path: '/admin/suppliers',
        requiredPermission: 'MANAGE_INVENTORY',
        iconPath: "M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4"
      },
      {
        key: 'nav.reviews',
        path: '/admin/reviews',
        requiredPermission: 'VIEW_DASHBOARD',
        iconPath: "M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z"
      },
      {
        key: 'nav.chatSupport',
        path: '/admin/chat',
        requiredPermission: 'MANAGE_CHAT',
        iconPath: "M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z"
      },
    ],
  },
  {
    groupKey: 'nav.groupAdmin',
    items: [
      {
        key: 'nav.staff',
        path: '/admin/staff',
        requiredPermission: 'MANAGE_STAFF',
        iconPath: "M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z"
      },
      {
        key: 'nav.plan',
        path: '/admin/plan',
        requiredPermission: 'MANAGE_BILLING',
        iconPath: "M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z"
      },
    ],
  },
];


export function AdminSidebar({ isOpen, setIsOpen }: { isOpen: boolean, setIsOpen: (val: boolean) => void }) {
  const pathname = usePathname();
  const { user } = useAuth();
  const { t } = useTranslation();
  const [showBusinessDropdown, setShowBusinessDropdown] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const workspaceRef = useRef<HTMLDivElement>(null);
  const collapsed = isCollapsed && !isOpen;

  useEffect(() => {
    // Auto-collapse sidebar on screens under 1400px (e.g. 1366px laptops, MacBook Air)
    // and expand on larger screens (>= 1400px).
    let prevIsLarge = typeof window !== 'undefined' ? window.innerWidth >= 1400 : true;
    setIsCollapsed(!prevIsLarge);

    const handleResize = () => {
      const currentIsLarge = window.innerWidth >= 1400;
      if (currentIsLarge !== prevIsLarge) {
        prevIsLarge = currentIsLarge;
        setIsCollapsed(!currentIsLarge);
      }
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (workspaceRef.current && !workspaceRef.current.contains(event.target as Node)) {
        setShowBusinessDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, setIsOpen]);

  const currentBusinessName = user?.memberships?.find(m => m.businessId === user.currentBusinessId)?.businessName 
    || user?.memberships?.[0]?.businessName 
    || t('nav.myBusiness');

  const switchBusiness = async (businessId: string) => {
    if (!user || businessId === user.currentBusinessId) return;
    try {
      const userRef = doc(db, 'users', user.uid);
      await updateDoc(userRef, { currentBusinessId: businessId });
      clearAllCache();
      window.location.reload(); 
    } catch (err) {
      console.error('Error switching business:', err);
    }
  };

  const visibleGroups = menuGroups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) =>
        hasPermission(user?.role as any, item.requiredPermission, user?.isSuperAdmin)
      ),
    }))
    .filter((group) => group.items.length > 0);

  return (
    <>
      {/* Mobile Overlay */}
      <AnimatePresence>
        {isOpen && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
            className="fixed inset-0 bg-black/65 backdrop-blur-sm z-40 lg:hidden"
            onClick={() => setIsOpen(false)}
          />
        )}
      </AnimatePresence>

      {/* Sidebar */}
      <aside className={`
        fixed lg:sticky top-0 left-0 z-50 h-[100dvh]
        w-[280px] ${collapsed ? 'lg:w-[84px]' : 'lg:w-[280px]'} 
        bg-gradient-to-b from-[#141B26] via-[#101620] to-[#0C1119] border-r border-white/[0.08] shadow-[6px_0_32px_rgba(0,0,0,0.45)]
        flex flex-col will-change-[width,translate,transform]
        transition-[width,translate,transform] duration-[420ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none
        ${isOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}
      `}>
        {/* Logo area (Logo placement & sizing preserved untouched) + Mobile Close X in top-right */}
        <div className="h-24 flex items-center justify-center px-6 border-b border-white/[0.07] relative shrink-0 overflow-hidden">
          <Link href="/admin" className="relative flex items-center justify-center h-10 w-28 group focus:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-xl">
            <div
              className={`absolute inset-0 flex items-center justify-center transition-[opacity,scale,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                collapsed ? 'opacity-100 scale-100' : 'opacity-0 scale-90 pointer-events-none'
              }`}
            >
              <div className="relative w-10 h-10 transition-transform duration-300 group-hover:scale-105">
                <Image src="/logo-icon.png" alt="MAAT" fill sizes="40px" className="object-contain drop-shadow-[0_0_15px_rgba(255,255,255,0.2)]" />
              </div>
            </div>
            <div
              className={`absolute inset-0 flex items-center justify-center transition-[opacity,scale,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                collapsed ? 'opacity-0 scale-95 pointer-events-none' : 'opacity-100 scale-100'
              }`}
            >
              <div className="relative w-28 h-10 transition-transform duration-300 group-hover:scale-105">
                <Image src="/logo-full.png" alt="MAAT" fill sizes="112px" className="object-contain drop-shadow-[0_0_15px_rgba(255,255,255,0.2)]" />
              </div>
            </div>
          </Link>

          {/* Mobile animated close (X) button anchored to top-right inside container */}
          <button
            type="button"
            onClick={() => setIsOpen(false)}
            aria-label={t('nav.closeMenu')}
            aria-expanded={isOpen}
            className="lg:hidden absolute top-3.5 right-3.5 w-11 h-11 rounded-xl border border-primary/40 bg-primary/10 hover:bg-primary/20 hover:border-primary/60 active:scale-95 flex items-center justify-center transition-all duration-200 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <motion.path
                initial={false}
                animate={{
                  d: isOpen ? "M 5 5 L 19 19" : "M 4 7 L 20 7",
                }}
                stroke="#00FFC2"
                strokeWidth="2.2"
                strokeLinecap="round"
                transition={{ duration: 0.28, delay: isOpen ? 0.12 : 0, ease: [0.22, 1, 0.36, 1] }}
              />
              <motion.path
                initial={false}
                d="M 8 12 L 20 12"
                animate={{
                  opacity: isOpen ? 0 : 0.9,
                  x: isOpen ? 4 : 0,
                }}
                stroke="#FFFFFF"
                strokeWidth="2.2"
                strokeLinecap="round"
                transition={{ duration: 0.2, delay: isOpen ? 0.06 : 0 }}
              />
              <motion.path
                initial={false}
                animate={{
                  d: isOpen ? "M 5 19 L 19 5" : "M 11 17 L 20 17",
                }}
                stroke="#00FFC2"
                strokeWidth="2.2"
                strokeLinecap="round"
                transition={{ duration: 0.28, delay: isOpen ? 0.12 : 0, ease: [0.22, 1, 0.36, 1] }}
              />
            </svg>
          </button>
        </div>

        {/* Business Selector */}
        <div className="px-3 py-4 relative flex justify-center shrink-0" ref={workspaceRef}>
          <button 
            type="button"
            onClick={() => user?.role === 'OWNER' && setShowBusinessDropdown(!showBusinessDropdown)}
            title={collapsed ? currentBusinessName : undefined}
            disabled={user?.role !== 'OWNER'}
            aria-expanded={user?.role === 'OWNER' ? showBusinessDropdown : undefined}
            className={`relative w-full bg-[#182130]/95 border border-white/[0.09] rounded-2xl px-3 py-2.5 flex items-center overflow-hidden transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${user?.role === 'OWNER' ? 'hover:bg-[#1E293B] hover:border-primary/35 cursor-pointer' : 'opacity-85 cursor-default'}`}
          >
            <div className="w-9 h-9 rounded-xl bg-primary/12 border border-primary/25 flex items-center justify-center text-primary font-heading font-bold text-sm shrink-0">
              {currentBusinessName.charAt(0).toUpperCase()}
            </div>

            <div
              className={`flex items-center justify-between flex-1 min-w-0 overflow-hidden transition-[opacity,max-width,margin] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
                collapsed ? 'max-w-0 opacity-0 ml-0 pointer-events-none' : 'max-w-[200px] opacity-100 ml-2.5'
              }`}
            >
              <div className="flex flex-col items-start min-w-0 gap-0.5 pr-2">
                <span className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider whitespace-nowrap">{t('nav.workspace')}</span>
                <span className="text-sm font-semibold text-white truncate max-w-[140px] whitespace-nowrap">{currentBusinessName}</span>
              </div>
              {user?.role === 'OWNER' && (
                <div className={`w-7 h-7 rounded-lg bg-white/[0.05] border border-white/[0.06] flex items-center justify-center shrink-0 transition-transform duration-200 ${showBusinessDropdown ? 'rotate-180 bg-white/10' : ''}`}>
                  <svg className="w-3.5 h-3.5 text-slate-300" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M19 9l-7 7-7-7" />
                  </svg>
                </div>
              )}
            </div>
          </button>
          
          {/* Dropdown Menu */}
          <AnimatePresence>
            {showBusinessDropdown && (
              <motion.div 
                initial={{ opacity: 0, x: collapsed ? -12 : 0, y: collapsed ? 0 : -8, scale: 0.97 }}
                animate={{ opacity: 1, x: 0, y: 0, scale: 1 }}
                exit={{ opacity: 0, x: collapsed ? -12 : 0, y: collapsed ? 0 : -8, scale: 0.97 }}
                transition={{ duration: 0.18 }}
                className={
                  collapsed
                    ? "absolute left-full top-3 ml-3 w-[260px] bg-[#161F2E] border border-white/12 rounded-2xl shadow-[0_14px_40px_rgba(0,0,0,0.7)] z-50 overflow-hidden"
                    : "absolute top-full left-3.5 right-3.5 mt-1.5 bg-[#161F2E] border border-white/12 rounded-2xl shadow-[0_14px_40px_rgba(0,0,0,0.65)] z-50 overflow-hidden"
                }
              >
                <div className="max-h-[200px] overflow-y-auto p-1.5 custom-scrollbar">
                  {user?.memberships?.map((membership) => (
                    <button
                      type="button"
                      key={membership.businessId}
                      onClick={() => switchBusiness(membership.businessId)}
                      className={`w-full text-left px-3 py-2.5 rounded-xl text-sm transition-all flex items-center justify-between mb-1 last:mb-0 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary
                        ${membership.businessId === user.currentBusinessId 
                          ? 'bg-gradient-to-r from-primary/20 to-primary/5 text-white border border-primary/25' 
                          : 'text-slate-300 hover:text-white hover:bg-white/[0.06] border border-transparent'}
                      `}
                    >
                      <span className="truncate font-medium">{membership.businessName}</span>
                      {membership.businessId === user.currentBusinessId && (
                        <div className="w-5 h-5 rounded-full bg-primary/20 flex items-center justify-center shrink-0">
                          <svg className="w-3 h-3 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                          </svg>
                        </div>
                      )}
                    </button>
                  ))}
                </div>
                <div className="border-t border-white/[0.08] p-1.5 bg-[#121925]">
                  <Link 
                    href="/admin/businesses/new"
                    onClick={() => {
                      setShowBusinessDropdown(false);
                      setIsOpen(false);
                    }}
                    className="flex items-center gap-2 text-sm font-medium text-slate-300 hover:text-primary hover:bg-primary/10 px-3 py-2.5 rounded-xl transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <svg className="w-4 h-4 text-primary shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                    </svg>
                    {t('nav.createNewWorkspace')}
                  </Link>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Navigation grouped by domain with matched surface fades */}
        <ScrollIndicatorArea
          direction="vertical"
          className="flex-1 min-h-0"
          contentClassName="py-2 px-3"
          fadeFromClass="from-[#101620]"
        >
          <nav aria-label="Navegación principal" className="flex flex-col pb-2">
            {visibleGroups.map((group, groupIndex) => (
              <div
                key={group.groupKey}
                className={`flex flex-col gap-1 transition-[margin] duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
                  groupIndex > 0 ? (collapsed ? 'mt-1' : 'mt-4') : 'mt-0'
                }`}
              >
                <div
                  className={`overflow-hidden transition-[max-height,opacity,margin] duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
                    collapsed ? 'max-h-0 opacity-0 mb-0 pointer-events-none' : 'max-h-6 opacity-100 mb-1'
                  }`}
                >
                  <span className="block px-3.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400/70 select-none whitespace-nowrap">
                    {t(group.groupKey)}
                  </span>
                </div>

                {group.items.map((item) => {
                  const isActive = item.path === '/admin' 
                    ? pathname === '/admin' 
                    : pathname === item.path || pathname.startsWith(`${item.path}/`);
                  const label = t(item.key);
                  return (
                    <Link 
                      key={item.key} 
                      href={item.path}
                      onClick={() => setIsOpen(false)}
                      aria-current={isActive ? 'page' : undefined}
                      aria-label={collapsed ? label : undefined}
                      className={`
                        relative flex items-center min-h-[44px] py-2.5 px-[20px] rounded-2xl overflow-hidden transition-colors duration-200 group cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary
                        ${isActive 
                          ? 'text-white' 
                          : 'text-slate-300/80 hover:text-white hover:bg-white/[0.05] active:bg-white/[0.08]'
                        }
                      `}
                      title={collapsed ? label : undefined}
                    >
                      {isActive && (
                        <motion.div
                          layoutId="activeTabBackground"
                          className="absolute inset-0 bg-gradient-to-r from-primary/20 to-primary/5 rounded-2xl border border-primary/25"
                          initial={false}
                          transition={{ type: "spring", stiffness: 320, damping: 30 }}
                        />
                      )}
                      
                      <div className="relative z-10 flex items-center w-full min-w-0">
                        <div className={`
                          w-5 h-5 flex items-center justify-center transition-all duration-200 shrink-0
                          ${isActive ? 'text-primary drop-shadow-[0_0_8px_rgba(32,201,151,0.6)]' : 'text-slate-400 group-hover:text-white group-hover:scale-105'}
                        `}>
                          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={isActive ? 2 : 1.6} d={item.iconPath} />
                          </svg>
                        </div>
                        <span
                          className={`text-sm tracking-wide whitespace-nowrap truncate transition-[opacity,max-width,margin,translate,transform] duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
                            isActive ? 'font-semibold text-white' : 'font-medium'
                          } ${
                            collapsed
                              ? 'max-w-0 opacity-0 ml-0 -translate-x-1.5 pointer-events-none'
                              : 'max-w-[180px] opacity-100 ml-3 translate-x-0'
                          }`}
                        >
                          {label}
                        </span>
                      </div>
                    </Link>
                  );
                })}
              </div>
            ))}
          </nav>
        </ScrollIndicatorArea>

        {/* Bottom Actions: Upgrade Plan + Desktop Collapse Toggle */}
        <div className="p-3 mt-auto border-t border-white/[0.07] bg-[#0C1119]/90 flex flex-col gap-2 shrink-0">
          {(user?.role === 'OWNER' || user?.isSuperAdmin) && (
            <button 
              type="button"
              onClick={() => {
                setIsOpen(false);
                setShowUpgradeModal(true);
              }}
              aria-label={collapsed ? t('nav.upgradePlan') : undefined}
              className="relative group rounded-2xl w-full min-h-[44px] py-2.5 px-3 flex items-center justify-center overflow-hidden cursor-pointer transition-colors duration-200 bg-primary/12 hover:bg-primary/20 active:bg-primary/25 border border-primary/30 hover:border-primary/55 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              title={collapsed ? t('nav.upgradePlan') : undefined}
            >
              <svg className="w-4 h-4 text-primary group-hover:text-white transition-colors shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M13 10V3L4 14h7v7l9-11h-7z" />
              </svg>
              <span
                className={`font-semibold text-sm text-primary group-hover:text-white whitespace-nowrap overflow-hidden transition-[opacity,max-width,margin] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
                  collapsed ? 'max-w-0 opacity-0 ml-0' : 'max-w-[160px] opacity-100 ml-2'
                }`}
              >
                {t('nav.upgradePlan')}
              </span>
            </button>
          )}

          <button 
            type="button"
            onClick={() => setIsCollapsed(!isCollapsed)}
            aria-label={collapsed ? t('nav.expandMenu') : t('nav.collapseMenu')}
            aria-expanded={!collapsed}
            className="hidden lg:flex items-center justify-center w-full h-10 px-3 rounded-xl overflow-hidden bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-xs text-slate-300 hover:text-white transition-colors duration-200 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <svg className={`w-4 h-4 shrink-0 transition-[rotate,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${collapsed ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M15 19l-7-7 7-7" />
            </svg>
            <span
              className={`font-medium whitespace-nowrap overflow-hidden transition-[opacity,max-width,margin] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
                collapsed ? 'max-w-0 opacity-0 ml-0' : 'max-w-[150px] opacity-100 ml-2'
              }`}
            >
              {t('nav.collapseMenu')}
            </span>
          </button>
        </div>
      </aside>
      <UpgradeModal isOpen={showUpgradeModal} onClose={() => setShowUpgradeModal(false)} />
    </>
  );
}
