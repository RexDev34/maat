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

const menuItems: Array<{key: string, path: string, iconPath: string, requiredPermission: Permission}> = [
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
  { 
    key: 'nav.customers', 
    path: '/admin/customers', 
    requiredPermission: 'MANAGE_POS',
    iconPath: "M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z"
  },
  { 
    key: 'nav.chatSupport', 
    path: '/admin/chat', 
    requiredPermission: 'MANAGE_CHAT',
    iconPath: "M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z"
  },
  { 
    key: 'nav.staff', 
    path: '/admin/staff', 
    requiredPermission: 'MANAGE_STAFF',
    iconPath: "M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z"
  },
  { 
    key: 'nav.settings', 
    path: '/admin/settings', 
    requiredPermission: 'MANAGE_SETTINGS',
    iconPath: "M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37.996.608 2.296.07 2.572-1.065z M15 12a3 3 0 11-6 0 3 3 0 016 0z"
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
    const handleClickOutside = (event: MouseEvent) => {
      if (workspaceRef.current && !workspaceRef.current.contains(event.target as Node)) {
        setShowBusinessDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const currentBusinessName = user?.memberships?.find(m => m.businessId === user.currentBusinessId)?.businessName 
    || user?.memberships?.[0]?.businessName 
    || t('nav.myBusiness');

  const switchBusiness = async (businessId: string) => {
    if (!user || businessId === user.currentBusinessId) return;
    try {
      const userRef = doc(db, 'users', user.uid);
      await updateDoc(userRef, { currentBusinessId: businessId });
      window.location.reload(); 
    } catch (err) {
      console.error('Error switching business:', err);
    }
  };

  return (
    <>
      {/* Mobile Overlay */}
      <AnimatePresence>
        {isOpen && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/60 backdrop-blur-sm z-40 lg:hidden"
            onClick={() => setIsOpen(false)}
          />
        )}
      </AnimatePresence>

      {/* Sidebar */}
      <aside className={`
        fixed lg:sticky top-0 left-0 z-50 h-screen 
        ${collapsed ? 'lg:w-[88px]' : 'w-[280px]'} 
        bg-black/40 backdrop-blur-3xl border-r border-white/5 shadow-[4px_0_24px_rgba(0,0,0,0.5)]
        flex flex-col transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)]
        ${isOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}
      `}>
        {/* Logo area */}
        <div className="h-24 flex items-center justify-center px-6 border-b border-white/5 relative shrink-0">
          <Link href="/admin" className="flex items-center justify-center group">
            {collapsed ? (
              <div className="relative w-10 h-10 transition-transform duration-300 group-hover:scale-105">
                <Image src="/logo-icon.png" alt="MAAT" fill className="object-contain drop-shadow-[0_0_15px_rgba(255,255,255,0.2)]" />
              </div>
            ) : (
              <div className="relative w-28 h-10 transition-transform duration-300 group-hover:scale-105">
                <Image src="/logo-full.png" alt="MAAT" fill className="object-contain drop-shadow-[0_0_15px_rgba(255,255,255,0.2)]" />
              </div>
            )}
          </Link>
        </div>

        {/* Business Selector */}
        <div className="px-3 py-5 relative flex justify-center shrink-0" ref={workspaceRef}>
          <div className="relative w-full group">
            {/* Glowing border effect on hover */}
            <div className="absolute -inset-[1px] bg-gradient-to-r from-primary/30 to-accent/30 rounded-2xl opacity-0 group-hover:opacity-100 transition-opacity duration-500 blur-sm" />
            
            <button 
              onClick={() => user?.role === 'OWNER' && setShowBusinessDropdown(!showBusinessDropdown)}
              title={collapsed ? currentBusinessName : undefined}
              disabled={user?.role !== 'OWNER'}
              className={`relative w-full bg-black/60 backdrop-blur-md border border-white/10 rounded-2xl ${collapsed ? 'px-0 py-3 justify-center' : 'px-4 py-3 justify-between'} flex items-center transition-all ${user?.role === 'OWNER' ? 'hover:bg-white/5 hover:border-white/20 cursor-pointer' : 'opacity-75 cursor-default'}`}
            >
              {collapsed ? (
                <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-primary/20 to-primary/10 border border-primary/20 flex items-center justify-center text-primary font-bold text-sm shadow-[0_0_15px_rgba(32,201,151,0.2)]">
                  {currentBusinessName.charAt(0).toUpperCase()}
                </div>
              ) : (
                <>
                  <div className="flex flex-col items-start truncate gap-0.5">
                    <span className="text-[10px] text-white/40 font-semibold uppercase tracking-widest">{t('nav.workspace')}</span>
                    <span className="text-sm font-semibold text-white truncate drop-shadow-sm">{currentBusinessName}</span>
                  </div>
                  {user?.role === 'OWNER' && (
                    <div className={`w-6 h-6 rounded-full bg-white/5 flex items-center justify-center transition-transform duration-300 ${showBusinessDropdown ? 'rotate-180 bg-white/10' : ''}`}>
                      <svg className="w-3.5 h-3.5 text-white/70" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M19 9l-7 7-7-7" />
                      </svg>
                    </div>
                  )}
                </>
              )}
            </button>
          </div>
          
          {/* Dropdown Menu */}
          <AnimatePresence>
            {showBusinessDropdown && (
              <motion.div 
                initial={{ opacity: 0, x: collapsed ? -12 : 0, y: collapsed ? 0 : -10, scale: 0.95 }}
                animate={{ opacity: 1, x: 0, y: 0, scale: 1 }}
                exit={{ opacity: 0, x: collapsed ? -12 : 0, y: collapsed ? 0 : -10, scale: 0.95 }}
                transition={{ duration: 0.2 }}
                className={
                  collapsed
                    ? "absolute left-full top-3 ml-3 w-[260px] bg-black/90 backdrop-blur-2xl border border-white/15 rounded-2xl shadow-[0_12px_45px_rgba(0,0,0,0.85)] z-50 overflow-hidden"
                    : "absolute top-full left-3 right-3 mt-2 bg-black/80 backdrop-blur-xl border border-white/10 rounded-2xl shadow-[0_10px_40px_rgba(0,0,0,0.5)] z-50 overflow-hidden"
                }
              >
                <div className="max-h-[200px] overflow-y-auto py-2 p-1 custom-scrollbar">
                  {user?.memberships?.map((membership) => (
                    <button
                      key={membership.businessId}
                      onClick={() => switchBusiness(membership.businessId)}
                      className={`w-full text-left px-3 py-2.5 rounded-xl text-sm transition-all flex items-center justify-between mb-1 last:mb-0
                        ${membership.businessId === user.currentBusinessId 
                          ? 'bg-gradient-to-r from-primary/20 to-primary/5 text-white border border-primary/20' 
                          : 'text-white/60 hover:text-white hover:bg-white/10 border border-transparent'}
                      `}
                    >
                      <span className="truncate font-medium">{membership.businessName}</span>
                      {membership.businessId === user.currentBusinessId && (
                        <div className="w-5 h-5 rounded-full bg-primary/20 flex items-center justify-center">
                          <svg className="w-3 h-3 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                          </svg>
                        </div>
                      )}
                    </button>
                  ))}
                </div>
                <div className="border-t border-white/10 p-2 bg-white/5">
                  <Link 
                    href="/onboarding" 
                    className="flex items-center gap-2 text-sm font-medium text-white/60 hover:text-white hover:bg-white/10 px-3 py-2.5 rounded-xl transition-all"
                  >
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                    </svg>
                    {t('nav.createNewWorkspace')}
                  </Link>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Navigation */}
        <nav className="flex-1 py-2 overflow-y-auto custom-scrollbar flex flex-col gap-1.5 px-3">
          {menuItems
            .filter(item => hasPermission(user?.role as any, item.requiredPermission))
            .map((item) => {
            const isActive = item.path === '/admin' 
              ? pathname === '/admin' 
              : pathname === item.path || pathname.startsWith(`${item.path}/`);
            const label = t(item.key);
            return (
              <Link 
                key={item.key} 
                href={item.path}
                onClick={() => setIsOpen(false)}
                className={`
                  relative flex items-center gap-3 py-3 rounded-2xl transition-all duration-300 group
                  ${collapsed ? 'justify-center px-0' : 'px-4'}
                  ${isActive 
                    ? 'text-white' 
                    : 'text-white/50 hover:text-white'
                  }
                `}
                title={collapsed ? label : undefined}
              >
                {isActive && (
                  <motion.div
                    layoutId="activeTabBackground"
                    className="absolute inset-0 bg-gradient-to-r from-primary/20 to-primary/5 rounded-2xl border border-primary/20"
                    initial={false}
                    transition={{ type: "spring", stiffness: 300, damping: 30 }}
                  />
                )}
                
                <div className="relative z-10 flex items-center gap-3 w-full">
                  <div className={`
                    flex items-center justify-center transition-all duration-300
                    ${isActive ? 'text-primary drop-shadow-[0_0_8px_rgba(32,201,151,0.6)]' : 'group-hover:scale-110'} 
                    ${collapsed ? 'mx-auto' : ''}
                  `}>
                    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={isActive ? 2 : 1.5} d={item.iconPath} />
                    </svg>
                  </div>
                  {!collapsed && (
                    <span className={`font-medium text-sm tracking-wide transition-colors ${isActive ? 'text-white' : ''}`}>
                      {label}
                    </span>
                  )}
                </div>
              </Link>
            );
          })}
        </nav>

        {/* User Quick Info & Collapse Toggle */}
        <div className="p-4 mt-auto border-t border-white/5 bg-gradient-to-t from-black/40 to-transparent flex flex-col gap-3 shrink-0">
          {user?.role === 'OWNER' && (
            <button 
              onClick={() => setShowUpgradeModal(true)}
              className={`
                relative group overflow-hidden rounded-2xl w-full
                ${collapsed ? 'py-3' : 'py-3 px-4'}
              `}
              title={collapsed ? t('nav.upgradePlan') : undefined}
            >
              <div className="absolute inset-0 bg-gradient-to-r from-primary/20 to-accent/20 group-hover:from-primary/30 group-hover:to-accent/30 transition-all duration-300" />
              <div className="absolute -inset-[1px] bg-gradient-to-r from-primary to-accent opacity-30 group-hover:opacity-60 blur-sm rounded-2xl transition-opacity duration-300" />
              
              <div className={`relative flex items-center justify-center gap-2 text-primary group-hover:text-white transition-colors ${collapsed ? '' : 'justify-center'}`}>
                <svg className={`w-5 h-5 ${collapsed ? '' : 'w-4 h-4'}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                </svg>
                {!collapsed && <span className="font-bold text-sm">{t('nav.upgradePlan')}</span>}
              </div>
            </button>
          )}

          <div className={`bg-white/5 border border-white/10 rounded-2xl p-2 flex items-center ${collapsed ? 'justify-center flex-col gap-2' : 'gap-3'} hover:bg-white/10 transition-colors`}>
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-primary/30 to-primary/10 border border-primary/20 flex items-center justify-center text-primary font-bold shrink-0 shadow-inner">
              {user?.displayName ? user.displayName.charAt(0).toUpperCase() : user?.email?.charAt(0).toUpperCase()}
            </div>
            {!collapsed && (
              <div className="flex-1 overflow-hidden">
                <p className="text-sm font-semibold text-white truncate drop-shadow-sm">{user?.displayName || user?.email?.split('@')[0]}</p>
                <p className="text-xs text-white/50 truncate capitalize font-medium">{user?.role ? user.role.toLowerCase() : 'Loading...'}</p>
              </div>
            )}
            
            <button 
              onClick={() => setIsCollapsed(!isCollapsed)}
              className={`hidden lg:flex items-center justify-center w-8 h-8 rounded-lg text-white/40 hover:text-white hover:bg-white/10 transition-all ${collapsed ? 'rotate-180' : ''}`}
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M15 19l-7-7 7-7" />
              </svg>
            </button>
          </div>
        </div>
      </aside>
      <UpgradeModal isOpen={showUpgradeModal} onClose={() => setShowUpgradeModal(false)} />
    </>
  );
}
