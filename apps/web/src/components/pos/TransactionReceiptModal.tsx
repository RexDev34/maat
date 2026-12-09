"use client";

import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import { Sale } from '@/lib/sales';
import { useAuth } from '@/components/auth/AuthProvider';
import { getBusinessSettings, BusinessSettings } from '@/lib/business';
import { useTranslation } from '@/context/LanguageContext';
import { useAlertModal } from '@/context/AlertModalContext';
import { ThermalTicketShell } from '@/components/tickets/ThermalTicketShell';
import { buildQrUrl } from '@maat/client-qr';
import { CLIENT_QR_ENABLED } from '@/lib/flags';
import {
  DEFAULT_SALE_POLICIES,
  ThermalPaperWidth,
  formatPaymentMethodLabel,
  formatRemissionFolio,
  formatTicketDate,
  formatTicketMoney,
  formatTicketTime,
} from '@/components/tickets/ticket-helpers';

interface TransactionReceiptModalProps {
  isOpen: boolean;
  onClose: () => void;
  sale: Sale | null;
  businessName: string;
}

export default function TransactionReceiptModal({
  isOpen,
  onClose,
  sale,
  businessName,
}: TransactionReceiptModalProps) {
  const [isSharing, setIsSharing] = useState(false);
  const { user } = useAuth();
  const { t } = useTranslation();
  const { showAlert } = useAlertModal();
  const [settings, setSettings] = useState<BusinessSettings | null>(null);
  const [paperWidth, setPaperWidth] = useState<ThermalPaperWidth>('80mm');

  useEffect(() => {
    if (isOpen && user?.currentBusinessId) {
      getBusinessSettings(user.currentBusinessId).then((data) => {
        if (data) {
          setSettings(data);
          setPaperWidth(data.receiptPaperWidth === '58mm' ? '58mm' : '80mm');
        }
      });
    }
  }, [isOpen, user?.currentBusinessId]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !sale) return null;

  const folio = formatRemissionFolio(sale);
  const currency = settings?.currency || 'MXN';
  const effectiveTaxRate =
    typeof sale.taxRate === 'number' && sale.taxRate > 0
      ? sale.taxRate
      : typeof settings?.taxRate === 'number' && settings.taxRate > 0
        ? settings.taxRate
        : sale.subtotal > 0 && sale.tax > 0
          ? Math.round((sale.tax / sale.subtotal) * 100)
          : 0;

  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://maat.app';
  // Con clientQrEnabled y un ticketToken, el QR abre el ticket en la app MAAT; si no, queda como siempre.
  const useTicketQr = CLIENT_QR_ENABLED && Boolean(sale.ticketToken);
  const qrValue = useTicketQr
    ? buildQrUrl(process.env.NEXT_PUBLIC_APP_URL || origin, 'ticket', sale.ticketToken as string)
    : settings?.slug
      ? `${origin}/store/${settings.slug}?nota=${encodeURIComponent(folio)}`
      : `MAAT|NOTA_REMISION|${folio}|${formatTicketDate(sale.createdAt)}|TOTAL:${sale.total.toFixed(2)} ${currency}`;

  const policiesText =
    (settings?.receiptPolicies || '').trim() || DEFAULT_SALE_POLICIES;

  const footerMessage =
    (settings?.receiptFooterMessage || '').trim() || '¡Gracias por tu compra!';

  const handleSharePdf = async () => {
    setIsSharing(true);
    try {
      const element = document.getElementById('receipt-content');
      if (!element) throw new Error('Receipt element not found in DOM');

      const canvas = await html2canvas(element, {
        scale: 2.5,
        useCORS: true,
        logging: false,
        backgroundColor: '#ffffff',
      });

      const imgData = canvas.toDataURL('image/png');
      const pdfWidth = paperWidth === '58mm' ? 58 : 80;
      const pdfHeight = (canvas.height * pdfWidth) / canvas.width;

      const pdf = new jsPDF({
        orientation: 'p',
        unit: 'mm',
        format: [pdfWidth, pdfHeight],
      });

      pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, pdfHeight);
      const safeFileName = `Nota_Remision_${folio.replace(/[^a-zA-Z0-9_-]/g, '')}.pdf`;
      const pdfBlob = pdf.output('blob');
      const file = new File([pdfBlob], safeFileName, { type: 'application/pdf' });

      if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({
            files: [file],
            title: t('receipt.shareSubject', { business: settings?.name || businessName }),
            text: t('receipt.shareBody', { business: settings?.name || businessName }),
          });
        } catch (shareError: any) {
          if (shareError.name !== 'AbortError') {
            pdf.save(safeFileName);
          }
        }
      } else {
        pdf.save(safeFileName);
      }
    } catch (error: any) {
      console.error('Error generating PDF', error);
      await showAlert({
        type: 'error',
        message: `Error al generar PDF: ${error?.message || error}`,
      });
    } finally {
      setIsSharing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Ticket Nota de Remisión ${folio}`}
    >
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="absolute inset-0 bg-background/80 backdrop-blur-sm print:hidden"
        onClick={onClose}
      />

      <div className="relative w-full max-w-[420px] flex flex-col items-center justify-start py-6 z-10 max-h-screen overflow-y-auto custom-scrollbar">
        {/* Top Controls (hidden when printing) */}
        <div className="w-full flex items-center justify-between gap-2 mb-4 px-2 print:hidden">
          <div className="inline-flex items-center rounded-xl bg-card border border-white/10 p-1">
            {(['80mm', '58mm'] as const).map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => setPaperWidth(w)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  paperWidth === w
                    ? 'bg-primary text-background'
                    : 'text-text-secondary hover:text-foreground'
                }`}
              >
                {w}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar nota de remisión"
            className="min-w-[40px] min-h-[40px] rounded-xl bg-card border border-white/10 text-text-secondary hover:text-foreground flex items-center justify-center transition-colors cursor-pointer"
          >
            <svg aria-hidden="true" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <motion.div
          initial={{ scale: 0.96, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.96, opacity: 0 }}
          className="w-full flex justify-center shrink-0"
        >
          <ThermalTicketShell
            id="receipt-content"
            paperWidth={paperWidth}
            settings={settings}
            fallbackBusinessName={businessName}
            documentTitle="NOTA DE REMISIÓN"
            folio={folio}
            dateText={formatTicketDate(sale.createdAt)}
            timeText={formatTicketTime(sale.createdAt)}
            qrValue={qrValue}
            qrCaption={
              useTicketQr
                ? 'Consulta tu ticket'
                : 'Escanea para consultar el estatus de tu nota y verificar tu garantía'
            }
            policiesText={policiesText}
            footerMessage={footerMessage}
          >
            {/* Datos de entrega / Cliente */}
            <div
              style={{
                paddingTop: '9px',
                paddingBottom: '9px',
                borderBottom: '1px dashed #6b7280',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  fontWeight: 800,
                  fontSize: '12px',
                  marginBottom: '6px',
                  color: '#111111',
                }}
              >
                <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M20 8h-3V4H3c-1.1 0-2 .9-2 2v11h2c0 1.66 1.34 3 3 3s3-1.34 3-3h6c0 1.66 1.34 3 3 3s3-1.34 3-3h2v-5l-3-4zM6 18.5c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zm13.5-9l1.96 2.5H17V9.5h2.5zm-1.5 9c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5z" />
                </svg>
                <span>Datos de entrega</span>
              </div>

              <div style={{ display: 'grid', rowGap: '3px' }}>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <span style={{ fontWeight: 700, minWidth: '64px', flexShrink: 0 }}>Cliente:</span>
                  <span style={{ wordBreak: 'break-word' }}>
                    {sale.customerName || 'Público en General'}
                  </span>
                </div>
                {sale.customerPhone && (
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <span style={{ fontWeight: 700, minWidth: '64px', flexShrink: 0 }}>Teléfono:</span>
                    <span style={{ fontVariantNumeric: 'tabular-nums' }}>{sale.customerPhone}</span>
                  </div>
                )}
                {sale.customerAddress && (
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <span style={{ fontWeight: 700, minWidth: '64px', flexShrink: 0 }}>Dirección:</span>
                    <span style={{ wordBreak: 'break-word' }}>{sale.customerAddress}</span>
                  </div>
                )}
              </div>
            </div>

            {/* Productos / Servicios */}
            <div
              style={{
                paddingTop: '9px',
                paddingBottom: '9px',
                borderBottom: '1px dashed #6b7280',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  fontWeight: 800,
                  fontSize: '12px',
                  marginBottom: '6px',
                  color: '#111111',
                }}
              >
                <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M21 16.5c0 .38-.21.71-.53.88l-7.9 4.44c-.16.12-.36.18-.57.18-.21 0-.41-.06-.57-.18l-7.9-4.44A.991.991 0 0 1 3 16.5v-9c0-.38.21-.71.53-.88l7.9-4.44c.16-.12.36-.18.57-.18.21 0 .41.06.57.18l7.9 4.44c.32.17.53.5.53.88v9zM12 4.15L6.04 7.5 12 10.85l5.96-3.35L12 4.15z" />
                </svg>
                <span>Productos / Servicios</span>
              </div>

              <div style={{ display: 'grid', rowGap: '5px', marginBottom: '8px' }}>
                {sale.items.map((item, idx) => (
                  <div
                    key={idx}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'flex-start',
                      gap: '8px',
                    }}
                  >
                    <div style={{ flex: 1, wordBreak: 'break-word' }}>
                      <span>
                        {item.quantity} x {item.name}
                      </span>
                    </div>
                    <div
                      style={{
                        fontWeight: 600,
                        fontVariantNumeric: 'tabular-nums',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {formatTicketMoney(item.total, currency)}
                    </div>
                  </div>
                ))}
              </div>

              {/* Totals block */}
              <div
                style={{
                  borderTop: '1px solid #d1d5db',
                  paddingTop: '6px',
                  display: 'grid',
                  rowGap: '3px',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '14px' }}>
                  <span style={{ fontWeight: 700 }}>Subtotal:</span>
                  <span style={{ minWidth: '82px', textAlign: 'right' }}>
                    {formatTicketMoney(sale.subtotal, currency)}
                  </span>
                </div>

                {typeof sale.discount === 'number' && sale.discount > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '14px' }}>
                    <span style={{ fontWeight: 700 }}>
                      Descuento{sale.discountPercent ? ` (${sale.discountPercent}%)` : ''}:
                    </span>
                    <span style={{ minWidth: '82px', textAlign: 'right' }}>
                      -{formatTicketMoney(sale.discount, currency)}
                    </span>
                  </div>
                )}

                {sale.tax > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '14px' }}>
                    <span style={{ fontWeight: 700 }}>
                      IVA{effectiveTaxRate > 0 ? ` (${effectiveTaxRate}%)` : ''}:
                    </span>
                    <span style={{ minWidth: '82px', textAlign: 'right' }}>
                      {formatTicketMoney(sale.tax, currency)}
                    </span>
                  </div>
                )}

                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'flex-end',
                    gap: '14px',
                    fontWeight: 800,
                    fontSize: '13.5px',
                    paddingTop: '3px',
                  }}
                >
                  <span>Total:</span>
                  <span style={{ minWidth: '82px', textAlign: 'right' }}>
                    {formatTicketMoney(sale.total, currency, true)}
                  </span>
                </div>
              </div>
            </div>

            {/* Forma de Pago */}
            <div
              style={{
                paddingTop: '9px',
                paddingBottom: '9px',
                display: 'flex',
                alignItems: 'flex-start',
                gap: '8px',
              }}
            >
              <svg
                aria-hidden="true"
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="#111111"
                strokeWidth="2"
                style={{ marginTop: '2px', flexShrink: 0 }}
              >
                <rect x="2" y="5" width="20" height="14" rx="2" />
                <line x1="2" y1="10" x2="22" y2="10" />
              </svg>

              <div style={{ flex: 1, display: 'grid', rowGap: '2px', fontSize: '11px' }}>
                <div>
                  <strong>Forma de Pago:</strong> {formatPaymentMethodLabel(sale.paymentMethod)}
                </div>
                {sale.authorizationCode && (
                  <div style={{ fontVariantNumeric: 'tabular-nums' }}>
                    <strong>Autorización:</strong> {sale.authorizationCode}
                  </div>
                )}
                {sale.paymentMethod === 'CASH' && sale.amountPaid > 0 && (
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      gap: '8px',
                      color: '#374151',
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    <span>Recibido: {formatTicketMoney(sale.amountPaid, currency)}</span>
                    <span>Cambio: {formatTicketMoney(sale.change, currency)}</span>
                  </div>
                )}
              </div>
            </div>
          </ThermalTicketShell>
        </motion.div>

        {/* Action Buttons */}
        <div className="flex flex-wrap justify-center gap-3 mt-6 print:hidden shrink-0 pb-6">
          <button
            type="button"
            onClick={() => window.print()}
            className="min-h-[44px] bg-primary text-background font-semibold py-2.5 px-5 rounded-xl hover:bg-primary/90 transition-all flex items-center gap-2 cursor-pointer"
          >
            <svg aria-hidden="true" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z"
              />
            </svg>
            {t('receipt.print')}
          </button>

          <button
            type="button"
            onClick={handleSharePdf}
            disabled={isSharing}
            className="min-h-[44px] bg-white/10 text-foreground font-semibold py-2.5 px-5 rounded-xl hover:bg-white/20 transition-all flex items-center gap-2 disabled:opacity-50 border border-white/15 cursor-pointer"
          >
            <svg aria-hidden="true" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z"
              />
            </svg>
            {isSharing ? t('receipt.generating') : `${t('receipt.sharePdf')} (${paperWidth})`}
          </button>
        </div>
      </div>
    </div>
  );
}
