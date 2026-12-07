"use client";

import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Product } from '@/lib/inventory';
import Barcode from 'react-barcode';
import QRCode from 'qrcode';
import { ScrollIndicatorArea } from '@/components/ui/ScrollIndicatorArea';
import { useTranslation } from '@/context/LanguageContext';

interface BatchLabelPrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  products: Product[];
  businessName?: string;
}

export default function BatchLabelPrintModal({
  isOpen,
  onClose,
  products,
  businessName = "MAAT"
}: BatchLabelPrintModalProps) {
  const { t, language } = useTranslation();
  const isEn = language === 'en';
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
  const [format, setFormat] = useState<'qr' | 'barcode'>('qr');
  const [qrMap, setQrMap] = useState<Record<string, string>>({});
  const [copiesPerItem, setCopiesPerItem] = useState(1);
  const [searchQuery, setSearchQuery] = useState('');

  // Initialize selected products and reset search on open
  useEffect(() => {
    if (isOpen) {
      setSearchQuery('');
      if (products.length > 0) {
        setSelectedProductIds(products.map(p => p.id || p.sku));
      } else {
        setSelectedProductIds([]);
      }
    }
  }, [isOpen, products]);

  // Generate QR code data URLs for all selected products
  useEffect(() => {
    if (!isOpen || format !== 'qr') return;
    const generateAll = async () => {
      const map: Record<string, string> = {};
      for (const p of products) {
        const code = p.barcode || p.sku;
        if (code) {
          try {
            map[p.id || p.sku] = await QRCode.toDataURL(code, { width: 120, margin: 1 });
          } catch (e) {
            console.error('Error generating batch QR:', e);
          }
        }
      }
      setQrMap(map);
    };
    generateAll();
  }, [isOpen, format, products]);

  if (!isOpen) return null;

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredProducts = normalizedQuery
    ? products.filter((p) => {
        const nameMatch = (p.name || '').toLowerCase().includes(normalizedQuery);
        const skuMatch = (p.sku || '').toLowerCase().includes(normalizedQuery);
        const barcodeMatch = (p.barcode || '').toLowerCase().includes(normalizedQuery);
        const categoryMatch = (p.category || '').toLowerCase().includes(normalizedQuery);
        return nameMatch || skuMatch || barcodeMatch || categoryMatch;
      })
    : products;

  const visibleIds = filteredProducts.map(p => p.id || p.sku);
  const allVisibleSelected =
    visibleIds.length > 0 && visibleIds.every(id => selectedProductIds.includes(id));
  const selectedVisibleCount = visibleIds.filter(id => selectedProductIds.includes(id)).length;

  const toggleSelectAll = () => {
    if (allVisibleSelected) {
      const visibleSet = new Set(visibleIds);
      setSelectedProductIds(prev => prev.filter(id => !visibleSet.has(id)));
    } else {
      setSelectedProductIds(prev => Array.from(new Set([...prev, ...visibleIds])));
    }
  };

  const toggleProduct = (id: string) => {
    setSelectedProductIds(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  const selectedProducts = products.filter(p =>
    selectedProductIds.includes(p.id || p.sku)
  );

  const escapeHtml = (value: string) =>
    value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

  const handlePrint = () => {
    const printWindow = window.open('', '_blank', 'noopener,noreferrer');
    if (!printWindow) return;
    printWindow.opener = null;

    const printableHtml = document.getElementById('batch-printable-sheet')?.innerHTML || '';
    const safeBusinessName = escapeHtml(businessName || 'MAAT');

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Lote de Etiquetas - ${safeBusinessName}</title>
          <style>
            @page {
              size: letter;
              margin: 10mm;
            }
            body {
              font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
              margin: 0;
              padding: 0;
              color: #111;
            }
            .grid-sheet {
              display: grid;
              grid-template-columns: repeat(3, 1fr);
              gap: 8mm;
            }
            .label-item {
              border: 1px dashed #bbb;
              border-radius: 6px;
              padding: 6px;
              text-align: center;
              page-break-inside: avoid;
              display: flex;
              flex-direction: column;
              align-items: center;
              justify-content: center;
              min-height: 38mm;
            }
            .label-title {
              font-size: 11px;
              font-weight: 700;
              margin-bottom: 2px;
              line-height: 1.2;
              max-height: 2.4em;
              overflow: hidden;
            }
            .label-sku {
              font-size: 9px;
              font-family: monospace;
              color: #555;
              margin-bottom: 3px;
            }
            .label-price {
              font-size: 13px;
              font-weight: 800;
              color: #000;
              margin-top: 2px;
            }
            img {
              display: block;
              margin: 0 auto;
            }
            @media print {
              .label-item {
                border-color: #eee;
              }
            }
          </style>
        </head>
        <body>
          <div class="grid-sheet">
            ${printableHtml}
          </div>
          <script>
            window.onload = () => {
              window.print();
              setTimeout(() => window.close(), 600);
            };
          </script>
        </body>
      </html>
    `);
    printWindow.document.close();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="absolute inset-0 bg-background/80 backdrop-blur-sm"
        onClick={onClose}
      />

      <motion.div
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.96 }}
        className="relative w-full max-w-4xl max-h-[90dvh] bg-card border border-white/10 rounded-2xl shadow-2xl flex flex-col overflow-hidden z-10"
      >
        {/* Header */}
        <div className="p-6 border-b border-white/10 flex items-center justify-between">
          <div>
            <h2 className="text-xl font-heading font-semibold text-foreground">
              {isEn ? "Batch Label Printing" : "Impresión de Lotes de Etiquetas"}
            </h2>
            <p className="text-xs text-text-secondary mt-0.5">
              {isEn
                ? "Generate labels ready to print or cut for shelf display and adhesive label sheets."
                : "Genera etiquetas listas para recortar o imprimir en planillas de etiquetas adhesivas."}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-text-secondary hover:text-foreground rounded-lg transition-colors cursor-pointer"
          >
            ✕
          </button>
        </div>

        {/* Options Bar */}
        <div className="px-6 py-4 bg-white/[0.02] border-b border-white/5 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
          <div className="flex items-center gap-4 shrink-0">
            <span className="text-xs font-semibold text-text-secondary uppercase">{isEn ? "Format:" : "Formato:"}</span>
            <div className="flex gap-1 bg-white/5 p-1 rounded-lg border border-white/10">
              <button
                type="button"
                onClick={() => setFormat('qr')}
                className={`px-3 py-1 rounded text-xs font-semibold transition-all cursor-pointer ${
                  format === 'qr'
                    ? 'bg-primary text-background'
                    : 'text-text-secondary hover:text-foreground'
                }`}
              >
                {isEn ? "2D QR Code" : "Código QR 2D"}
              </button>
              <button
                type="button"
                onClick={() => setFormat('barcode')}
                className={`px-3 py-1 rounded text-xs font-semibold transition-all cursor-pointer ${
                  format === 'barcode'
                    ? 'bg-primary text-background'
                    : 'text-text-secondary hover:text-foreground'
                }`}
              >
                {isEn ? "1D Barcode" : "Código de Barras 1D"}
              </button>
            </div>
          </div>

          <div className="relative flex-1 min-w-0 lg:max-w-xs">
            <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-secondary pointer-events-none" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={isEn ? 'Search by name, SKU or category...' : 'Buscar por nombre, SKU o categoría...'}
              aria-label={isEn ? 'Search products' : 'Buscar productos'}
              className="w-full bg-input/50 border border-white/10 rounded-xl pl-9 pr-8 py-2 text-xs text-foreground placeholder:text-text-secondary/70 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label={isEn ? 'Clear search' : 'Limpiar búsqueda'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-text-secondary hover:text-foreground text-xs leading-none p-1 transition-colors cursor-pointer"
              >
                ✕
              </button>
            )}
          </div>

          <div className="flex items-center justify-between lg:justify-end gap-3 shrink-0">
            <button
              type="button"
              onClick={toggleSelectAll}
              disabled={filteredProducts.length === 0}
              className="text-xs font-medium text-primary hover:underline disabled:opacity-40 disabled:no-underline cursor-pointer"
            >
              {allVisibleSelected
                ? (isEn ? 'Deselect all' : 'Deseleccionar todos')
                : (isEn ? 'Select all' : 'Seleccionar todos')}
            </button>
            <span className="text-xs text-text-secondary">
              ({selectedVisibleCount} {isEn ? 'of' : 'de'} {filteredProducts.length} {isEn ? 'items' : 'productos'})
            </span>
          </div>
        </div>

        {/* Preview / Selection Grid */}
        <ScrollIndicatorArea
          direction="vertical"
          className="flex-1 min-h-0"
          contentClassName="p-4 sm:p-6 space-y-4"
          fadeFromClass="from-[#101620]/90"
        >
          {filteredProducts.length === 0 ? (
            <div className="py-12 px-4 text-center flex flex-col items-center justify-center gap-3">
              <p className="text-sm text-text-secondary">
                {products.length === 0
                  ? (isEn ? 'No products available in inventory.' : 'No hay productos disponibles en el inventario.')
                  : (isEn ? `No products found matching "${searchQuery}".` : `No se encontraron productos para "${searchQuery}".`)}
              </p>
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="px-3.5 py-1.5 rounded-lg bg-white/5 border border-white/10 hover:bg-white/10 text-xs font-medium text-primary transition-colors cursor-pointer"
                >
                  {isEn ? 'Clear search' : 'Limpiar búsqueda'}
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
              {filteredProducts.map((p) => {
              const id = p.id || p.sku;
              const isSelected = selectedProductIds.includes(id);
              const qrUrl = qrMap[id];

              return (
                <div
                  key={id}
                  onClick={() => toggleProduct(id)}
                  className={`p-3.5 rounded-xl border transition-all cursor-pointer flex flex-col items-center justify-center text-center ${
                    isSelected
                      ? 'bg-primary/10 border-primary/40 shadow-sm'
                      : 'bg-white/[0.02] border-white/5 opacity-50 hover:opacity-80'
                  }`}
                >
                  <div className="flex items-center justify-between w-full mb-1">
                    <span className="text-[10px] font-mono text-text-secondary">{p.sku}</span>
                    <span className={`w-3.5 h-3.5 rounded-full flex items-center justify-center text-[10px] font-bold ${
                      isSelected ? 'bg-primary text-background' : 'border border-white/20'
                    }`}>
                      {isSelected ? '✓' : ''}
                    </span>
                  </div>

                  <p className="text-xs font-semibold text-foreground line-clamp-1 mb-1.5">
                    {p.name}
                  </p>

                  <div className="bg-white p-2 rounded-lg my-1 flex items-center justify-center">
                    {format === 'qr' ? (
                      qrUrl ? (
                        <img src={qrUrl} alt="QR" className="w-16 h-16" />
                      ) : (
                        <span className="text-[10px] text-black">{isEn ? 'Loading...' : 'Cargando...'}</span>
                      )
                    ) : (
                      <Barcode
                        value={p.sku}
                        width={1.2}
                        height={35}
                        displayValue={false}
                        background="#ffffff"
                        lineColor="#000000"
                        margin={0}
                      />
                    )}
                  </div>

                  <span className="text-xs font-bold text-emerald-400 mt-1">
                    ${Number(p.price || 0).toFixed(2)}
                  </span>
                </div>
              );
            })}
            </div>
          )}
        </ScrollIndicatorArea>

        {/* Hidden Container used to extract HTML for printing */}
        <div className="hidden">
          <div id="batch-printable-sheet">
            {selectedProducts.map((p) => {
              const id = p.id || p.sku;
              const qrUrl = qrMap[id];

              return (
                <div key={id} className="label-item">
                  <div className="label-title">{p.name}</div>
                  <div className="label-sku">{p.sku}</div>
                  {format === 'qr' && qrUrl ? (
                    <img src={qrUrl} alt="QR" style={{ width: '85px', height: '85px' }} />
                  ) : (
                    <div style={{ background: '#fff', padding: '2px' }}>
                      <Barcode
                        value={p.sku}
                        width={1.3}
                        height={38}
                        displayValue={false}
                        background="#ffffff"
                        lineColor="#000000"
                        margin={0}
                      />
                    </div>
                  )}
                  <div className="label-price">${Number(p.price || 0).toFixed(2)}</div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 sm:p-6 border-t border-white/10 bg-card flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
          <span className="text-xs text-text-secondary">
            {isEn
              ? `${selectedProducts.length} labels ready to print`
              : `${selectedProducts.length} etiquetas listas para imprimir`}
          </span>
          <div className="flex flex-col-reverse sm:flex-row gap-2 sm:gap-3 w-full sm:w-auto">
            <button
              type="button"
              onClick={onClose}
              className="w-full sm:w-auto px-4 py-2.5 rounded-xl text-xs font-semibold text-text-secondary hover:text-foreground border border-white/10 sm:border-transparent transition-colors cursor-pointer"
            >
              {t('common.cancel') || (isEn ? "Cancel" : "Cancelar")}
            </button>
            <button
              type="button"
              onClick={handlePrint}
              disabled={selectedProducts.length === 0}
              className="w-full sm:w-auto px-5 py-2.5 bg-gradient-to-r from-primary to-accent text-background font-semibold rounded-xl text-xs hover:shadow-[0_0_15px_rgba(32,201,151,0.3)] transition-all disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" />
              </svg>
              {isEn ? "Print Label Batch" : "Imprimir Lote de Etiquetas"}
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
