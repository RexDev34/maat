"use client";

import { useState, useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import { useAuth } from '@/components/auth/AuthProvider';
import { addProduct, updateProduct, uploadProductImage, Product } from '@/lib/inventory';
import { canCreate } from '@/lib/subscriptions';
import LimitReachedModal from '@/components/subscription/LimitReachedModal';
import Barcode from 'react-barcode';
import { useTranslation } from '@/context/LanguageContext';

interface ProductModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  productToEdit?: Product;
}

// Custom Number Input with Modern Spinners
const NumberInput = ({ 
  value, 
  onChange, 
  prefix = "", 
  placeholder = "0", 
  min = 0, 
  step = 1,
  required = false
}: { 
  value: string; 
  onChange: (val: string) => void; 
  prefix?: string; 
  placeholder?: string; 
  min?: number; 
  step?: number;
  required?: boolean;
}) => {
  const handleIncrement = () => {
    const current = parseFloat(value) || 0;
    const newValue = Math.round((current + step) * 100) / 100;
    onChange(newValue.toString());
  };

  const handleDecrement = () => {
    const current = parseFloat(value) || 0;
    const newValue = Math.round((current - step) * 100) / 100;
    if (newValue >= min) {
      onChange(newValue.toString());
    }
  };

  return (
    <div className="relative flex items-center group">
      {prefix && <span className="absolute left-4 z-10 text-text-secondary">{prefix}</span>}
      <input 
        required={required}
        type="number" 
        step={step} 
        min={min} 
        value={value} 
        onChange={(e) => onChange(e.target.value)} 
        className={`w-full bg-input/50 border border-white/5 rounded-xl ${prefix ? 'pl-8' : 'pl-4'} pr-10 py-3 text-foreground focus:border-secondary focus:ring-1 focus:ring-secondary transition-all`} 
        placeholder={placeholder} 
      />
      <div className="absolute right-2 flex flex-col items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
        <button 
          type="button" 
          onClick={handleIncrement}
          className="p-1 text-text-secondary hover:text-primary hover:bg-white/10 rounded-t-md transition-colors"
        >
          <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M5 15l7-7 7 7" />
          </svg>
        </button>
        <button 
          type="button" 
          onClick={handleDecrement}
          className="p-1 text-text-secondary hover:text-primary hover:bg-white/10 rounded-b-md transition-colors"
        >
          <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
          </svg>
        </button>
      </div>
    </div>
  );
};

