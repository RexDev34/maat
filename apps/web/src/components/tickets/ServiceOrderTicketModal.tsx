"use client";

import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import { ServiceOrder } from '@maat/types';
import { useAuth } from '@/components/auth/AuthProvider';
import { BusinessSettings, getBusinessSettings } from '@/lib/business';
import { useAlertModal } from '@/context/AlertModalContext';
import { ThermalTicketShell } from './ThermalTicketShell';
import {
  ThermalPaperWidth,
  formatPaymentMethodLabel,
  formatServiceFolio,
  formatServiceStatusBadge,
  formatTicketDate,
  formatTicketMoney,
  formatTicketTime,
  getDefaultServicePolicies,
} from './ticket-helpers';

interface ServiceOrderTicketModalProps {
  isOpen: boolean;
  onClose: () => void;
  order: ServiceOrder | null;
  businessName: string;
}

export function ServiceOrderTicketModal({
  isOpen,
  onClose,
  order,
  businessName,
}: ServiceOrderTicketModalProps) {
  const { user } = useAuth();
  const { showAlert } = useAlertModal();
  const [settings, setSettings] = useState<BusinessSettings | null>(null);
  const [paperWidth, setPaperWidth] = useState<ThermalPaperWidth>('80mm');
  const [isExporting, setIsExporting] = useState(false);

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

  if (!isOpen || !order) return null;

  const folio = formatServiceFolio(order);
  const currency = settings?.currency || 'MXN';
  const statusBadge = formatServiceStatusBadge(order.status);
  const equipmentName = [order.device?.brand, order.device?.model]
    .filter(Boolean)
    .join(' ') || order.device?.type || 'Equipo en servicio';

  const latestPayment =
    order.payments && order.payments.length > 0
      ? order.payments[order.payments.length - 1]
      : null;
  const paymentMethodText = latestPayment
    ? formatPaymentMethodLabel(latestPayment.paymentMethod)
    : order.balanceDue > 0
      ? 'Pendiente de pago'
      : 'Efectivo';

  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://maat.app';
  const trackingUrl = order.publicTrackingToken
    ? `${origin}/track/${order.publicTrackingToken}`
    : `${origin}/admin/service-orders/${order.id}`;

  const policiesText =
    (settings?.receiptPolicies || '').trim() ||
    getDefaultServicePolicies(order.warrantyDays || 30);

  const footerMessage =
    (settings?.receiptFooterMessage || '').trim() || '¡Gracias por tu confianza!';

  const handleExportPdf = async () => {
    setIsExporting(true);
    try {
      const element = document.getElementById('service-ticket-content');
      if (!element) throw new Error('No se encontró el contenedor del ticket.');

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
      const fileName = `Nota_Servicio_${folio.replace(/[^a-zA-Z0-9_-]/g, '')}.pdf`;
      const pdfBlob = pdf.output('blob');
      const file = new File([pdfBlob], fileName, { type: 'application/pdf' });

      if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({
            files: [file],
            title: `Nota de Servicio ${folio}`,
            text: `Ticket de servicio ${folio} - ${settings?.name || businessName}`,
          });
        } catch (shareError: any) {
          if (shareError?.name !== 'AbortError') {
            pdf.save(fileName);
          }
        }
      } else {
        pdf.save(fileName);
      }
    } catch (error: any) {
      console.error('Error exporting service ticket PDF:', error);
      await showAlert({
        type: 'error',
        message: `Error al generar PDF del ticket: ${error?.message || error}`,
      });
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Ticket Nota de Servicio ${folio}`}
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
            aria-label="Cerrar vista previa del ticket"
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
            id="service-ticket-content"
            paperWidth={paperWidth}
            settings={settings}
            fallbackBusinessName={businessName}
            documentTitle="NOTA DE SERVICIO"
            folio={folio}
            dateText={formatTicketDate(order.createdAt)}
            timeText={formatTicketTime(order.createdAt)}
            qrValue={trackingUrl}
            qrCaption="Escanea para consultar el estatus de tu servicio o verificar tu garantía"
            policiesText={policiesText}
            footerMessage={footerMessage}
          >
            {/* Datos del Servicio */}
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
                  <path d="M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.49.49 0 0 0-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.484.484 0 0 0-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96a.49.49 0 0 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6A3.6 3.6 0 1 1 12 8.4a3.6 3.6 0 0 1 0 7.2z" />
                </svg>
                <span>Datos del Servicio</span>
              </div>

              <div style={{ display: 'grid', rowGap: '4px' }}>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <span style={{ fontWeight: 700, minWidth: '64px', flexShrink: 0 }}>Equipo:</span>
                  <span style={{ wordBreak: 'break-word' }}>
                    {equipmentName}
                    {order.device?.color ? ` (${order.device.color})` : ''}
                  </span>
                </div>

                {order.device?.imeiOrSerial && (
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <span style={{ fontWeight: 700, minWidth: '64px', flexShrink: 0 }}>
                      {order.device.identifierLabel || 'Serie'}:
                    </span>
                    <span style={{ fontVariantNumeric: 'tabular-nums', wordBreak: 'break-all' }}>
                      {order.device.imeiOrSerial}
                    </span>
                  </div>
                )}

                <div style={{ display: 'flex', gap: '8px' }}>
                  <span style={{ fontWeight: 700, minWidth: '64px', flexShrink: 0 }}>Falla:</span>
                  <span style={{ wordBreak: 'break-word' }}>
                    {order.serviceName
                      ? `${order.serviceName}${order.device?.problemDescription ? `: ${order.device.problemDescription}` : ''}`
                      : order.device?.problemDescription || 'Revisión general'}
                  </span>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{ fontWeight: 700, minWidth: '64px', flexShrink: 0 }}>Estatus:</span>
                  <span
                    style={{
                      display: 'inline-block',
                      padding: '1px 9px',
                      borderRadius: '999px',
                      backgroundColor: statusBadge.bg,
                      color: statusBadge.color,
                      fontWeight: 700,
                      fontSize: '10.5px',
                    }}
                  >
                    {statusBadge.label}
                  </span>
                </div>

                {order.estimatedDeliveryAt && (
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <span style={{ fontWeight: 700, flexShrink: 0 }}>Entrega estimada:</span>
                    <span style={{ fontVariantNumeric: 'tabular-nums' }}>
                      {formatTicketDate(order.estimatedDeliveryAt)}
                    </span>
                  </div>
                )}

                {order.device?.accessories && (
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <span style={{ fontWeight: 700, minWidth: '64px', flexShrink: 0 }}>Accesorios:</span>
                    <span style={{ wordBreak: 'break-word' }}>{order.device.accessories}</span>
                  </div>
                )}
              </div>
            </div>

            {/* Datos del Cliente */}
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
                  <path d="M12 12c2.7 0 4.8-2.1 4.8-4.8S14.7 2.4 12 2.4 7.2 4.5 7.2 7.2 9.3 12 12 12zm0 2.4c-3.2 0-9.6 1.6-9.6 4.8v2.4h19.2v-2.4c0-3.2-6.4-4.8-9.6-4.8z" />
                </svg>
                <span>Datos del Cliente</span>
              </div>

              <div style={{ display: 'grid', rowGap: '3px' }}>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <span style={{ fontWeight: 700, minWidth: '64px', flexShrink: 0 }}>Nombre:</span>
                  <span style={{ wordBreak: 'break-word' }}>{order.customerName}</span>
                </div>
                {order.customerPhone && (
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <span style={{ fontWeight: 700, minWidth: '64px', flexShrink: 0 }}>Teléfono:</span>
                    <span style={{ fontVariantNumeric: 'tabular-nums' }}>{order.customerPhone}</span>
                  </div>
                )}
              </div>
            </div>

            {/* Forma de Pago y Monto */}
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

              <div style={{ flex: 1, display: 'grid', rowGap: '3px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
                  <span style={{ fontWeight: 700 }}>Forma de Pago:</span>
                  <span>{paymentMethodText}</span>
                </div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    gap: '8px',
                    fontWeight: 800,
                    fontSize: '13px',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  <span>Monto:</span>
                  <span>{formatTicketMoney(order.totalQuoted, currency, true)}</span>
                </div>
                {order.amountPaid > 0 && order.balanceDue > 0 && (
                  <>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        gap: '8px',
                        fontSize: '10.5px',
                        color: '#374151',
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      <span>Anticipo / Pagado:</span>
                      <span>{formatTicketMoney(order.amountPaid, currency)}</span>
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        gap: '8px',
                        fontSize: '11px',
                        fontWeight: 700,
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      <span>Saldo pendiente:</span>
                      <span>{formatTicketMoney(order.balanceDue, currency, true)}</span>
                    </div>
                  </>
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
            Imprimir Ticket
          </button>

          <button
            type="button"
            onClick={handleExportPdf}
            disabled={isExporting}
            className="min-h-[44px] bg-white/10 text-foreground font-semibold py-2.5 px-5 rounded-xl hover:bg-white/20 transition-all flex items-center gap-2 disabled:opacity-50 border border-white/15 cursor-pointer"
          >
            <svg aria-hidden="true" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
              />
            </svg>
            {isExporting ? 'Generando...' : `PDF (${paperWidth})`}
          </button>
        </div>
      </div>
    </div>
  );
}
