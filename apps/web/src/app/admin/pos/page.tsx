"use client";

import { useState, useEffect } from 'react';
import { useAuth } from '@/components/auth/AuthProvider';
import { getProducts, Product } from '@/lib/inventory';
import { getServices } from '@/lib/services';
import { getBusinessSettings, BusinessSettings } from '@/lib/business';
import { processSale, CartItem, PaymentMethod, uploadReceiptImage, Sale } from '@/lib/sales';
import CheckoutModal from '@/components/pos/CheckoutModal';
import TransactionReceiptModal from '@/components/pos/TransactionReceiptModal';
import { motion, AnimatePresence } from 'framer-motion';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';

export default function POSPage() {
  const { user } = useAuth();
  const [items, setItems] = useState<any[]>([]);
  const [settings, setSettings] = useState<BusinessSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  
  // Cart State
  const [cart, setCart] = useState<CartItem[]>([]);
  
  // Checkout State
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [lastSaleId, setLastSaleId] = useState<string | null>(null);
  const [lastSaleData, setLastSaleData] = useState<Sale | null>(null);

  const fetchItems = async () => {
    if (!user?.currentBusinessId) return;
    setLoading(true);
    try {
      const [productsData, servicesData] = await Promise.all([
        getProducts(user.currentBusinessId),
        getServices(user.currentBusinessId)
      ]);
      
      const activeProducts = productsData
        .filter(p => p.isActive && p.stock > 0)
        .map(p => ({ ...p, isService: false }));
        
      const validServices = servicesData
        .filter(s => {
          if (!s.expiresAt) return true;
          return new Date() <= s.expiresAt;
        })
        .map(s => ({ ...s, isService: true, stock: Infinity }));
        
      setItems([...activeProducts, ...validServices]);
      
      const bSettings = await getBusinessSettings(user.currentBusinessId);
      if (bSettings) setSettings(bSettings);
    } catch (err) {
      console.error("Error fetching data:", err);
    }
    setLoading(false);
  };

  useEffect(() => {
    fetchItems();
  }, [user?.currentBusinessId]);

  // Cart Logic
  const addToCart = (product: any) => {
    setCart(prev => {
      const existing = prev.find(item => item.product.id === product.id);
      if (existing) {
        // Enforce stock limit (services have Infinity stock)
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
        if (!item.product.isService && newQ > item.product.stock) return item; // Can't exceed stock
        return { ...item, quantity: newQ };
      }
      return item;
    }).filter(item => item.quantity > 0));
  };

  const clearCart = () => setCart([]);

  // Math
  const subtotal = cart.reduce((sum, item) => sum + (item.product.price * item.quantity), 0);
  const taxRate = settings?.taxRate || 0;
  const taxAmount = subtotal * (taxRate / 100);
  const total = subtotal + taxAmount;

  // Checkout
  const handleConfirmPayment = async (
    paymentMethod: PaymentMethod, 
    amountPaid: number, 
    change: number, 
    receiptFile?: File,
    customerId?: string,
    customerName?: string
  ) => {
    if (!user?.currentBusinessId || !user.uid) return;
    
    setIsProcessing(true);
    try {
      let receiptUrl;
      if (receiptFile) {
        receiptUrl = await uploadReceiptImage(user.currentBusinessId, receiptFile);
      }
      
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
        receiptUrl
      );
      
      // Save data for the receipt view
      setLastSaleData({
        folio: 0, // Will be queried in a real app or just use ID for now in UI if folio is not returned. Wait, we can fetch it, but let's just pass what we have.
        items: cart.map(item => ({
          productId: item.product.id!,
          name: item.product.name,
          price: item.product.price,
          cost: item.product.cost,
          quantity: item.quantity,
          total: item.product.price * item.quantity
        })),
        subtotal, tax: taxAmount, total,
        paymentMethod, amountPaid, change, cashierId: user.uid,
        customerName
      } as Sale);
      
      setLastSaleId(saleId);
      clearCart();
      setIsCheckoutOpen(false);
      // Re-fetch items to get updated stock
      fetchItems();
    } catch (err) {
      console.error("Failed to process sale:", err);
      alert("Failed to process sale. Please try again.");
    }
    setIsProcessing(false);
  };

  const filteredItems = items.filter(p => {
    const searchString = search.toLowerCase();
    const matchesSearch = p.name.toLowerCase().includes(searchString) || (p.sku && p.sku.toLowerCase().includes(searchString));
    const matchesCategory = categoryFilter ? p.category === categoryFilter : true;
    return matchesSearch && matchesCategory;
  });

  const categories = Array.from(new Set(items.map(p => p.category))).filter(Boolean);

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
    <div className="h-[calc(100vh-80px)] lg:h-screen flex flex-col lg:flex-row overflow-hidden">
      
      {/* Left Panel: Catalog (70%) */}
      <div className="flex-1 flex flex-col h-full bg-background border-r border-white/5">
        {/* Search & Filters */}
        <div className="p-4 border-b border-white/5 bg-background/95 backdrop-blur-sm z-10 space-y-4">
          <div className="relative">
            <svg className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-text-secondary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <input 
              type="text" 
              placeholder="Search by name or barcode (SKU)..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full bg-input/80 border border-white/5 rounded-2xl pl-12 pr-4 py-4 text-lg text-foreground focus:border-primary focus:ring-1 focus:ring-primary transition-all shadow-inner"
              autoFocus
            />
          </div>
          
          
          <div className="flex items-center justify-between gap-4">
            <div className="flex gap-2 overflow-x-auto pb-2 custom-scrollbar flex-1">
              <button 
                onClick={() => setCategoryFilter('')}
                className={`px-5 py-2 rounded-full whitespace-nowrap font-medium transition-all ${categoryFilter === '' ? 'bg-primary text-background shadow-md' : 'bg-white/5 text-text-secondary hover:bg-white/10'}`}
              >
                All Products
              </button>
              {categories.map(cat => (
                <button 
                  key={cat}
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-5 py-2 rounded-full whitespace-nowrap font-medium transition-all ${categoryFilter === cat ? 'bg-primary text-background shadow-md' : 'bg-white/5 text-text-secondary hover:bg-white/10'}`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="flex items-center bg-white/5 rounded-xl p-1 shrink-0 pb-2">
              <button 
                onClick={() => setViewMode('grid')}
                className={`p-2 rounded-lg transition-all ${viewMode === 'grid' ? 'bg-primary text-background shadow-md' : 'text-text-secondary hover:text-foreground'}`}
              >
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
                </svg>
              </button>
              <button 
                onClick={() => setViewMode('list')}
                className={`p-2 rounded-lg transition-all ${viewMode === 'list' ? 'bg-primary text-background shadow-md' : 'text-text-secondary hover:text-foreground'}`}
              >
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              </button>
            </div>
          </div>
        </div>

        {/* Product Grid */}
        <div className="flex-1 overflow-y-auto p-4 custom-scrollbar bg-white/[0.01]">
          {loading ? (
            <div className="h-full flex items-center justify-center text-text-secondary">
              <div className="animate-spin w-8 h-8 border-2 border-primary border-t-transparent rounded-full mr-3"></div>
              Loading catalog...
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="h-full flex items-center justify-center text-text-secondary text-lg">
              No items found.
            </div>
          ) : (
            <div className={viewMode === 'grid' ? "grid grid-cols-2 md:grid-cols-3 2xl:grid-cols-4 gap-5" : "flex flex-col gap-3"}>
              {filteredItems.map(product => (
                <button
                  key={product.id}
                  onClick={() => addToCart(product)}
                  className={`group bg-card border border-white/5 rounded-2xl p-4 text-left hover:border-primary/50 hover:bg-primary/5 transition-all flex relative overflow-hidden ${viewMode === 'grid' ? 'flex-col h-full' : 'flex-row items-center gap-4'}`}
                >
                  {product.isPromo && (
                    <div className="absolute top-0 right-0 overflow-hidden w-[80px] h-[80px] pointer-events-none z-10">
                      <div className="absolute transform rotate-45 bg-gradient-to-r from-pink-500 to-red-500 text-white text-[10px] font-bold py-0.5 right-[-25px] top-[12px] w-[100px] text-center shadow-md uppercase tracking-wider">
                        Promo
                      </div>
                    </div>
                  )}
                  <div className={`${viewMode === 'grid' ? 'w-full aspect-square mb-4' : 'w-16 h-16 shrink-0'} rounded-xl bg-white/5 flex items-center justify-center text-text-secondary group-hover:bg-primary/10 transition-colors overflow-hidden relative`}>
                    {product.imageUrl ? (
                      <img src={product.imageUrl} alt={product.name} className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500" />
                    ) : (
                      <svg className={`${viewMode === 'grid' ? 'w-8 h-8' : 'w-6 h-6'} group-hover:text-primary transition-colors`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
                      </svg>
                    )}
                  </div>
                  
                  <div className={`flex flex-col ${viewMode === 'grid' ? 'flex-1' : 'flex-1 justify-center'}`}>
                    <h3 className="font-medium text-foreground line-clamp-2 mb-1">{product.name}</h3>
                    <p className={`text-xs font-mono truncate w-full mb-3 ${product.isService ? 'text-secondary font-semibold' : 'text-text-secondary'}`}>
                      {product.isService ? '★ SERVICE' : product.sku}
                    </p>
                    <div className="mt-auto flex flex-wrap items-center justify-between w-full gap-2">
                      <span className="text-lg font-bold text-primary truncate max-w-[70%]">${product.price.toFixed(2)}</span>
                      <span className={`text-xs font-medium px-2 py-1 rounded-md whitespace-nowrap ${product.isService ? 'bg-secondary/10 text-secondary' : 'bg-white/5 text-text-secondary'}`}>
                        {product.isService ? (product.duration || 'Service') : `${product.stock} left`}
                      </span>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Right Panel: Ticket / Cart (30%) */}
      <div className="w-full lg:w-[400px] h-full flex flex-col bg-card/30 backdrop-blur-xl relative shadow-2xl">
        <div className="p-6 border-b border-white/5 flex justify-between items-center bg-card/50">
          <h2 className="text-xl font-heading font-semibold text-foreground flex items-center gap-2">
            Current Order
            <span className="bg-primary/20 text-primary text-xs px-2.5 py-1 rounded-full">{cart.reduce((s, i) => s + i.quantity, 0)}</span>
          </h2>
          {cart.length > 0 && (
            <button onClick={clearCart} className="text-sm text-red-400 hover:text-red-300 hover:underline">
              Clear All
            </button>
          )}
        </div>

        {/* Cart Items */}
        <div className="flex-1 overflow-y-auto p-2 custom-scrollbar">
          <AnimatePresence>
            {cart.length === 0 ? (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="h-full flex flex-col items-center justify-center text-text-secondary opacity-50 p-8 text-center">
                <svg className="w-16 h-16 mb-4 opacity-50" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z" />
                </svg>
                <p>Your cart is empty.</p>
                <p className="text-sm">Scan a barcode or select products to add.</p>
              </motion.div>
            ) : (
              <div className="space-y-2 p-2">
                {cart.map(item => (
                  <motion.div 
                    key={item.product.id}
                    layout
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.95 }}
                    className="bg-background/80 p-3 rounded-xl border border-white/5 flex flex-col gap-3 group"
                  >
                    <div className="flex justify-between items-start">
                      <div>
                        <p className="font-medium text-foreground line-clamp-1">{item.product.name}</p>
                        <p className="text-sm text-primary font-bold">${item.product.price.toFixed(2)} <span className="text-text-secondary text-xs font-normal">/ea</span></p>
                      </div>
                      <p className="font-bold text-foreground">${(item.product.price * item.quantity).toFixed(2)}</p>
                    </div>
                    
                    <div className="flex items-center justify-between border-t border-white/5 pt-3">
                      <div className="flex items-center gap-1 bg-input rounded-lg border border-white/5 p-1">
                        <button onClick={() => updateQuantity(item.product.id!, -1)} className="w-8 h-8 flex items-center justify-center text-text-secondary hover:bg-white/10 rounded-md transition-colors">
                          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 12H4" /></svg>
                        </button>
                        <span className="w-10 text-center font-medium">{item.quantity}</span>
                        <button onClick={() => updateQuantity(item.product.id!, 1)} disabled={item.quantity >= item.product.stock} className="w-8 h-8 flex items-center justify-center text-text-secondary hover:bg-white/10 rounded-md transition-colors disabled:opacity-30">
                          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" /></svg>
                        </button>
                      </div>
                      <button onClick={() => updateQuantity(item.product.id!, -item.quantity)} className="text-xs text-red-400 hover:text-red-300 flex items-center gap-1 px-2 py-1.5 rounded-md hover:bg-red-400/10 transition-all opacity-0 group-hover:opacity-100">
                        Remove
                      </button>
                    </div>
                  </motion.div>
                ))}
              </div>
            )}
          </AnimatePresence>
        </div>

        {/* Totals & Checkout Button */}
        <div className="p-6 bg-card border-t border-white/10 shadow-[0_-10px_40px_rgba(0,0,0,0.2)] z-10">
          <div className="space-y-3 mb-6">
            <div className="flex justify-between text-text-secondary">
              <span>Subtotal</span>
              <span>${subtotal.toFixed(2)}</span>
            </div>
            <div className="flex justify-between text-text-secondary">
              <span>Tax ({taxRate}%)</span>
              <span>${taxAmount.toFixed(2)}</span>
            </div>
            <div className="flex justify-between text-xl font-bold text-foreground pt-3 border-t border-white/5">
              <span>Total</span>
              <span className="text-primary">${total.toFixed(2)}</span>
            </div>
          </div>

          <button 
            onClick={() => setIsCheckoutOpen(true)}
            disabled={cart.length === 0}
            className="w-full bg-gradient-to-r from-primary to-accent text-background font-bold text-xl py-5 rounded-2xl hover:shadow-[0_0_30px_rgba(32,201,151,0.5)] hover:-translate-y-1 transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:hover:translate-y-0 disabled:hover:shadow-none"
          >
            Charge ${total.toFixed(2)}
            <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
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
    </div>
  );
}