export default function ProductModal({ isOpen, onClose, onSuccess, productToEdit }: ProductModalProps) {
  const { user } = useAuth();
  const { t } = useTranslation();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [isLimitReached, setIsLimitReached] = useState(false);

  // Form State
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [sku, setSku] = useState('');
  const [price, setPrice] = useState('');
  const [cost, setCost] = useState('');
  const [stock, setStock] = useState('');
  const [minStockAlert, setMinStockAlert] = useState('5');
  const [category, setCategory] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [imageUrl, setImageUrl] = useState('');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState('');

  const fileInputRef = useRef<HTMLInputElement>(null);

  const generateSKU = () => {
    if (!name) {
      const randomStr = Math.random().toString(36).substring(2, 8).toUpperCase();
      const prefix = category ? category.substring(0, 3).toUpperCase() : 'PRD';
      setSku(`${prefix}-${randomStr}`);
      return;
    }

    const words = name.trim().split(/\s+/);
    let generatedSku = '';
    
    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      if (/^[A-Z0-9]+$/.test(w)) {
         if (i === words.length - 1 && generatedSku.length > 0) {
           generatedSku += '-' + w;
         } else {
           generatedSku += w;
         }
      } else if (w.toLowerCase() === 'iphone') {
         generatedSku += 'iPh';
      } else if (w.toLowerCase() === 'ipad') {
         generatedSku += 'iPd';
      } else if (/\d/.test(w)) {
         generatedSku += w;
      } else {
         generatedSku += w.charAt(0).toUpperCase();
      }
    }
    
    setSku(generatedSku);
  };

  const printBarcode = () => {
    const printWindow = window.open('', '_blank');
    if (printWindow) {
      const barcodeHtml = document.getElementById('barcode-container')?.innerHTML || '';
      printWindow.document.write(`
        <html>
          <head>
            <title>${t('inventory.barcodeModalTitle')} - ${sku}</title>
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

  // Initialize form if editing
  useEffect(() => {
    if (productToEdit) {
      setName(productToEdit.name);
      setDescription(productToEdit.description || '');
      setSku(productToEdit.sku);
      setPrice(productToEdit.price.toString());
      setCost(productToEdit.cost ? productToEdit.cost.toString() : '');
      setStock(productToEdit.stock.toString());
      setMinStockAlert(productToEdit.minStockAlert ? productToEdit.minStockAlert.toString() : '5');
      setCategory(productToEdit.category || '');
      setIsActive(productToEdit.isActive);
      setImageUrl(productToEdit.imageUrl || '');
      setImagePreview(productToEdit.imageUrl || '');
      setImageFile(null);
    } else {
      setName('');
      setDescription('');
      setSku('');
      setPrice('');
      setCost('');
      setStock('');
      setMinStockAlert('5');
      setCategory('');
      setIsActive(true);
      setImageUrl('');
      setImagePreview('');
      setImageFile(null);
    }
  }, [productToEdit, isOpen]);

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setImageFile(file);
      setImagePreview(URL.createObjectURL(file));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.currentBusinessId) return;
    
    setLoading(true);
    setError('');
    
    try {
      let finalImageUrl = imageUrl;
      
      if (imageFile) {
        finalImageUrl = await uploadProductImage(user.currentBusinessId, imageFile);
      }

      const productData = {
        name,
        description,
        sku,
        price: parseFloat(price) || 0,
        cost: parseFloat(cost) || 0,
        stock: parseInt(stock) || 0,
        minStockAlert: parseInt(minStockAlert) || 0,
        category,
        isActive,
        imageUrl: finalImageUrl
      };

      if (productToEdit?.id) {
        await updateProduct(user.currentBusinessId, productToEdit.id, productData);
      } else {
        const hasPermission = await canCreate(user.currentBusinessId, 'products');
        if (!hasPermission) {
          setIsLimitReached(true);
          setLoading(false);
          return;
        }
        await addProduct(user.currentBusinessId, productData);
      }
      
      onSuccess();
    } catch (err: any) {
      setError(err.message || 'Error saving product');
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6">
        <motion.div 
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="absolute inset-0 bg-background/80 backdrop-blur-sm"
          onClick={onClose}
        />

        <motion.div 
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 20 }}
          className="relative w-full max-w-2xl bg-card glass-panel border border-white/10 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        >
          <div className="p-6 border-b border-white/5 flex items-center justify-between sticky top-0 bg-card/80 backdrop-blur-md z-10">
            <h2 className="text-xl font-semibold text-foreground truncate min-w-0 pr-4">
              {productToEdit ? t('inventory.modalEditTitle') : t('inventory.modalAddTitle')}
            </h2>
            <button onClick={onClose} className="p-2 text-text-secondary hover:text-foreground hover:bg-white/5 rounded-full transition-all shrink-0">
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          <div className="p-6 overflow-y-auto flex-1 custom-scrollbar">
            {error && (
              <div className="mb-6 p-4 rounded-xl bg-red-500/10 border border-red-500/20 text-red-500 text-sm">
                {error}
              </div>
            )}

            <form id="productForm" onSubmit={handleSubmit} className="space-y-6">
              
              {/* Image Upload */}
              <div className="flex flex-col items-center sm:items-start sm:flex-row gap-6 mb-6">
                <div 
                  className="relative w-32 h-32 rounded-2xl border-2 border-dashed border-white/20 bg-input/50 flex flex-col items-center justify-center overflow-hidden cursor-pointer hover:border-primary/50 transition-colors group"
                  onClick={() => fileInputRef.current?.click()}
                >
                  {imagePreview ? (
                    <>
                      <img src={imagePreview} alt="Preview" className="w-full h-full object-cover" />
                      <div className="absolute inset-0 bg-black/50 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                        <svg className="w-8 h-8 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
                        </svg>
                      </div>
                    </>
                  ) : (
                    <div className="text-text-secondary flex flex-col items-center group-hover:text-primary transition-colors">
                      <svg className="w-8 h-8 mb-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                      </svg>
                      <span className="text-xs font-medium">{t('inventory.addPhoto')}</span>
                    </div>
                  )}
                  <input 
                    type="file" 
                    accept="image/*" 
                    className="hidden" 
                    ref={fileInputRef}
                    onChange={handleImageChange}
                  />
                </div>
                <div className="flex-1 space-y-2">
                  <h3 className="text-sm font-semibold text-primary uppercase tracking-wider">{t('inventory.productImageTitle')}</h3>
                  <p className="text-xs text-text-secondary max-w-sm">{t('inventory.productImageHint')}</p>
                </div>
              </div>

              {/* Basic Info */}
              <div className="space-y-4">
                <h3 className="text-sm font-semibold text-primary uppercase tracking-wider">{t('inventory.basicInfo')}</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="md:col-span-2">
                    <label className="block text-sm font-medium text-text-secondary mb-1.5 min-h-[22px] flex items-center">{t('inventory.productName')}</label>
                    <input required type="text" value={name} onChange={(e) => setName(e.target.value)} className="w-full bg-input/50 border border-white/5 rounded-xl px-4 py-3 text-foreground focus:border-secondary focus:ring-1 focus:ring-secondary transition-all" placeholder={t('inventory.productNamePlaceholder')} />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-text-secondary mb-1.5 min-h-[22px] flex items-center">{t('inventory.skuLabel')}</label>
                    <div className="flex gap-2">
                      <input required type="text" value={sku} onChange={(e) => setSku(e.target.value)} className="w-full bg-input/50 border border-white/5 rounded-xl px-4 py-3 text-foreground focus:border-secondary focus:ring-1 focus:ring-secondary transition-all" placeholder={t('inventory.skuPlaceholder')} />
                      <button type="button" onClick={generateSKU} className="px-4 bg-primary/10 text-primary hover:bg-primary/20 transition-colors rounded-xl font-medium border border-primary/20 shrink-0">
                        {t('inventory.generateSku')}
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-text-secondary mb-1.5 min-h-[22px] flex items-center">{t('inventory.categoryLabel')}</label>
                    <input type="text" value={category} onChange={(e) => setCategory(e.target.value)} className="w-full bg-input/50 border border-white/5 rounded-xl px-4 py-3 text-foreground focus:border-secondary focus:ring-1 focus:ring-secondary transition-all" placeholder={t('inventory.categoryPlaceholder')} />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-sm font-medium text-text-secondary mb-1.5 min-h-[22px] flex items-center">{t('inventory.descriptionLabel')}</label>
                    <textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} className="w-full bg-input/50 border border-white/5 rounded-xl px-4 py-3 text-foreground focus:border-secondary focus:ring-1 focus:ring-secondary transition-all resize-none" placeholder={t('inventory.descriptionPlaceholder')} />
                  </div>
                </div>
                
                {/* Barcode Preview */}
                {sku && (
                  <div className="mt-4 p-6 rounded-xl bg-black/40 border border-white/5 flex flex-col items-center justify-center gap-4">
                    <h3 className="text-sm font-semibold text-primary uppercase tracking-wider w-full text-center mb-2">{t('inventory.barcodePreview')}</h3>
                    <div className="bg-white p-4 rounded-xl flex items-center justify-center" id="barcode-container">
                      <Barcode value={sku} width={1.8} height={50} displayValue={true} background="#ffffff" lineColor="#000000" fontSize={14} margin={0} />
                    </div>
                    <button type="button" onClick={printBarcode} className="mt-2 px-6 py-2.5 bg-primary/20 text-primary border border-primary/30 rounded-full font-medium hover:bg-primary/30 transition-colors flex items-center gap-2">
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" /></svg>
                      {t('inventory.printLabel')}
                    </button>
                  </div>
                )}
              </div>

              {/* Pricing */}
              <div className="space-y-4 pt-4 border-t border-white/5">
                <h3 className="text-sm font-semibold text-primary uppercase tracking-wider">{t('inventory.pricingSection')}</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-text-secondary mb-1.5 min-h-[22px] flex items-center">{t('inventory.sellingPrice')}</label>
                    <NumberInput required value={price} onChange={setPrice} prefix="$" placeholder="0.00" step={0.50} />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-text-secondary mb-1.5 min-h-[22px] flex items-center">{t('inventory.costPrice')}</label>
                    <NumberInput value={cost} onChange={setCost} prefix="$" placeholder="0.00" step={0.50} />
                  </div>
                </div>
              </div>

              {/* Inventory */}
              <div className="space-y-4 pt-4 border-t border-white/5">
                <h3 className="text-sm font-semibold text-primary uppercase tracking-wider">{t('inventory.inventorySection')}</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-text-secondary mb-1.5 min-h-[22px] flex items-center">{t('inventory.currentStock')}</label>
                    <NumberInput required value={stock} onChange={setStock} placeholder="0" step={1} />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-text-secondary mb-1.5 min-h-[22px] flex items-center">{t('inventory.minStockAlert')}</label>
                    <NumberInput required value={minStockAlert} onChange={setMinStockAlert} placeholder="5" step={1} />
                  </div>
                </div>
              </div>
              
              {/* Status */}
              <div className="pt-4 border-t border-white/5">
                <label className="flex items-center gap-3 cursor-pointer">
                  <div className="relative">
                    <input type="checkbox" className="sr-only" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
                    <div className={`block w-14 h-8 rounded-full transition-colors ${isActive ? 'bg-primary' : 'bg-white/10'}`}></div>
                    <div className={`absolute left-1 top-1 bg-white w-6 h-6 rounded-full transition-transform ${isActive ? 'translate-x-6' : 'translate-x-0'}`}></div>
                  </div>
                  <div className="text-sm">
                    <p className="font-medium text-foreground">{t('inventory.activeStatus')}</p>
                    <p className="text-text-secondary text-xs">{t('inventory.activeStatusDesc')}</p>
                  </div>
                </label>
              </div>

            </form>
          </div>

          {/* Footer */}
          <div className="p-6 border-t border-white/5 bg-card/80 backdrop-blur-md flex justify-end gap-3 shrink-0">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="min-w-[110px] h-11 px-5 rounded-xl font-medium text-sm text-text-secondary hover:text-foreground hover:bg-white/5 transition-all flex items-center justify-center text-center shrink-0"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              form="productForm"
              disabled={loading}
              className="min-w-[170px] h-11 bg-gradient-to-r from-primary to-accent text-background font-semibold px-6 rounded-xl hover:shadow-[0_0_20px_rgba(32,201,151,0.4)] hover:-translate-y-0.5 transition-all disabled:opacity-50 flex items-center justify-center text-center shrink-0"
            >
              {loading ? (
                <div className="w-5 h-5 border-2 border-background border-t-transparent rounded-full animate-spin"></div>
              ) : (
                t('inventory.saveProduct')
              )}
            </button>
          </div>
        </motion.div>
      </div>

      <LimitReachedModal 
        isOpen={isLimitReached} 
        onClose={() => setIsLimitReached(false)} 
        resourceName="products" 
      />
    </>
  );
}
