"use client";

import { clampReportRange } from '@maat/plans';
import { getPlanView } from '@/lib/subscriptions';
import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { getSalesByDateRange, Sale } from '@/lib/sales';
import { useTranslation } from '@/context/LanguageContext';
import { CustomSelect } from '@/components/ui/CustomSelect';
import { useAlertModal } from '@/context/AlertModalContext';
import { useAuth } from '@/components/auth/AuthProvider';
import { hasPermission, Role } from '@/lib/rbac';

interface ReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  businessId: string;
  businessName: string;
}

type Period = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';

export default function ReportModal({ isOpen, onClose, businessId, businessName }: ReportModalProps) {
  const { user } = useAuth();
  const { t, language } = useTranslation();
  const { showAlert } = useAlertModal();
  const [period, setPeriod] = useState<Period>('DAILY');
  const [loading, setLoading] = useState(false);

  const canExport = hasPermission(user?.role as Role, 'EXPORT_FINANCIAL_REPORTS', Boolean(user?.isSuperAdmin));

  const [reportData, setReportData] = useState<{
    sales: Sale[];
    totals: {
      cash: number;
      card: number;
      transfer: number;
      total: number;
      orders: number;
    };
    startDate: Date;
    endDate: Date;
  } | null>(null);

  if (!isOpen || !canExport) return null;

  const calculateDates = (selectedPeriod: Period) => {
    const end = new Date();
    const start = new Date();
    start.setHours(0, 0, 0, 0);

    if (selectedPeriod === 'DAILY') {
      // today only
    } else if (selectedPeriod === 'WEEKLY') {
      start.setDate(start.getDate() - 7);
    } else if (selectedPeriod === 'MONTHLY') {
      start.setMonth(start.getMonth() - 1);
    } else if (selectedPeriod === 'YEARLY') {
      start.setFullYear(start.getFullYear() - 1);
    }
    
    return { start, end };
  };

  const handleGenerate = async () => {
    setLoading(true);
    setReportData(null);
    try {
      const requested = calculateDates(period);
      // Historial segun el plan (reportHistoryDays): lo anterior se oculta, no se borra.
      const view = await getPlanView(businessId).catch(() => null);
      const { start, end, clipped } = view
        ? clampReportRange(requested.start, requested.end, view.status.limits.reportHistoryDays)
        : { ...requested, clipped: false };
      if (clipped && view) {
        void showAlert({
          type: 'info',
          message: `Tu plan ${view.planName} muestra los últimos ${view.status.limits.reportHistoryDays} días de historial. Mejora tu plan para ver más.`,
        });
      }
      const sales = await getSalesByDateRange(businessId, start, end);
      
      let cash = 0;
      let card = 0;
      let transfer = 0;
      let total = 0;

      sales.forEach(sale => {
        total += sale.total;
        if (sale.paymentMethod === 'CASH') cash += sale.total;
        else if (sale.paymentMethod === 'CARD') card += sale.total;
        else if (sale.paymentMethod === 'TRANSFER') transfer += sale.total;
      });

      setReportData({
        sales,
        totals: { cash, card, transfer, total, orders: sales.length },
        startDate: start,
        endDate: end
      });
    } catch (error) {
      console.error("Error generating report:", error);
      await showAlert({
        type: 'error',
        message: t('dashboard.generate') + " error."
      });
    }
    setLoading(false);
  };

  const downloadPDF = async () => {
    const element = document.getElementById('report-content');
    if (!element) return;
    
    try {
      const [{ jsPDF }, { default: html2canvas }] = await Promise.all([
        import('jspdf'),
        import('html2canvas'),
      ]);
      const canvas = await html2canvas(element, { 
        scale: 2, 
        backgroundColor: '#0a0a0a',
        useCORS: true
      });
      const imgData = canvas.toDataURL('image/png');
      
      // A4 size: 210 x 297 mm
      const pdf = new jsPDF({
        orientation: 'p',
        unit: 'mm',
        format: 'a4'
      });
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = (canvas.height * pdfWidth) / canvas.width;
      
      pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, pdfHeight);
      pdf.save(`Report_${period}_${new Date().toISOString().split('T')[0]}.pdf`);
    } catch (err: any) {
      console.error('Error generating PDF:', err);
      await showAlert({
        type: 'error',
        message: 'Error generating PDF: ' + (err?.message || 'Unknown error')
      });
    }
  };

  const downloadCSV = () => {
    if (!reportData) return;
    
    const headers = ['Folio', 'Date', 'Customer', 'Items', 'Payment Method', 'Total'];
    const rows = reportData.sales.map(sale => [
      sale.folio,
      sale.createdAt ? new Date(sale.createdAt).toLocaleString(language === 'en' ? 'en-US' : 'es-MX') : 'N/A',
      sale.customerName || t('transactions.walkIn'),
      sale.items.length.toString(),
      sale.paymentMethod,
      sale.total.toFixed(2)
    ]);
    
    // Add totals row
    rows.push([]);
    rows.push(['', '', '', '', 'TOTAL CASH', reportData.totals.cash.toFixed(2)]);
    rows.push(['', '', '', '', 'TOTAL CARD', reportData.totals.card.toFixed(2)]);
    rows.push(['', '', '', '', 'TOTAL TRANSFER', reportData.totals.transfer.toFixed(2)]);
    rows.push(['', '', '', '', 'GRAND TOTAL', reportData.totals.total.toFixed(2)]);

    const csvContent = "data:text/csv;charset=utf-8," 
      + headers.join(',') + '\n' 
      + rows.map(e => e.join(',')).join('\n');
      
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `Report_${period}_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const dateLocale = language === 'en' ? 'en-US' : 'es-MX';

  const periodLabelMap: Record<Period, string> = {
    DAILY: t('dashboard.daily'),
    WEEKLY: t('dashboard.weekly'),
    MONTHLY: t('dashboard.monthly'),
    YEARLY: t('dashboard.yearly'),
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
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
            className="relative w-full max-w-3xl bg-card glass-panel border border-white/10 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90dvh]"
          >
            <div className="p-5 sm:p-6 border-b border-white/5 flex items-center justify-between bg-card/80 backdrop-blur-md z-10 shrink-0">
              <h2 className="text-lg sm:text-xl font-semibold text-foreground flex items-center gap-2 truncate min-w-0 pr-4">
                <svg className="w-5 h-5 text-primary shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
                <span className="truncate">{t('dashboard.reportModalTitle')}</span>
              </h2>
              <button type="button" onClick={onClose} aria-label={t('common.close')} className="p-2 text-text-secondary hover:text-foreground hover:bg-white/5 rounded-full transition-all shrink-0 cursor-pointer">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div className="p-5 sm:p-6 flex-1 min-h-0 overflow-y-auto custom-scrollbar">
              <div className="flex flex-col sm:flex-row sm:items-end gap-3.5 sm:gap-4 mb-6">
                <div className="flex-1 min-w-0">
                  <label className="block text-sm font-medium text-text-secondary mb-2">{t('dashboard.selectPeriod')}</label>
                  <CustomSelect 
                    value={period}
                    onChange={(val) => setPeriod(val as Period)}
                    options={[
                      { value: 'DAILY', label: t('dashboard.daily') },
                      { value: 'WEEKLY', label: t('dashboard.weekly') },
                      { value: 'MONTHLY', label: t('dashboard.monthly') },
                      { value: 'YEARLY', label: t('dashboard.yearly') },
                    ]}
                  />
                </div>
                <div className="shrink-0">
                  <button 
                    type="button"
                    onClick={handleGenerate}
                    disabled={loading}
                    className="w-full sm:w-auto sm:min-w-[190px] min-h-[44px] bg-primary text-background font-semibold px-6 rounded-xl hover:bg-primary/90 transition-all disabled:opacity-50 flex items-center justify-center gap-2 shrink-0 text-center cursor-pointer shadow-[0_0_20px_rgba(0,255,194,0.2)]"
                  >
                    {loading ? (
                      <div className="w-5 h-5 border-2 border-background border-t-transparent rounded-full animate-spin"></div>
                    ) : (
                      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                      </svg>
                    )}
                    {loading ? t('dashboard.generating') : t('dashboard.generate')}
                  </button>
                </div>
              </div>

              {reportData && (
                <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
                  <div id="report-content" className="p-6 rounded-2xl border space-y-6" style={{ backgroundColor: '#121820', borderColor: 'rgba(255,255,255,0.05)', color: '#ffffff' }}>
                    <div className="text-center border-b pb-6" style={{ borderColor: 'rgba(255,255,255,0.1)' }}>
                      <h3 className="text-2xl font-bold font-heading">{businessName}</h3>
                      <p className="mt-1" style={{ color: '#94A3B8' }}>{periodLabelMap[period]}</p>
                      <p className="text-xs mt-1" style={{ color: '#94A3B8' }}>
                        {reportData.startDate.toLocaleDateString(dateLocale)} - {reportData.endDate.toLocaleDateString(dateLocale)}
                      </p>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                      <div className="p-4 rounded-xl text-center" style={{ backgroundColor: 'rgba(255,255,255,0.05)' }}>
                        <p className="text-xs mb-1" style={{ color: '#94A3B8' }}>{t('dashboard.ordersCount')}</p>
                        <p className="text-xl font-bold">{reportData.totals.orders}</p>
                      </div>
                      <div className="p-4 rounded-xl text-center" style={{ backgroundColor: 'rgba(255,255,255,0.05)' }}>
                        <p className="text-xs mb-1" style={{ color: '#94A3B8' }}>{t('dashboard.cashSales')}</p>
                        <p className="text-xl font-bold" style={{ color: '#4ade80' }}>${reportData.totals.cash.toFixed(2)}</p>
                      </div>
                      <div className="p-4 rounded-xl text-center" style={{ backgroundColor: 'rgba(255,255,255,0.05)' }}>
                        <p className="text-xs mb-1" style={{ color: '#94A3B8' }}>{t('dashboard.cardSales')}</p>
                        <p className="text-xl font-bold" style={{ color: '#60a5fa' }}>${reportData.totals.card.toFixed(2)}</p>
                      </div>
                      <div className="p-4 rounded-xl text-center" style={{ backgroundColor: 'rgba(255,255,255,0.05)' }}>
                        <p className="text-xs mb-1" style={{ color: '#94A3B8' }}>{t('dashboard.transferSales')}</p>
                        <p className="text-xl font-bold" style={{ color: '#c084fc' }}>${reportData.totals.transfer.toFixed(2)}</p>
                      </div>
                    </div>

                    <div className="border p-6 rounded-xl flex items-center justify-between" style={{ backgroundColor: 'rgba(0,255,194,0.1)', borderColor: 'rgba(0,255,194,0.2)' }}>
                      <div>
                        <p className="text-sm font-medium mb-1" style={{ color: '#00FFC2' }}>{t('dashboard.totalRevenue')}</p>
                        <p className="text-3xl font-bold" style={{ color: '#ffffff' }}>${reportData.totals.total.toFixed(2)}</p>
                      </div>
                      <div className="w-12 h-12 rounded-full flex items-center justify-center shrink-0" style={{ backgroundColor: 'rgba(0,255,194,0.2)', color: '#00FFC2' }}>
                        <svg xmlns="http://www.w3.org/2000/svg" className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                        </svg>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-3 sm:gap-4 pt-4 border-t border-white/5">
                    <button 
                      onClick={downloadPDF}
                      className="flex-1 bg-white/10 hover:bg-white/20 text-foreground font-semibold py-3 rounded-xl transition-all flex items-center justify-center gap-2"
                    >
                      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                      </svg>
                      {t('dashboard.exportPdf')}
                    </button>
                    <button 
                      onClick={downloadCSV}
                      className="flex-1 bg-white/10 hover:bg-white/20 text-foreground font-semibold py-3 rounded-xl transition-all flex items-center justify-center gap-2"
                    >
                      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                      </svg>
                      {t('dashboard.exportCsv')}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
