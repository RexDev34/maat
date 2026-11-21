"use client";

import { useState } from 'react';
import { motion } from 'framer-motion';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import { Sale } from '@/lib/sales';
import { useAuth } from '@/components/auth/AuthProvider';
import { getBusinessSettings, BusinessSettings } from '@/lib/business';
import { useEffect } from 'react';
import { useTranslation } from '@/context/LanguageContext';
import { useAlertModal } from '@/context/AlertModalContext';

interface TransactionReceiptModalProps {
  isOpen: boolean;
  onClose: () => void;
  sale: Sale | null;
  businessName: string;
}

export default function TransactionReceiptModal({ isOpen, onClose, sale, businessName }: TransactionReceiptModalProps) {
  const [isSharing, setIsSharing] = useState(false);
  const { user } = useAuth();
  const { t, language } = useTranslation();
  const { showAlert } = useAlertModal();
  const [settings, setSettings] = useState<BusinessSettings | null>(null);

  useEffect(() => {
    if (isOpen && user?.currentBusinessId) {
      getBusinessSettings(user.currentBusinessId).then(data => {
        if (data) setSettings(data);
      });
    }
  }, [isOpen, user?.currentBusinessId]);

  if (!isOpen || !sale) return null;

  const dateLocale = language === 'en' ? 'en-US' : 'es-MX';
  const folioDisplay = sale.id ? sale.id.slice(-6).toUpperCase() : String(sale.folio || '');

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
      <motion.div 
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="absolute inset-0 bg-background/80 backdrop-blur-sm"
        onClick={onClose}
      />

      <div className="relative w-full max-w-[360px] flex flex-col items-center justify-start py-8 z-10 max-h-screen overflow-y-auto custom-scrollbar">
        <motion.div 
          initial={{ scale: 0.9, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.9, opacity: 0 }}
          className="relative bg-white text-black rounded-xl w-full shadow-2xl printable-receipt print:shadow-none print:max-w-full overflow-hidden shrink-0"
        >
          <div id="receipt-content" className="relative bg-[#ffffff] w-full p-6" style={{ backgroundColor: '#ffffff', color: '#000000' }}>
            {/* Watermark Logo */}
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-0">
            <svg 
              className="w-[70%] h-auto opacity-5"
              style={{ color: '#000000' }}
              fill="none" 
              viewBox="0 0 24 24" 
              stroke="currentColor"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M13 10V3L4 14h7v7l9-11h-7z" />
            </svg>
          </div>

          <div className="relative z-10 text-center mb-6 border-b border-[#d1d5db] pb-4">
            <button onClick={onClose} className="absolute -top-4 -right-4 p-2 text-[#9ca3af] hover:text-[#000000] transition-colors print:hidden">
              <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>

            <div className="flex flex-col items-center gap-3 mb-4">
              {settings?.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={settings.logoUrl} alt="Logo" className="w-16 h-16 object-contain rounded-xl" />
              ) : (
                <div className="w-14 h-14 bg-[#000000] text-[#ffffff] rounded-2xl flex items-center justify-center">
                  <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                  </svg>
                </div>
              )}
              <h2 className="text-2xl font-bold uppercase tracking-wider text-[#111827]">{settings?.name || businessName}</h2>
            </div>
            <p className="text-[#6b7280] text-sm">{t('receipt.folio', { folio: folioDisplay })}</p>
            {sale.customerName && (
              <p className="text-[#374151] font-medium mt-2">{t('receipt.customer', { name: sale.customerName })}</p>
            )}
            <p className="text-[#6b7280] text-sm mt-1">
              {sale.createdAt ? new Date(sale.createdAt).toLocaleString(dateLocale) : new Date().toLocaleString(dateLocale)}
            </p>
          </div>
          
          <div className="relative z-10 space-y-3 mb-6">
            {sale.items.map((item, idx) => (
              <div key={idx} className="flex justify-between text-sm">
                <div className="flex-1">
                  <p className="font-semibold">{item.name}</p>
                  <p className="text-[#6b7280]">{item.quantity} x ${item.price.toFixed(2)}</p>
                </div>
                <p className="font-semibold">${item.total.toFixed(2)}</p>
              </div>
            ))}
          </div>
          
          <div className="relative z-10 border-t border-[#d1d5db] pt-4 space-y-2 mb-6">
            {sale.tax > 0 && (
              <>
                <div className="flex justify-between text-sm text-[#4b5563]">
                  <span>{t('receipt.subtotal')}</span>
                  <span>${sale.subtotal.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-sm text-[#4b5563]">
                  <span>{t('receipt.tax')}</span>
                  <span>${sale.tax.toFixed(2)}</span>
                </div>
              </>
            )}
            <div className="flex justify-between font-bold text-lg">
              <span>{t('receipt.total')}</span>
              <span>${sale.total.toFixed(2)}</span>
            </div>
            <div className="flex justify-between text-sm text-[#4b5563]">
              <span>{t('receipt.paymentMethod')}</span>
              <span>{sale.paymentMethod}</span>
            </div>
            <div className="flex justify-between text-sm text-[#4b5563]">
              <span>{t('receipt.amountPaid')}</span>
              <span>${sale.amountPaid.toFixed(2)}</span>
            </div>
            <div className="flex justify-between text-sm text-[#4b5563]">
              <span>{t('receipt.change')}</span>
              <span>${sale.change.toFixed(2)}</span>
            </div>
          </div>
          
          <div className="relative z-10 border-t border-[#d1d5db] pt-6 mt-2 space-y-4">
            <div className="text-center text-[#1f2937] text-sm font-medium whitespace-pre-wrap">
              <p>{settings?.receiptFooterMessage || t('receipt.defaultFooter')}</p>
            </div>
            </div>
          </div>
        </motion.div>
        
        <div className="flex flex-wrap justify-center gap-4 mt-8 print:hidden shrink-0 pb-8">
          <button 
            onClick={() => window.print()}
            className="bg-white/10 text-foreground font-semibold py-3 px-6 rounded-xl hover:bg-white/20 transition-all flex items-center gap-2 border border-white/10"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" />
            </svg>
            {t('receipt.print')}
          </button>
          <button 
            onClick={async () => {
              setIsSharing(true);
              try {
                const element = document.getElementById('receipt-content');
                if (!element) throw new Error("Receipt element not found in DOM");
                
                const canvas = await html2canvas(element, { 
                  scale: 2, 
                  useCORS: true,
                  logging: false,
                  backgroundColor: '#ffffff'
                });
                
                const imgData = canvas.toDataURL('image/png');
                
                const pdfWidth = 80;
                const pdfHeight = (canvas.height * pdfWidth) / canvas.width;
                
                const pdf = new jsPDF({
                  orientation: 'p',
                  unit: 'mm',
                  format: [pdfWidth, pdfHeight]
                });
                
                pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, pdfHeight);
                const pdfBlob = pdf.output('blob');
                const file = new File([pdfBlob], `Receipt_${(sale.id || 'FOLIO').slice(-6).toUpperCase()}.pdf`, { type: 'application/pdf' });
                
                if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
                  try {
                    await navigator.share({
                      files: [file],
                      title: t('receipt.shareSubject', { business: businessName }),
                      text: t('receipt.shareBody', { business: businessName }),
                    });
                  } catch (shareError: any) {
                    if (shareError.name !== 'AbortError') {
                      console.log("Share failed, falling back to download", shareError);
                      pdf.save(`Receipt_${(sale.id || 'FOLIO').slice(-6).toUpperCase()}.pdf`);
                    }
                  }
                } else {
                  pdf.save(`Receipt_${(sale.id || 'FOLIO').slice(-6).toUpperCase()}.pdf`);
                }
              } catch (error: any) {
                console.error('Error generating PDF', error);
                await showAlert({
                  type: 'error',
                  message: `Failed to generate PDF: ${error?.message || error}`
                });
              } finally {
                setIsSharing(false);
              }
            }}
            disabled={isSharing}
            className="bg-secondary/20 text-secondary font-semibold py-3 px-6 rounded-xl hover:bg-secondary/30 transition-all flex items-center gap-2 disabled:opacity-50 border border-secondary/30"
          >
            {isSharing ? (
              <svg className="animate-spin w-5 h-5" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
              </svg>
            ) : (
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z" />
              </svg>
            )}
            {isSharing ? t('receipt.generating') : t('receipt.sharePdf')}
          </button>
        </div>
      </div>
      
      <style dangerouslySetInnerHTML={{__html: `
        @media print {
          body * {
            visibility: hidden;
          }
          .printable-receipt, .printable-receipt * {
            visibility: visible;
          }
          .printable-receipt {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
            max-width: 100%;
            box-shadow: none;
            padding: 0;
            margin: 0;
          }
        }
      `}} />
    </div>
  );
}
