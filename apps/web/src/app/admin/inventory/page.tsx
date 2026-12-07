"use client";

import { OverLimitBadge, overLimitReason } from '@/components/plan/OverLimitBadge';
import { useState, useEffect } from 'react';
import { useAuth } from '@/components/auth/AuthProvider';
import { getProducts, Product, deleteProduct } from '@/lib/inventory';
import { hasPermission, Role } from '@/lib/rbac';
import ProductModal from '@/components/inventory/ProductModal';
import BatchLabelPrintModal from '@/components/inventory/BatchLabelPrintModal';
import { motion, AnimatePresence } from 'framer-motion';
import Barcode from 'react-barcode';
import { CustomSelect } from '@/components/ui/CustomSelect';
import { ScrollIndicatorArea } from '@/components/ui/ScrollIndicatorArea';
import { useTranslation } from '@/context/LanguageContext';
import { useAlertModal } from '@/context/AlertModalContext';

export default function InventoryPage() {
  const { user } = useAuth();
  const { t } = useTranslation();
  const { showAlert, showConfirm } = useAlertModal();
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  
  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | undefined>(undefined);
  const [viewBarcodeProduct, setViewBarcodeProduct] = useState<Product | null>(null);
  const [isBatchPrintOpen, setIsBatchPrintOpen] = useState(false);

  const escapeHtml = (value: string) =>
    value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

  const printBarcode = (sku: string) => {
    const printWindow = window.open('', '_blank', 'noopener,noreferrer');
    if (printWindow) {
      printWindow.opener = null;
      const barcodeHtml = document.getElementById('barcode-container-print')?.innerHTML || '';
      const safeTitle = escapeHtml(`${t('inventory.barcodeModalTitle')} - ${sku}`);
      printWindow.document.write(`
        <html>
          <head>
            <title>${safeTitle}</title>
            <style>
              body { display: flex; justify-content: center; align-items: center; height: 100vh; margin: 0; }
              @media print {
                @page { margin: 0; size: auto; }
                body { margin: 1cm; }
              }
            </style>
          </head>
          <body>
            ${barcodeHtml}
            <script>
              window.onload = () => {
                window.print();
                setTimeout(() => window.close(), 500);
              }
            </script>
          </body>
        </html>
      `);
      printWindow.document.close();
    }
  };

  const fetchProducts = async () => {
    if (!user?.currentBusinessId) return;
    setLoading(true);
    try {
      const data = await getProducts(user.currentBusinessId);
      setProducts(data);
    } catch (err) {
      console.error("Error fetching products:", err);
    }
    setLoading(false);
  };

  useEffect(() => {
    fetchProducts();
  }, [user?.currentBusinessId]);

  const handleCreate = () => {
    setEditingProduct(undefined);
    setIsModalOpen(true);
  };

  const handleEdit = (product: Product) => {
    const readOnly = overLimitReason(product);
    if (readOnly) {
      void showAlert({ type: 'warning', message: readOnly });
      return;
    }
    setEditingProduct(product);
    setIsModalOpen(true);
  };

  const handleDelete = async (productId: string) => {
    if (!user?.currentBusinessId || !productId) return;
    const confirmed = await showConfirm({
      message: t('inventory.confirmDelete'),
      isDestructive: true,
    });
    if (confirmed) {
      await deleteProduct(user.currentBusinessId, productId);
      fetchProducts();
    }
  };

  const filteredProducts = products.filter(p => 
    (p.name.toLowerCase().includes(search.toLowerCase()) || 
    p.sku.toLowerCase().includes(search.toLowerCase())) &&
    (selectedCategory === '' || p.category === selectedCategory)
  );

  return (
    <div className="p-4 md:p-8 space-y-8">
      
      {/* Header section */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-3xl font-heading font-semibold">{t('inventory.title')}</h1>
          <p className="text-text-secondary mt-1">{t('inventory.subtitle')}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 w-full md:w-auto">
          <button
            type="button"
            onClick={() => setIsBatchPrintOpen(true)}
            className="flex-1 sm:flex-initial bg-white/5 border border-white/10 hover:bg-white/10 text-foreground font-semibold py-2.5 px-4 rounded-xl transition-all flex items-center justify-center gap-2 cursor-pointer text-xs sm:text-sm whitespace-nowrap"
          >
            <svg className="w-4 h-4 text-primary shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" />
            </svg>
            {t('inventory.printBatchLabels')}
          </button>
          {hasPermission(user?.role as Role, 'MANAGE_INVENTORY') && (
            <button 
              onClick={handleCreate}
              className="flex-1 sm:flex-initial bg-primary text-background font-semibold py-2.5 px-5 rounded-xl hover:shadow-[0_0_15px_rgba(32,201,151,0.3)] transition-all flex items-center justify-center gap-2 cursor-pointer text-xs sm:text-sm whitespace-nowrap"
            >
              <svg className="w-5 h-5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
              </svg>
              {t('inventory.addProduct')}
            </button>
          )}
        </div>
      </div>

      {/* Toolbar */}
      <div className="flex flex-col md:flex-row gap-4">
        <div className="relative flex-1 max-w-md">
          <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-text-secondary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
             <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
          <input 
            type="text" 
            placeholder={t('inventory.searchPlaceholder')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full bg-input/50 border border-white/10 rounded-xl pl-10 pr-4 py-2.5 text-foreground focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all"
          />
        </div>
        <CustomSelect 
          value={selectedCategory}
          onChange={setSelectedCategory}
          options={[
            { value: '', label: t('inventory.allCategories') },
            ...Array.from(new Set(products.map(p => p.category).filter(Boolean))).map(cat => ({ value: cat, label: cat }))
          ]}
          className="w-full md:w-64 shrink-0"
        />
      </div>

      {/* Data Table */}
      <div className="glass-panel rounded-2xl border border-white/5 overflow-hidden">
        <ScrollIndicatorArea direction="horizontal" fadeFromClass="from-[#101620]/90">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/5 bg-white/[0.02]">
                <th className="px-6 py-4 font-medium text-text-secondary text-sm">{t('inventory.colProduct')}</th>
                <th className="px-6 py-4 font-medium text-text-secondary text-sm">{t('inventory.colSku')}</th>
                <th className="px-6 py-4 font-medium text-text-secondary text-sm">{t('inventory.colCategory')}</th>
                <th className="px-6 py-4 font-medium text-text-secondary text-sm">{t('inventory.colPrice')}</th>
                <th className="px-6 py-4 font-medium text-text-secondary text-sm">{t('inventory.colStock')}</th>
                {hasPermission(user?.role as Role, 'MANAGE_INVENTORY') && (
                  <th className="px-6 py-4 font-medium text-text-secondary text-sm text-right">{t('inventory.colActions')}</th>
                )}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-6 py-8 text-center text-text-secondary">
                    <div className="animate-pulse flex flex-col items-center gap-2">
                      <div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin"></div>
                      {t('inventory.loadingInventory')}
                    </div>
                  </td>
                </tr>
              ) : filteredProducts.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center text-text-secondary">
                    {t('inventory.noProducts')}
                  </td>
                </tr>
              ) : (
                filteredProducts.map((product) => (
                  <tr key={product.id} className="border-b border-white/5 hover:bg-white/[0.02] transition-colors">
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-lg bg-white/5 flex items-center justify-center text-primary border border-white/5 overflow-hidden shrink-0">
                          {product.imageUrl ? (
                            <img src={product.imageUrl} alt={product.name} className="w-full h-full object-cover" />
                          ) : (
                            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
                            </svg>
                          )}
                        </div>
                        <div>
                          <p className="font-medium text-foreground">{product.name}</p>
                          <p className="text-xs text-text-secondary truncate max-w-[200px]">{product.description || t('inventory.noDescription')}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4 text-sm font-mono text-text-secondary">
                      {product.sku} <OverLimitBadge record={product} />
                    </td>
                    <td className="px-6 py-4 text-sm">
                      <span className="px-2.5 py-1 rounded-full bg-white/5 border border-white/10 text-xs">
                        {product.category || t('inventory.uncategorized')}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-sm">${product.price.toFixed(2)}</td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-2">
                        <div className={`w-2 h-2 rounded-full ${product.stock <= product.minStockAlert ? 'bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.5)]' : 'bg-green-500 shadow-[0_0_8px_rgba(34,197,94,0.5)]'}`}></div>
                        <span className={`text-sm ${product.stock <= product.minStockAlert ? 'text-red-400 font-medium' : 'text-text-secondary'}`}>
                          {product.stock}
                        </span>
                      </div>
                    </td>
                    {hasPermission(user?.role as Role, 'MANAGE_INVENTORY') && (
                      <td className="px-6 py-4 text-right">
                        <div className="flex justify-end gap-2">
                          <button 
                            onClick={() => setViewBarcodeProduct(product)}
                            className="p-2 text-text-secondary hover:text-primary hover:bg-primary/10 rounded-lg transition-all"
                            title={t('inventory.viewBarcode')}
                          >
                            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
                              <path d="M4 6h2v12H4V6zm3 0h1v12H7V6zm2 0h3v12H9V6zm4 0h1v12h-1V6zm2 0h3v12h-3V6zm4 0h2v12h-2V6z" />
                            </svg>
                          </button>
                          <button 
                            onClick={() => handleEdit(product)}
                            aria-disabled={Boolean(product.overLimit)}
                            className="p-2 text-text-secondary hover:text-primary hover:bg-primary/10 rounded-lg transition-all"
                            title={t('inventory.editProduct')}
                          >
                            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                            </svg>
                          </button>
                          <button 
                            onClick={() => product.id && handleDelete(product.id)}
                            className="p-2 text-text-secondary hover:text-red-400 hover:bg-red-400/10 rounded-lg transition-all"
                            title={t('inventory.deleteProduct')}
                          >
                            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                            </svg>
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </ScrollIndicatorArea>
      </div>

      {/* Product Modal */}
      <AnimatePresence>
        {isModalOpen && (
          <ProductModal 
            isOpen={isModalOpen}
            onClose={() => setIsModalOpen(false)}
            onSuccess={() => {
              setIsModalOpen(false);
              fetchProducts();
            }}
            productToEdit={editingProduct}
          />
        )}
      </AnimatePresence>

      <BatchLabelPrintModal
        isOpen={isBatchPrintOpen}
        onClose={() => setIsBatchPrintOpen(false)}
        products={products}
        businessName={user?.memberships?.find(m => m.businessId === user?.currentBusinessId)?.businessName || 'MAAT'}
      />

      {/* Barcode View Modal */}
      <AnimatePresence>
        {viewBarcodeProduct && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <div className="absolute inset-0 bg-background/80 backdrop-blur-sm" onClick={() => setViewBarcodeProduct(null)} />
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="relative glass-panel border border-white/10 rounded-2xl p-6 sm:p-8 flex flex-col items-center w-full max-w-sm max-h-[90dvh] overflow-y-auto custom-scrollbar"
            >
              <h3 className="text-lg font-heading font-semibold mb-1 text-center">{viewBarcodeProduct.name}</h3>
              <p className="text-sm text-text-secondary mb-6 text-center">SKU: {viewBarcodeProduct.sku}</p>
              
              <div className="bg-white p-4 sm:p-6 rounded-xl flex items-center justify-center mb-6 w-full overflow-x-auto" id="barcode-container-print">
                <Barcode value={viewBarcodeProduct.sku} width={1.8} height={60} displayValue={true} background="#ffffff" lineColor="#000000" fontSize={14} margin={0} />
              </div>
              
              <div className="flex gap-3 w-full">
                <button onClick={() => setViewBarcodeProduct(null)} className="flex-1 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 transition-colors font-medium">
                  {t('common.close')}
                </button>
                <button onClick={() => printBarcode(viewBarcodeProduct.sku)} className="flex-1 py-2.5 bg-primary text-background rounded-xl font-medium hover:opacity-90 flex justify-center items-center gap-2">
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" /></svg>
                  {t('common.print')}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

    </div>
  );
}
