"use client";

import { useState, useEffect } from 'react';
import { useAuth } from '@/components/auth/AuthProvider';
import { getProducts, Product } from '@/lib/inventory';
import { getServices } from '@/lib/services';
import { getBusinessSettings, BusinessSettings } from '@/lib/business';
import { processSale, CartItem, PaymentMethod, SaleExtraMetadata, uploadReceiptImage, Sale, getOfflineSales, syncOfflineSales } from '@/lib/sales';
import CheckoutModal from '@/components/pos/CheckoutModal';
import TransactionReceiptModal from '@/components/pos/TransactionReceiptModal';
import CashShiftModal from '@/components/pos/CashShiftModal';
import { getActiveCashShift } from '@/lib/cash-shifts';
import { CashShift } from '@maat/types';
import { motion, AnimatePresence } from 'framer-motion';
import { useTranslation } from '@/context/LanguageContext';
import { useAlertModal } from '@/context/AlertModalContext';
import { ScrollIndicatorArea } from '@/components/ui/ScrollIndicatorArea';
import { hasPermission, Role } from '@/lib/rbac';
import { generateTicketToken } from '@/lib/ticket-token';

const SERVICES_FILTER = '__SERVICES__';

export default function POSPage() {
  const { user } = useAuth();
  const { t, language } = useTranslation();
  const { showAlert } = useAlertModal();
  const [items, setItems] = useState<any[]>([]);
  const [settings, setSettings] = useState<BusinessSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  
  // Cart State
  const [cart, setCart] = useState<CartItem[]>([]);
  const [discountPercent, setDiscountPercent] = useState<number>(0);
  
  // Checkout State
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [lastSaleId, setLastSaleId] = useState<string | null>(null);
  const [lastSaleData, setLastSaleData] = useState<Sale | null>(null);

  // Cash Shift State
  const [activeShift, setActiveShift] = useState<CashShift | null>(null);
  const [isShiftModalOpen, setIsShiftModalOpen] = useState(false);

  // Offline State
  const [isOnline, setIsOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [pendingOfflineCount, setPendingOfflineCount] = useState(0);
  const [isSyncing, setIsSyncing] = useState(false);

  const updatePendingCount = () => {
    if (!user?.currentBusinessId) return;
    const pending = getOfflineSales(user.currentBusinessId);
    setPendingOfflineCount(pending.length);
  };

  const handleSyncOffline = async () => {
    if (!user?.currentBusinessId || isSyncing) return;
    setIsSyncing(true);
    try {
      const res = await syncOfflineSales(user.currentBusinessId);
      updatePendingCount();
      if (res.synced > 0) {
        await showAlert({
          type: 'success',
          message: `Se sincronizaron exitosamente ${res.synced} venta(s) guardadas sin conexión.`
        });
        fetchItems();
        fetchActiveShift();
      }
    } catch (err) {
      console.error('Error syncing offline sales:', err);
    } finally {
      setIsSyncing(false);
    }
  };

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      if (user?.currentBusinessId) {
        syncOfflineSales(user.currentBusinessId).then(res => {
          updatePendingCount();
          if (res.synced > 0) {
            fetchItems();
            fetchActiveShift();
          }
        });
      }
    };
    const handleOffline = () => {
      setIsOnline(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    updatePendingCount();

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [user?.currentBusinessId]);

  const fetchActiveShift = async () => {
    if (!user?.currentBusinessId) return;
    try {
      const shift = await getActiveCashShift(user.currentBusinessId);
      setActiveShift(shift);
    } catch (err) {
      console.warn('Error fetching cash shift:', err);
    }
  };

  const fetchItems = async () => {
    if (!user?.currentBusinessId) return;
    setLoading(true);
    try {
      const [productsData, servicesData, bSettings] = await Promise.all([
        getProducts(user.currentBusinessId),
        getServices(user.currentBusinessId),
        getBusinessSettings(user.currentBusinessId),
      ]);
      
      const activeProducts = productsData
        .filter(p => p.isActive && p.stock > 0)
        .map(p => ({ ...p, isService: false }));
        
      const validServices = servicesData
        .filter(s => {
          if (!s.expiresAt) return true;
          return new Date() <= new Date(s.expiresAt);
        })
        .map(s => ({ ...s, isService: true, stock: Infinity }));
        
      setItems([...activeProducts, ...validServices]);
      if (bSettings) setSettings(bSettings);
    } catch (err) {
      console.error("Error fetching data:", err);
    }
    setLoading(false);
  };

  useEffect(() => {
    fetchItems();
    fetchActiveShift();
  }, [user?.currentBusinessId]);

  // Cart Logic
  const addToCart = (product: any) => {
    setCart(prev => {
      const existing = prev.find(item => item.product.id === product.id);
      if (existing) {
        if (!product.isService && existing.quantity >= product.stock) return prev;
        return prev.map(item => 
          item.product.id === product.id ? { ...item, quantity: item.quantity + 1 } : item
        );
      }
      return [...prev, { product, quantity: 1 }];
    });
  };

  const updateQuantity = (productId: string, delta: number) => {
    setCart(prev => prev.map(item => {
      if (item.product.id === productId) {
        const newQ = item.quantity + delta;
        if (!item.product.isService && newQ > item.product.stock) return item;
        return { ...item, quantity: newQ };
      }
      return item;
    }).filter(item => item.quantity > 0));
  };

  const clearCart = () => {
    setCart([]);
    setDiscountPercent(0);
  };

  const canApplyDiscount = hasPermission(user?.role as Role, 'APPLY_DISCOUNTS', Boolean(user?.isSuperAdmin));

  // Math
  const subtotal = cart.reduce((sum, item) => sum + (item.product.price * item.quantity), 0);
  const discountAmount = canApplyDiscount && discountPercent > 0 ? (subtotal * discountPercent) / 100 : 0;
  const subtotalAfterDiscount = Math.max(0, subtotal - discountAmount);
  const taxRate = settings?.taxRate || 0;
  const taxAmount = subtotalAfterDiscount * (taxRate / 100);
  const total = subtotalAfterDiscount + taxAmount;

  // Checkout
  const handleConfirmPayment = async (
    paymentMethod: PaymentMethod, 
    amountPaid: number, 
    change: number, 
    receiptFile?: File,
    customerId?: string,
    customerName?: string,
    extra?: SaleExtraMetadata
  ) => {
    if (!user?.currentBusinessId || !user.uid) return;
    
    setIsProcessing(true);
    try {
      let receiptUrl;
      if (receiptFile) {
        receiptUrl = await uploadReceiptImage(user.currentBusinessId, receiptFile);
      }

      const saleExtra: SaleExtraMetadata = {
        ...extra,
        taxRate: taxRate > 0 ? taxRate : undefined,
        // QR del ticket: undefined con el flag apagado o si el dispositivo no puede generarlo.
        ticketToken: extra?.ticketToken ?? generateTicketToken(),
      };
      
      const saleId = await processSale(
        user.currentBusinessId,
        cart,
        paymentMethod,
        amountPaid,
        change,
        user.uid,
        taxAmount,
        customerId,
        customerName,
        receiptUrl,
        discountAmount,
        saleExtra
      );
      
      const isOfflineSale = saleId.startsWith('offline_');

      setLastSaleData({
        id: saleId,
        folio: 0,
        items: cart.map(item => ({
          productId: item.product.id!,
          name: item.product.name,
          price: item.product.price,
          cost: item.product.cost,
          quantity: item.quantity,
          total: item.product.price * item.quantity
        })),
        subtotal,
        discount: discountAmount,
        discountPercent: discountPercent > 0 ? discountPercent : undefined,
        tax: taxAmount,
        taxRate: taxRate > 0 ? taxRate : undefined,
        total,
        paymentMethod,
        authorizationCode: saleExtra.authorizationCode,
        amountPaid,
        change,
        cashierId: user.uid,
        customerName,
        customerPhone: saleExtra.customerPhone,
        customerAddress: saleExtra.customerAddress,
        ticketToken: saleExtra.ticketToken,
        createdAt: new Date(),
        syncedFrom: isOfflineSale ? 'offline' : undefined
      } as Sale);
      
      setLastSaleId(saleId);
      clearCart();
      setIsCheckoutOpen(false);

      if (isOfflineSale) {
        updatePendingCount();
        await showAlert({
          type: 'success',
          message: 'Venta guardada localmente (Modo Offline). Se sincronizará automáticamente al recuperar conexión a internet.'
        });
      } else {
        fetchItems();
      }
    } catch (err) {
      console.error("Failed to process sale:", err);
      await showAlert({
        type: 'error',
        message: t('pos.saleFailed')
      });
    }
    setIsProcessing(false);
  };

  const filteredItems = items.filter(p => {
    const searchString = search.toLowerCase();
    const matchesSearch = p.name.toLowerCase().includes(searchString) || (p.sku && p.sku.toLowerCase().includes(searchString));
    const matchesCategory =
      categoryFilter === ''
        ? true
        : categoryFilter === SERVICES_FILTER
          ? Boolean(p.isService)
          : !p.isService && p.category === categoryFilter;
    return matchesSearch && matchesCategory;
  });

  const categories = Array.from(
    new Set(items.filter(p => !p.isService).map(p => p.category))
  ).filter(Boolean);
  const servicesCount = items.filter(p => p.isService).length;
  const categoryCounts = items.reduce<Record<string, number>>((acc, item) => {
    if (!item.isService && item.category) {
      acc[item.category] = (acc[item.category] || 0) + 1;
    }
    return acc;
  }, {});

  const currentMembership = user?.memberships?.find(m => m.businessId === user?.currentBusinessId);
  const businessName = currentMembership?.businessName || 'MAAT POS';

  if (lastSaleId && lastSaleData) {
    return (
      <TransactionReceiptModal 
        isOpen={true} 
        onClose={() => {
          setLastSaleId(null);
          setLastSaleData(null);
        }}
        sale={lastSaleData}
        businessName={businessName}
      />
    );
  }

  return (
    <div className="-m-4 sm:-m-6 lg:-m-8 min-h-[calc(100%+2rem)] sm:min-h-[calc(100%+3rem)] lg:h-[calc(100%+4rem)] flex flex-col lg:flex-row overflow-x-hidden lg:overflow-hidden">
      
      {/* Left Panel: Catalog */}
      <div className="flex-1 min-w-0 flex flex-col min-h-[55vh] lg:min-h-0 lg:h-full bg-background lg:border-r border-white/5 overflow-hidden">
        {/* Search & Filters */}
        <div className="p-3 sm:p-4 border-b border-white/5 bg-background/95 backdrop-blur-sm z-10 space-y-3 sm:space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Title: Punto de Venta / Point of Sale */}
            <div>
              <h1 className="text-xl sm:text-2xl font-bold font-heading text-foreground tracking-tight">
                {t('pos.title')}
              </h1>
            </div>

            {/* Actions: Redesigned Turno de Caja + Connection status */}
            <div className="flex items-center gap-2 sm:gap-2.5">
              {/* Redesigned Turno de Caja / Cash Shift Button */}
              <button
                type="button"
                onClick={() => setIsShiftModalOpen(true)}
                className={`px-3 sm:px-3.5 py-1.5 rounded-xl text-xs font-medium flex items-center gap-2 border transition-all cursor-pointer shadow-sm ${
                  activeShift
                    ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-400 hover:bg-emerald-500/20 hover:border-emerald-500/40'
                    : 'bg-amber-500/10 border-amber-500/25 text-amber-300 hover:bg-amber-500/20 hover:border-amber-500/40'
                }`}
              >
                <svg className="w-3.5 h-3.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z" />
                </svg>
                <span className={`w-1.5 h-1.5 rounded-full ${activeShift ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.6)]' : 'bg-amber-400'}`} />
                <span className="font-semibold whitespace-nowrap">
                  {activeShift
                    ? `${t('pos.shiftOpen')} ($${(Number(activeShift.initialAmount || 0) + Number(activeShift.salesIncome || 0)).toFixed(2)})`
                    : t('pos.openShift')}
                </span>
              </button>

              {/* Offline and Sync Indicator (only shown if disconnected or pending sync) */}
              {!isOnline ? (
                <span className="px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 bg-amber-500/10 border border-amber-500/30 text-amber-400">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-ping" />
                  <span>{t('common.offline') || 'Offline'} {pendingOfflineCount > 0 && `(${pendingOfflineCount})`}</span>
                </span>
              ) : pendingOfflineCount > 0 ? (
                <button
                  type="button"
                  onClick={handleSyncOffline}
                  disabled={isSyncing}
                  className="px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 bg-blue-500/10 border border-blue-500/30 text-blue-400 hover:bg-blue-500/20 transition-all cursor-pointer"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-blue-400 animate-pulse" />
                  <span>{isSyncing ? (language === 'en' ? 'Syncing...' : 'Sincronizando...') : `${language === 'en' ? 'Sync' : 'Sincronizar'} (${pendingOfflineCount})`}</span>
                </button>
              ) : null}
            </div>
          </div>

          <div className="relative">
            <svg className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-text-secondary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <input 
              type="text" 
              placeholder={t('pos.searchPlaceholder')}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full bg-input/80 border border-white/10 rounded-2xl pl-12 pr-4 py-4 text-lg text-foreground focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all shadow-inner"
            />
          </div>
          
          <div className="flex items-center justify-between gap-2.5 sm:gap-4">
            <ScrollIndicatorArea
              direction="horizontal"
              className="flex-1 min-w-0"
              contentClassName="flex gap-2 pb-1"
              fadeFromClass="from-[#0B0E14]/90"
            >
              <button
                type="button"
                onClick={() => setCategoryFilter('')}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm whitespace-nowrap shrink-0 transition border cursor-pointer ${
                  categoryFilter === ''
                    ? 'bg-primary/10 border-primary text-primary font-medium shadow-sm shadow-primary/10'
                    : 'bg-card border-border text-text-secondary hover:text-foreground hover:border-border/80'
                }`}
              >
                <span>{t('pos.allProducts')}</span>
                <span
                  className={`text-xs px-2 py-0.5 rounded-full ${
                    categoryFilter === '' ? 'bg-primary text-black font-semibold' : 'bg-white/5 text-text-secondary'
                  }`}
                >
                  {items.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setCategoryFilter(SERVICES_FILTER)}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm whitespace-nowrap shrink-0 transition border cursor-pointer ${
                  categoryFilter === SERVICES_FILTER
                    ? 'bg-primary/10 border-primary text-primary font-medium shadow-sm shadow-primary/10'
                    : 'bg-card border-border text-text-secondary hover:text-foreground hover:border-border/80'
                }`}
              >
                <span>{t('nav.services')}</span>
                <span
                  className={`text-xs px-2 py-0.5 rounded-full ${
                    categoryFilter === SERVICES_FILTER ? 'bg-primary text-black font-semibold' : 'bg-white/5 text-text-secondary'
                  }`}
                >
                  {servicesCount}
                </span>
              </button>

              {categories.map(cat => {
                const isActive = categoryFilter === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoryFilter(cat)}
                    className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm whitespace-nowrap shrink-0 transition border cursor-pointer ${
                      isActive
                        ? 'bg-primary/10 border-primary text-primary font-medium shadow-sm shadow-primary/10'
                        : 'bg-card border-border text-text-secondary hover:text-foreground hover:border-border/80'
                    }`}
                  >
                    <span>{cat}</span>
                    <span
                      className={`text-xs px-2 py-0.5 rounded-full ${
                        isActive ? 'bg-primary text-black font-semibold' : 'bg-white/5 text-text-secondary'
                      }`}
                    >
                      {categoryCounts[cat] || 0}
                    </span>
                  </button>
                );
              })}
            </ScrollIndicatorArea>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                aria-label={language === 'en' ? 'Grid view' : 'Vista de cuadrícula'}
                aria-pressed={viewMode === 'grid'}
                onClick={() => setViewMode('grid')}
                className={`p-2 rounded-xl border transition cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  viewMode === 'grid'
                    ? 'bg-primary/10 border-primary text-primary shadow-sm shadow-primary/10'
                    : 'bg-card border-border text-text-secondary hover:text-foreground hover:border-border/80'
                }`}
              >
                <svg aria-hidden="true" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
                </svg>
              </button>
              <button
                type="button"
                aria-label={language === 'en' ? 'List view' : 'Vista de lista'}
                aria-pressed={viewMode === 'list'}
                onClick={() => setViewMode('list')}
                className={`p-2 rounded-xl border transition cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  viewMode === 'list'
                    ? 'bg-primary/10 border-primary text-primary shadow-sm shadow-primary/10'
                    : 'bg-card border-border text-text-secondary hover:text-foreground hover:border-border/80'
                }`}
              >
                <svg aria-hidden="true" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              </button>
            </div>
          </div>
        </div>

        {/* Product Grid (container-responsive so columns reflow cleanly when sidebar opens/collapses) */}
        <div className="@container flex-1 min-w-0 overflow-y-auto p-3 sm:p-4 custom-scrollbar bg-white/[0.01]">
          {loading ? (
            <div className="h-full flex items-center justify-center text-text-secondary">
              <div className="animate-spin w-8 h-8 border-2 border-primary border-t-transparent rounded-full mr-3"></div>
              {t('pos.loadingCatalog')}
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="h-full flex items-center justify-center text-text-secondary text-lg">
              {t('pos.noItems')}
            </div>
          ) : (
            <div className={viewMode === 'grid' ? "grid grid-cols-2 @[560px]:grid-cols-3 @[820px]:grid-cols-4 gap-3 sm:gap-4" : "flex flex-col gap-3"}>
              {filteredItems.map(product => (
                <button
                  key={product.id}
                  type="button"
                  onClick={() => addToCart(product)}
                  className={`group min-w-0 bg-card border border-white/5 rounded-2xl p-3 sm:p-4 text-left hover:border-primary/50 hover:bg-primary/5 transition-all flex relative overflow-hidden cursor-pointer ${viewMode === 'grid' ? 'flex-col h-full' : 'flex-row items-center gap-4'}`}
                >
                  {product.isPromo && (
                    <div className="absolute top-0 right-0 overflow-hidden w-[80px] h-[80px] pointer-events-none z-10">
                      <div className="absolute transform rotate-45 bg-gradient-to-r from-pink-500 to-red-500 text-white text-[10px] font-bold py-0.5 right-[-25px] top-[12px] w-[100px] text-center shadow-md uppercase tracking-wider">
                        {t('pos.promoBadge')}
                      </div>
                    </div>
                  )}
                  <div className={`${viewMode === 'grid' ? 'w-full aspect-square mb-3' : 'w-16 h-16 shrink-0'} rounded-xl bg-white/5 flex items-center justify-center text-text-secondary group-hover:bg-primary/10 transition-colors overflow-hidden relative`}>
                    {product.imageUrl ? (
                      <img src={product.imageUrl} alt={product.name} className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500" />
                    ) : (
                      <svg aria-hidden="true" className={`${viewMode === 'grid' ? 'w-8 h-8' : 'w-6 h-6'} group-hover:text-primary transition-colors`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
                      </svg>
                    )}
                  </div>
                  
                  <div className={`flex flex-col min-w-0 w-full ${viewMode === 'grid' ? 'flex-1' : 'flex-1 justify-center'}`}>
                    <h3 className="font-medium text-sm sm:text-base text-foreground line-clamp-2 mb-1">{product.name}</h3>
                    <p className={`text-xs font-mono truncate w-full mb-2.5 ${product.isService ? 'text-secondary font-semibold' : 'text-text-secondary'}`}>
                      {product.isService ? t('pos.serviceBadge') : product.sku}
                    </p>
                    <div className="mt-auto flex flex-wrap items-center justify-between w-full gap-1.5">
                      <span className="text-base sm:text-lg font-bold text-primary truncate">${product.price.toFixed(2)}</span>
                      <span className={`text-[11px] sm:text-xs font-medium px-2 py-0.5 sm:py-1 rounded-md whitespace-nowrap ${product.isService ? 'bg-secondary/10 text-secondary' : 'bg-white/5 text-text-secondary'}`}>
                        {product.isService ? (product.duration || t('nav.services')) : t('pos.leftInStock', { count: product.stock })}
                      </span>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Right Panel: Ticket / Cart */}
      <div className="w-full lg:w-[310px] xl:w-[350px] 2xl:w-[390px] shrink-0 min-w-0 lg:h-full flex flex-col bg-card/30 backdrop-blur-xl relative shadow-2xl border-t lg:border-t-0 border-white/10 overflow-hidden">
        <div className="p-4 xl:p-5 border-b border-white/5 flex justify-between items-center gap-2 bg-card/50">
          <h2 className="text-lg xl:text-xl font-heading font-semibold text-foreground flex items-center gap-2 min-w-0">
            <span className="truncate">{t('pos.currentOrder')}</span>
            <span className="bg-primary/20 text-primary text-xs px-2.5 py-0.5 rounded-full shrink-0">{cart.reduce((s, i) => s + i.quantity, 0)}</span>
          </h2>
          {cart.length > 0 && (
            <button type="button" onClick={clearCart} className="text-xs sm:text-sm text-red-400 hover:text-red-300 hover:underline shrink-0 cursor-pointer">
              {t('pos.clearAll')}
            </button>
          )}
        </div>

        {/* Cart Items */}
        <div className="flex-1 min-h-0 overflow-y-auto p-2 custom-scrollbar">
          <AnimatePresence>
            {cart.length === 0 ? (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="h-full flex flex-col items-center justify-center text-text-secondary opacity-70 p-5 text-center">
                <svg aria-hidden="true" className="w-12 h-12 xl:w-14 xl:h-14 mb-3 opacity-50" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z" />
                </svg>
                <p className="text-sm font-medium">{t('pos.cartEmptyTitle')}</p>
                <p className="text-xs mt-1 leading-relaxed">{t('pos.cartEmptySubtitle')}</p>
              </motion.div>
            ) : (
              <div className="space-y-2 p-1.5">
                {cart.map(item => (
                  <motion.div 
                    key={item.product.id}
                    layout
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.95 }}
                    className="bg-background/80 p-3 rounded-xl border border-white/5 flex flex-col gap-3 group"
                  >
                    <div className="flex justify-between items-start gap-2">
                      <div className="min-w-0">
                        <p className="font-medium text-sm text-foreground line-clamp-1">{item.product.name}</p>
                        <p className="text-xs sm:text-sm text-primary font-bold">${item.product.price.toFixed(2)} <span className="text-text-secondary text-xs font-normal">{t('pos.each')}</span></p>
                      </div>
                      <p className="font-bold text-sm text-foreground shrink-0">${(item.product.price * item.quantity).toFixed(2)}</p>
                    </div>
                    
                    <div className="flex items-center justify-between border-t border-white/5 pt-2.5">
                      <div className="flex items-center gap-1 bg-input rounded-lg border border-white/5 p-1">
                        <button type="button" aria-label={language === 'en' ? 'Decrease quantity' : 'Disminuir cantidad'} onClick={() => updateQuantity(item.product.id!, -1)} className="w-8 h-8 flex items-center justify-center text-text-secondary hover:bg-white/10 rounded-md transition-colors cursor-pointer">
                          <svg aria-hidden="true" className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 12H4" /></svg>
                        </button>
                        <span className="w-9 text-center text-sm font-medium">{item.quantity}</span>
                        <button type="button" aria-label={language === 'en' ? 'Increase quantity' : 'Aumentar cantidad'} onClick={() => updateQuantity(item.product.id!, 1)} disabled={item.quantity >= item.product.stock} className="w-8 h-8 flex items-center justify-center text-text-secondary hover:bg-white/10 rounded-md transition-colors disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed">
                          <svg aria-hidden="true" className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" /></svg>
                        </button>
                      </div>
                      <button type="button" onClick={() => updateQuantity(item.product.id!, -item.quantity)} className="text-xs text-red-400 hover:text-red-300 flex items-center gap-1 px-2 py-1.5 rounded-md hover:bg-red-400/10 transition-all opacity-100 lg:opacity-0 lg:group-hover:opacity-100 cursor-pointer">
                        {t('pos.remove')}
                      </button>
                    </div>
                  </motion.div>
                ))}
              </div>
            )}
          </AnimatePresence>
        </div>

        {/* Totals & Checkout Button */}
        <div className="p-4 xl:p-5 bg-card border-t border-white/10 shadow-[0_-10px_40px_rgba(0,0,0,0.2)] z-10">
          <div className="space-y-2.5 mb-4 xl:mb-5">
            <div className="flex justify-between text-sm text-text-secondary">
              <span>{t('pos.subtotal')}</span>
              <span>${subtotal.toFixed(2)}</span>
            </div>

            {/* Role-based Discount Controls */}
            {canApplyDiscount ? (
              <div className="space-y-1.5 py-1">
                <div className="flex items-center justify-between gap-2 text-xs text-text-secondary">
                  <span className="font-medium text-foreground truncate">
                    {language === 'en' ? 'Authorized discount' : 'Descuento autorizado'}
                  </span>
                  {discountPercent > 0 && (
                    <span className="text-emerald-400 font-bold font-mono shrink-0">
                      -${discountAmount.toFixed(2)} ({discountPercent}%)
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-[1.45fr_1fr_1fr_1fr_1fr] gap-1">
                  {[0, 5, 10, 15, 20].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => setDiscountPercent(pct)}
                      className={`py-1.5 px-1 rounded-lg text-[11px] font-semibold whitespace-nowrap transition-all cursor-pointer ${
                        discountPercent === pct
                          ? 'bg-primary text-background font-bold shadow-sm'
                          : 'bg-white/5 text-text-secondary hover:bg-white/10'
                      }`}
                    >
                      {pct === 0 ? (language === 'en' ? 'None' : 'Sin desc.') : `${pct}%`}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-2 py-1.5 px-2.5 rounded-lg bg-white/[0.02] border border-white/5 text-xs text-text-secondary">
                <span className="truncate">
                  {language === 'en' ? 'Discounts' : 'Descuentos'}
                </span>
                <span className="text-[11px] text-text-secondary/70 shrink-0">
                  {language === 'en' ? 'Manager / Admin' : 'Gerente / Admin'}
                </span>
              </div>
            )}

            <div className="flex justify-between text-sm text-text-secondary">
              <span>{t('pos.tax', { rate: taxRate })}</span>
              <span>${taxAmount.toFixed(2)}</span>
            </div>
            <div className="flex justify-between text-lg xl:text-xl font-bold text-foreground pt-2.5 border-t border-white/5">
              <span>{t('pos.total')}</span>
              <span className="text-primary">${total.toFixed(2)}</span>
            </div>
          </div>

          <button 
            type="button"
            onClick={() => setIsCheckoutOpen(true)}
            disabled={cart.length === 0}
            className="w-full bg-gradient-to-r from-primary to-accent text-background font-bold text-base xl:text-lg py-3.5 xl:py-4 px-4 rounded-2xl hover:shadow-[0_0_30px_rgba(32,201,151,0.5)] hover:-translate-y-0.5 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:translate-y-0 disabled:hover:shadow-none"
          >
            <span className="truncate">{t('pos.chargeTotal', { total: total.toFixed(2) })}</span>
            <svg aria-hidden="true" className="w-5 h-5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" />
            </svg>
          </button>
        </div>
      </div>

      <CheckoutModal 
        isOpen={isCheckoutOpen} 
        onClose={() => setIsCheckoutOpen(false)} 
        onConfirm={handleConfirmPayment}
        total={total}
        loading={isProcessing}
      />

      {user?.currentBusinessId && (
        <CashShiftModal
          isOpen={isShiftModalOpen}
          onClose={() => setIsShiftModalOpen(false)}
          activeShift={activeShift}
          businessId={user.currentBusinessId}
          cashierId={user.uid}
          cashierName={user.displayName || user.email?.split('@')[0] || 'Cajero'}
          userRole={user.role as Role}
          onShiftUpdated={fetchActiveShift}
        />
      )}
    </div>
  );
}
