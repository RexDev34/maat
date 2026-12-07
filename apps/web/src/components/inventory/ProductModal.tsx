"use client";

import { useState, useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import { useAuth } from '@/components/auth/AuthProvider';
import { addProduct, updateProduct, uploadProductImage, Product, NICHE_SCHEMAS } from '@/lib/inventory';
import { canCreate } from '@/lib/subscriptions';
import LimitReachedModal from '@/components/subscription/LimitReachedModal';
import Barcode from 'react-barcode';
import QRCode from 'qrcode';
import { useTranslation } from '@/context/LanguageContext';
import { useAlertModal } from '@/context/AlertModalContext';
import { CustomSelect } from '@/components/ui/CustomSelect';
import { ScrollIndicatorArea } from '@/components/ui/ScrollIndicatorArea';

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
        className={`w-full bg-input/50 border border-white/10 rounded-xl ${prefix ? 'pl-8' : 'pl-4'} pr-10 py-3 text-foreground focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all`} 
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

const MAX_PRODUCT_IMAGES = 8;

interface ProductImageItem {
  id: string;
  url: string;
  file?: File;
  isLocal: boolean;
}

export default function ProductModal({ isOpen, onClose, onSuccess, productToEdit }: ProductModalProps) {
  const { user } = useAuth();
  const { t, isSpanish } = useTranslation();
  const { showAlert } = useAlertModal();
  const [loading, setLoading] = useState(false);
  const [uploadingImages, setUploadingImages] = useState(false);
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
  const [images, setImages] = useState<ProductImageItem[]>([]);
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [isDropZoneActive, setIsDropZoneActive] = useState(false);

  // Niche and Dynamic Attributes State
  const [selectedNiche, setSelectedNiche] = useState<string>('celulares');
  const [attributes, setAttributes] = useState<Record<string, any>>({});
  const [supplier, setSupplier] = useState<string>('');
  const [barcode, setBarcode] = useState<string>('');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [labelFormat, setLabelFormat] = useState<'barcode' | 'qr'>('barcode');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const localUrlsRef = useRef<Set<string>>(new Set());

  const revokeLocalUrl = (url: string) => {
    if (localUrlsRef.current.has(url)) {
      URL.revokeObjectURL(url);
      localUrlsRef.current.delete(url);
    }
  };

  const revokeAllLocalUrls = () => {
    localUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    localUrlsRef.current.clear();
  };

  useEffect(() => {
    return () => {
      revokeAllLocalUrls();
    };
  }, []);

  // Auto-generate QR code data URL whenever SKU or Barcode changes
  useEffect(() => {
    const codeValue = barcode || sku;
    if (codeValue) {
      QRCode.toDataURL(codeValue, { width: 140, margin: 1 })
        .then(url => setQrDataUrl(url))
        .catch(err => console.error('Error generating QR:', err));
    } else {
      setQrDataUrl('');
    }
  }, [barcode, sku]);

  const generateSKU = () => {
    if (!name) {
      const randomStr = Math.random().toString(36).substring(2, 8).toUpperCase();
      const activeCategory =
        attributes.tipoPieza ||
        attributes.tipoComponente ||
        attributes.sistemaVehiculo ||
        category;
      const prefix = activeCategory ? String(activeCategory).substring(0, 3).toUpperCase() : 'PRD';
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

  const escapeHtml = (value: string) =>
    value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

  const printBarcode = () => {
    const printWindow = window.open('', '_blank', 'noopener,noreferrer');
    if (printWindow) {
      printWindow.opener = null;
      const barcodeHtml = document.getElementById('barcode-container')?.innerHTML || '';
      const safeTitle = escapeHtml(`${t('inventory.barcodeModalTitle')} - ${sku}`);
      const safeName = escapeHtml(name || 'Producto');
      const safePrice = escapeHtml((Number.isFinite(parseFloat(price || '0')) ? parseFloat(price || '0') : 0).toFixed(2));
      printWindow.document.write(`
        <html>
          <head>
            <title>${safeTitle}</title>
            <style>
              body { display: flex; flex-direction: column; justify-content: center; align-items: center; height: 100vh; margin: 0; font-family: sans-serif; }
              .label-card { border: 1px dashed #ccc; padding: 12px; border-radius: 8px; text-align: center; }
              .label-name { font-size: 13px; font-weight: bold; margin-bottom: 4px; max-width: 200px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
              .label-price { font-size: 15px; font-weight: 800; color: #10b981; margin-top: 4px; }
              @media print {
                @page { margin: 0; size: auto; }
                body { margin: 0.5cm; }
              }
            </style>
          </head>
          <body>
            <div class="label-card">
              <div class="label-name">${safeName}</div>
              ${barcodeHtml}
              <div class="label-price">$${safePrice}</div>
            </div>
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
    revokeAllLocalUrls();
    setDraggedIndex(null);
    setDragOverIndex(null);
    setIsDropZoneActive(false);

    if (productToEdit) {
      setName(productToEdit.name);
      setDescription(productToEdit.description || '');
      setSku(productToEdit.sku);
      setBarcode(productToEdit.barcode || productToEdit.sku || '');
      setPrice(productToEdit.price.toString());
      setCost(productToEdit.cost ? productToEdit.cost.toString() : '');
      setStock(productToEdit.stock.toString());
      setMinStockAlert(productToEdit.minStockAlert ? productToEdit.minStockAlert.toString() : '5');
      setCategory(productToEdit.category || '');
      setIsActive(productToEdit.isActive);
      const seededUrls = Array.from(
        new Set(
          [
            ...(Array.isArray(productToEdit.imageUrls) ? productToEdit.imageUrls : []),
            ...(productToEdit.imageUrl ? [productToEdit.imageUrl] : []),
          ].filter((u): u is string => typeof u === 'string' && u.trim().length > 0)
        )
      ).slice(0, MAX_PRODUCT_IMAGES);
      setImages(
        seededUrls.map((url, idx) => ({
          id: `existing-${idx}-${url.slice(-12)}`,
          url,
          isLocal: false,
        }))
      );
      setSelectedNiche(productToEdit.nicheId || 'celulares');
      const rawAttrs = productToEdit.attributes || {};
      const { proveedor: legacyProveedor, ...restAttrs } = rawAttrs;
      setAttributes(restAttrs);
      setSupplier(productToEdit.supplier || legacyProveedor || '');
    } else {
      setName('');
      setDescription('');
      setSku('');
      setBarcode('');
      setPrice('');
      setCost('');
      setStock('');
      setMinStockAlert('5');
      setCategory('');
      setIsActive(true);
      setImages([]);
      setSelectedNiche('celulares');
      setAttributes({});
      setSupplier('');
    }
  }, [productToEdit, isOpen]);

  const handleAttributeChange = (key: string, value: any) => {
    setAttributes(prev => ({
      ...prev,
      [key]: value
    }));
  };

  const handleImagesSelected = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const validFiles = Array.from(fileList).filter((file) => file.type.startsWith('image/'));
    if (validFiles.length === 0) return;

    setImages((prev) => {
      const remaining = Math.max(0, MAX_PRODUCT_IMAGES - prev.length);
      if (remaining === 0) return prev;
      const picked = validFiles.slice(0, remaining);
      const nextItems: ProductImageItem[] = picked.map((file, idx) => {
        const objectUrl = URL.createObjectURL(file);
        localUrlsRef.current.add(objectUrl);
        return {
          id: `local-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 8)}`,
          url: objectUrl,
          file,
          isLocal: true,
        };
      });
      return [...prev, ...nextItems];
    });
  };

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    handleImagesSelected(e.target.files);
    e.target.value = '';
  };

  const moveImage = (fromIndex: number, toIndex: number) => {
    if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0) return;
    setImages((prev) => {
      if (fromIndex >= prev.length || toIndex >= prev.length) return prev;
      const updated = [...prev];
      const [moved] = updated.splice(fromIndex, 1);
      updated.splice(toIndex, 0, moved);
      return updated;
    });
  };

  const makePrimaryImage = (index: number) => {
    moveImage(index, 0);
  };

  const removeImage = (index: number) => {
    setImages((prev) => {
      const target = prev[index];
      if (!target) return prev;
      if (target.isLocal) {
        revokeLocalUrl(target.url);
      }
      return prev.filter((_, idx) => idx !== index);
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.currentBusinessId) return;

    setLoading(true);
    setUploadingImages(images.some((img) => img.isLocal));
    setError('');

    try {
      const finalImageUrls = await Promise.all(
        images.map(async (item) => {
          if (item.isLocal && item.file) {
            return uploadProductImage(user.currentBusinessId!, item.file);
          }
          return item.url;
        })
      );

      const cleanUrls = finalImageUrls.filter((u): u is string => typeof u === 'string' && u.length > 0);
      const primaryImageUrl = cleanUrls[0] || '';

      const resolvedCategory =
        attributes.tipoPieza ||
        attributes.tipoComponente ||
        attributes.sistemaVehiculo ||
        category ||
        NICHE_SCHEMAS[selectedNiche]?.name ||
        '';

      const productData: any = {
        name,
        description,
        sku,
        barcode: barcode || sku,
        price: parseFloat(price) || 0,
        cost: parseFloat(cost) || 0,
        stock: parseInt(stock) || 0,
        minStockAlert: parseInt(minStockAlert) || 0,
        category: resolvedCategory,
        isActive,
        imageUrl: primaryImageUrl,
        imageUrls: cleanUrls,
        nicheId: selectedNiche,
        attributes,
        supplier,
      };

      const isEditing = Boolean(productToEdit?.id);
      if (isEditing && productToEdit?.id) {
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
      void showAlert({
        type: 'success',
        title: isEditing ? t('inventory.updateSuccessTitle') : t('inventory.createSuccessTitle'),
        message: isEditing
          ? t('inventory.updateSuccessMessage', { name: name.trim() || sku.trim() })
          : t('inventory.createSuccessMessage', { name: name.trim() || sku.trim() }),
        confirmText: t('common.accept'),
      });
    } catch (err: any) {
      setError(err.message || 'Error saving product');
    } finally {
      setLoading(false);
      setUploadingImages(false);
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
          className="relative w-full max-w-2xl bg-card glass-panel border border-white/10 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90dvh]"
        >
          <div className="p-5 sm:p-6 border-b border-white/5 flex items-center justify-between bg-card/80 backdrop-blur-md z-10 shrink-0">
            <h2 className="text-xl font-semibold text-foreground truncate min-w-0 pr-4">
              {productToEdit ? t('inventory.modalEditTitle') : t('inventory.modalAddTitle')}
            </h2>
            <button type="button" onClick={onClose} aria-label={t('common.close')} className="p-2 text-text-secondary hover:text-foreground hover:bg-white/5 rounded-full transition-all shrink-0 cursor-pointer">
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          <ScrollIndicatorArea
            direction="vertical"
            className="flex-1 min-h-0"
            contentClassName="p-5 sm:p-6"
            fadeFromClass="from-[#101620]/90"
          >
            {error && (
              <div className="mb-6 p-4 rounded-xl bg-red-500/10 border border-red-500/20 text-red-500 text-sm">
                {error}
              </div>
            )}

            <form id="productForm" onSubmit={handleSubmit} className="space-y-6">
              
              {/* Multi-Image Upload & Reordering */}
              <div className="space-y-3 mb-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-primary uppercase tracking-wider">
                      {t('inventory.productImageTitle')}
                    </h3>
                    <p className="text-xs text-text-secondary mt-0.5">
                      {isSpanish
                        ? 'Sube varias fotos y ordénalas arrastrando o con las flechas. La primera será la portada y todas se comprimen en WebP al guardarse.'
                        : 'Upload multiple photos and reorder by dragging or with the arrows. The first image is the cover, and all photos compress to WebP on upload.'}
                    </p>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-primary/10 border border-primary/25 text-xs font-mono font-semibold text-primary shrink-0">
                    {images.length} / {MAX_PRODUCT_IMAGES}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {images.map((img, index) => (
                    <div
                      key={img.id}
                      draggable
                      onDragStart={() => setDraggedIndex(index)}
                      onDragOver={(e) => {
                        e.preventDefault();
                        if (draggedIndex !== null && draggedIndex !== index) {
                          setDragOverIndex(index);
                        }
                      }}
                      onDragLeave={() => {
                        if (dragOverIndex === index) setDragOverIndex(null);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        if (draggedIndex !== null && draggedIndex !== index) {
                          moveImage(draggedIndex, index);
                        }
                        setDraggedIndex(null);
                        setDragOverIndex(null);
                      }}
                      onDragEnd={() => {
                        setDraggedIndex(null);
                        setDragOverIndex(null);
                      }}
                      className={`group relative aspect-square rounded-2xl overflow-hidden bg-input/60 border transition-all cursor-grab active:cursor-grabbing ${
                        dragOverIndex === index
                          ? 'border-primary ring-2 ring-primary/40 scale-[1.02]'
                          : draggedIndex === index
                            ? 'opacity-50 border-white/20'
                            : index === 0
                              ? 'border-primary/60'
                              : 'border-white/10 hover:border-white/25'
                      }`}
                    >
                      <img
                        src={img.url}
                        alt={`${name || 'Producto'} #${index + 1}`}
                        className="w-full h-full object-cover select-none pointer-events-none"
                      />

                      {/* Order / Cover badge */}
                      <span
                        className={`absolute top-2 left-2 px-2 py-0.5 rounded-md text-[10px] font-bold tracking-wide shadow-sm ${
                          index === 0
                            ? 'bg-primary text-background'
                            : 'bg-black/75 text-white border border-white/15'
                        }`}
                      >
                        {index === 0 ? (isSpanish ? 'Principal' : 'Cover') : `#${index + 1}`}
                      </span>

                      {/* Remove button */}
                      <button
                        type="button"
                        onClick={() => removeImage(index)}
                        aria-label={isSpanish ? `Quitar imagen ${index + 1}` : `Remove image ${index + 1}`}
                        className="absolute top-2 right-2 w-7 h-7 rounded-lg bg-black/75 hover:bg-red-500 text-white border border-white/15 flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                        </svg>
                      </button>

                      {/* Reorder & Make Cover Controls */}
                      <div className="absolute inset-x-1.5 bottom-1.5 flex items-center justify-between gap-1 bg-black/75 backdrop-blur-sm border border-white/10 rounded-xl p-1">
                        <button
                          type="button"
                          onClick={() => moveImage(index, index - 1)}
                          disabled={index === 0}
                          aria-label={isSpanish ? 'Mover a la izquierda' : 'Move left'}
                          className="w-7 h-7 rounded-lg flex items-center justify-center text-white hover:bg-white/15 disabled:opacity-30 disabled:pointer-events-none cursor-pointer transition-colors"
                        >
                          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
                          </svg>
                        </button>

                        {index > 0 ? (
                          <button
                            type="button"
                            onClick={() => makePrimaryImage(index)}
                            title={isSpanish ? 'Hacer principal' : 'Set as cover'}
                            aria-label={isSpanish ? 'Hacer imagen principal' : 'Set as primary image'}
                            className="h-7 px-2 rounded-lg flex items-center justify-center gap-1 text-[10px] font-semibold text-primary hover:bg-primary/15 cursor-pointer transition-colors"
                          >
                            <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
                              <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                            </svg>
                          </button>
                        ) : (
                          <span className="text-[10px] text-primary font-semibold px-1.5">★</span>
                        )}

                        <button
                          type="button"
                          onClick={() => moveImage(index, index + 1)}
                          disabled={index === images.length - 1}
                          aria-label={isSpanish ? 'Mover a la derecha' : 'Move right'}
                          className="w-7 h-7 rounded-lg flex items-center justify-center text-white hover:bg-white/15 disabled:opacity-30 disabled:pointer-events-none cursor-pointer transition-colors"
                        >
                          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                          </svg>
                        </button>
                      </div>
                    </div>
                  ))}

                  {images.length < MAX_PRODUCT_IMAGES && (
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      onDragOver={(e) => {
                        e.preventDefault();
                        if (draggedIndex === null) setIsDropZoneActive(true);
                      }}
                      onDragLeave={() => setIsDropZoneActive(false)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setIsDropZoneActive(false);
                        if (draggedIndex === null && e.dataTransfer.files?.length) {
                          handleImagesSelected(e.dataTransfer.files);
                        }
                      }}
                      className={`aspect-square rounded-2xl border-2 border-dashed flex flex-col items-center justify-center p-3 text-center transition-all cursor-pointer group ${
                        isDropZoneActive
                          ? 'border-primary bg-primary/15 text-primary'
                          : 'border-primary/40 bg-input/40 text-text-secondary hover:border-primary hover:bg-primary/5 hover:text-primary'
                      }`}
                    >
                      <svg className="w-7 h-7 mb-1.5 text-primary/80 group-hover:text-primary transition-colors" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                      </svg>
                      <span className="text-xs font-semibold">
                        {isSpanish ? 'Agregar fotos' : 'Add photos'}
                      </span>
                      <span className="text-[10px] opacity-75 mt-0.5">
                        {isSpanish ? `Hasta ${MAX_PRODUCT_IMAGES}` : `Up to ${MAX_PRODUCT_IMAGES}`}
                      </span>
                    </button>
                  )}
                </div>

                <input
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  ref={fileInputRef}
                  onChange={handleImageChange}
                />
              </div>

              {/* Basic Info */}
              <div className="space-y-4">
                <h3 className="text-sm font-semibold text-primary uppercase tracking-wider">{t('inventory.basicInfo')}</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="md:col-span-2">
                    <label className="block text-sm font-medium text-text-secondary mb-1.5 min-h-[22px] flex items-center">{t('inventory.productName')}</label>
                    <input required type="text" value={name} onChange={(e) => setName(e.target.value)} className="w-full bg-input/50 border border-white/10 rounded-xl px-4 py-3 text-foreground focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all" placeholder={t('inventory.productNamePlaceholder')} />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-sm font-medium text-text-secondary mb-1.5 min-h-[22px] flex items-center">{t('inventory.skuLabel')}</label>
                    <div className="flex gap-2">
                      <input required type="text" value={sku} onChange={(e) => setSku(e.target.value)} className="w-full min-w-0 bg-input/50 border border-white/10 rounded-xl px-4 py-3 text-foreground focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all" placeholder={t('inventory.skuPlaceholder')} />
                      <button type="button" onClick={generateSKU} className="px-4 bg-primary/10 text-primary hover:bg-primary/20 transition-colors rounded-xl font-medium border border-primary/20 shrink-0 cursor-pointer">
                        {t('inventory.generateSku')}
                      </button>
                    </div>
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-sm font-medium text-text-secondary mb-1.5 min-h-[22px] flex items-center">{t('inventory.descriptionLabel')}</label>
                    <textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} className="w-full bg-input/50 border border-white/10 rounded-xl px-4 py-3 text-foreground focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all resize-none" placeholder={t('inventory.descriptionPlaceholder')} />
                  </div>
                </div>
                
                {/* Barcode & QR Label Section */}
                {sku && (
                  <div className="mt-4 p-6 rounded-xl bg-black/40 border border-white/5 flex flex-col items-center justify-center gap-4">
                    <div className="flex items-center justify-between w-full">
                      <h3 className="text-sm font-semibold text-primary uppercase tracking-wider">
                        {labelFormat === 'barcode' ? t('inventory.barcodePreview') : 'Código QR para Escaneo'}
                      </h3>
                      <div className="flex gap-1 bg-white/5 p-1 rounded-lg border border-white/10">
                        <button
                          type="button"
                          onClick={() => setLabelFormat('barcode')}
                          className={`px-3 py-1 rounded text-xs font-semibold transition-all ${
                            labelFormat === 'barcode'
                              ? 'bg-primary text-background'
                              : 'text-text-secondary hover:text-foreground'
                          }`}
                        >
                          Barras 1D
                        </button>
                        <button
                          type="button"
                          onClick={() => setLabelFormat('qr')}
                          className={`px-3 py-1 rounded text-xs font-semibold transition-all ${
                            labelFormat === 'qr'
                              ? 'bg-primary text-background'
                              : 'text-text-secondary hover:text-foreground'
                          }`}
                        >
                          QR 2D
                        </button>
                      </div>
                    </div>

                    <div className="bg-white p-4 rounded-xl flex items-center justify-center shadow-lg max-w-full overflow-x-auto" id="barcode-container">
                      {labelFormat === 'barcode' ? (
                        <Barcode value={sku} width={1.8} height={50} displayValue={true} background="#ffffff" lineColor="#000000" fontSize={14} margin={0} />
                      ) : qrDataUrl ? (
                        <div className="flex flex-col items-center gap-1">
                          <img src={qrDataUrl} alt="QR Code" className="w-28 h-28" />
                          <span className="text-[11px] font-mono font-bold text-black">{sku}</span>
                        </div>
                      ) : (
                        <div className="w-28 h-28 flex items-center justify-center text-xs text-black">Generando QR...</div>
                      )}
                    </div>

                    <button type="button" onClick={printBarcode} className="mt-2 px-6 py-2.5 bg-primary/20 text-primary border border-primary/30 rounded-full font-medium hover:bg-primary/30 transition-colors flex items-center gap-2 cursor-pointer">
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" /></svg>
                      {t('inventory.printLabel')}
                    </button>
                  </div>
                )}
              </div>

              {/* Niche / Giro & Dynamic Attributes */}
              <div className="space-y-4 pt-4 border-t border-white/5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <h3 className="text-sm font-semibold text-primary uppercase tracking-wider">
                    Atributos del Giro / Nicho
                  </h3>
                  <CustomSelect
                    value={selectedNiche}
                    onChange={(val) => {
                      setSelectedNiche(val);
                      setAttributes({});
                    }}
                    size="sm"
                    align="right"
                    className="w-full sm:w-64"
                    options={Object.values(NICHE_SCHEMAS).map((niche) => ({
                      value: niche.id,
                      label: isSpanish ? niche.name : (t(`niches.${niche.id}`) || niche.name),
                    }))}
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {NICHE_SCHEMAS[selectedNiche]?.fields.map((field) => (
                    <div key={field.key} className={field.type === 'boolean' ? 'md:col-span-2' : ''}>
                      <label className="block text-sm font-medium text-text-secondary mb-1.5 min-h-[22px] flex items-center">
                        {field.label}
                      </label>
                      {field.type === 'select' ? (
                        <CustomSelect
                          value={attributes[field.key] || ''}
                          onChange={(val) => handleAttributeChange(field.key, val)}
                          placeholder={`Seleccionar ${field.label}...`}
                          options={(field.options || []).map((opt) => ({
                            value: opt,
                            label: opt,
                          }))}
                        />
                      ) : field.type === 'boolean' ? (
                        <label className="flex items-center gap-3 cursor-pointer py-1.5 select-none">
                          <input
                            type="checkbox"
                            checked={!!attributes[field.key]}
                            onChange={(e) => handleAttributeChange(field.key, e.target.checked)}
                            className="w-5 h-5 rounded border-white/15 accent-primary bg-input/60 cursor-pointer"
                          />
                          <span className="text-sm text-foreground">{field.label}</span>
                        </label>
                      ) : (
                        <input
                          type="text"
                          value={attributes[field.key] || ''}
                          onChange={(e) => handleAttributeChange(field.key, e.target.value)}
                          placeholder={field.placeholder || ''}
                          className="w-full bg-input/50 border border-white/10 rounded-xl px-4 py-3 text-foreground focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all"
                        />
                      )}
                    </div>
                  ))}

                  <div>
                    <label className="block text-sm font-medium text-text-secondary mb-1.5 min-h-[22px] flex items-center">
                      {isSpanish ? 'Proveedor' : 'Supplier'}
                    </label>
                    <input
                      type="text"
                      value={supplier}
                      onChange={(e) => setSupplier(e.target.value)}
                      placeholder={isSpanish ? 'Ej. Sunsky, Mayorista Local' : 'e.g. Sunsky, Local Wholesaler'}
                      className="w-full bg-input/50 border border-white/10 rounded-xl px-4 py-3 text-foreground focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all"
                    />
                  </div>
                </div>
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
          </ScrollIndicatorArea>

          {/* Footer */}
          <div className="p-4 sm:p-6 border-t border-white/5 bg-card/80 backdrop-blur-md flex flex-col-reverse sm:flex-row justify-end gap-2.5 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="w-full sm:w-auto sm:min-w-[110px] h-11 px-5 rounded-xl font-medium text-sm text-text-secondary hover:text-foreground hover:bg-white/5 border border-white/10 sm:border-transparent transition-all flex items-center justify-center text-center shrink-0 cursor-pointer"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              form="productForm"
              disabled={loading}
              className="w-full sm:w-auto sm:min-w-[170px] h-11 bg-gradient-to-r from-primary to-accent text-background font-semibold px-6 rounded-xl hover:shadow-[0_0_20px_rgba(32,201,151,0.4)] hover:-translate-y-0.5 transition-all disabled:opacity-50 flex items-center justify-center text-center shrink-0 cursor-pointer"
            >
              {loading ? (
                <div className="flex items-center gap-2">
                  <div className="w-4 h-4 border-2 border-background border-t-transparent rounded-full animate-spin"></div>
                  {uploadingImages && (
                    <span className="text-xs">
                      {isSpanish ? 'Comprimiendo...' : 'Compressing...'}
                    </span>
                  )}
                </div>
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
