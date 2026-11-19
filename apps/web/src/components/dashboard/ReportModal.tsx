"use client";

import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { getSalesByDateRange, Sale } from '@/lib/sales';
import { jsPDF } from 'jspdf';
import html2canvas from 'html2canvas';

interface ReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  businessId: string;
  businessName: string;
}

type Period = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';

export default function ReportModal({ isOpen, onClose, businessId, businessName }: ReportModalProps) {
  const [period, setPeriod] = useState<Period>('DAILY');
  const [loading, setLoading] = useState(false);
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
      const { start, end } = calculateDates(period);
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
      alert("Error generating report. Ensure indexes are built in Firebase if required.");
    }
    setLoading(false);
  };

  const downloadPDF = async () => {
    const element = document.getElementById('report-content');
    if (!element) return;
    
    try {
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
      pdf.save(`Corte_${period}_${new Date().toISOString().split('T')[0]}.pdf`);
    } catch (err: any) {
      console.error('Error generating PDF:', err);
      alert('Error generating PDF: ' + (err?.message || 'Unknown error'));
    }
  };

  const downloadCSV = () => {
    if (!reportData) return;
    
    const headers = ['Folio', 'Date', 'Customer', 'Items', 'Payment Method', 'Total'];
    const rows = reportData.sales.map(sale => [
      sale.folio,
      sale.createdAt ? new Date(sale.createdAt).toLocaleString() : 'N/A',
      sale.customerName || 'Walk-in',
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
    link.setAttribute("download", `Corte_${period}_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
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
            className="relative w-full max-w-3xl bg-card glass-panel border border-white/10 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
          >
            <div className="p-6 border-b border-white/5 flex items-center justify-between sticky top-0 bg-card/80 backdrop-blur-md z-10">
              <h2 className="text-xl font-semibold text-foreground flex items-center gap-2">
                <svg className="w-5 h-5 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
                Generar Corte (Reporte)
              </h2>
              <button onClick={onClose} className="p-2 text-text-secondary hover:text-foreground hover:bg-white/5 rounded-full transition-all">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div className="p-6 overflow-y-auto custom-scrollbar">
              <div className="flex flex-col sm:flex-row gap-4 mb-6">
                <div className="flex-1">
                  <label className="block text-sm font-medium text-text-secondary mb-2">Seleccionar Periodo</label>
                  <select 
                    value={period}
                    onChange={(e) => setPeriod(e.target.value as Period)}
                    className="w-full bg-input/50 border border-white/10 rounded-xl px-4 py-3 text-foreground focus:border-primary focus:ring-1 focus:ring-primary transition-all"
                  >
                    <option value="DAILY">Diario (Día de hoy)</option>
                    <option value="WEEKLY">Semanal (Últimos 7 días)</option>
                    <option value="MONTHLY">Mensual (Último mes)</option>
                    <option value="YEARLY">Anual (Último año)</option>
                  </select>
                </div>
                <div className="flex items-end">
                  <button 
                    onClick={handleGenerate}
                    disabled={loading}
                    className="w-full sm:w-auto bg-primary text-background font-semibold px-6 py-3 rounded-xl hover:bg-primary/90 transition-all disabled:opacity-50 flex items-center justify-center gap-2"
                  >
                    {loading ? (
                      <div className="w-5 h-5 border-2 border-background border-t-transparent rounded-full animate-spin"></div>
                    ) : (
                      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                      </svg>
                    )}
                    Generar Reporte
                  </button>
                </div>
              </div>

              {reportData && (
                <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
                  {/* Invisible container for PDF generation to keep white background for printing if desired, or keep dark. We'll keep dark as it's a digital receipt format usually. */}
                  <div id="report-content" className="p-6 rounded-2xl border space-y-6" style={{ backgroundColor: '#121820', borderColor: 'rgba(255,255,255,0.05)', color: '#ffffff' }}>
                    <div className="text-center border-b pb-6" style={{ borderColor: 'rgba(255,255,255,0.1)' }}>
                      <h3 className="text-2xl font-bold font-heading">{businessName}</h3>
                      <p className="mt-1" style={{ color: '#94A3B8' }}>Corte {period === 'DAILY' ? 'Diario' : period === 'WEEKLY' ? 'Semanal' : period === 'MONTHLY' ? 'Mensual' : 'Anual'}</p>
                      <p className="text-xs mt-1" style={{ color: '#94A3B8' }}>
                        {reportData.startDate.toLocaleDateString()} - {reportData.endDate.toLocaleDateString()}
                      </p>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                      <div className="p-4 rounded-xl text-center" style={{ backgroundColor: 'rgba(255,255,255,0.05)' }}>
                        <p className="text-xs mb-1" style={{ color: '#94A3B8' }}>Órdenes</p>
                        <p className="text-xl font-bold">{reportData.totals.orders}</p>
                      </div>
                      <div className="p-4 rounded-xl text-center" style={{ backgroundColor: 'rgba(255,255,255,0.05)' }}>
                        <p className="text-xs mb-1" style={{ color: '#94A3B8' }}>Efectivo</p>
                        <p className="text-xl font-bold" style={{ color: '#4ade80' }}>${reportData.totals.cash.toFixed(2)}</p>
                      </div>
                      <div className="p-4 rounded-xl text-center" style={{ backgroundColor: 'rgba(255,255,255,0.05)' }}>
                        <p className="text-xs mb-1" style={{ color: '#94A3B8' }}>Tarjeta</p>
                        <p className="text-xl font-bold" style={{ color: '#60a5fa' }}>${reportData.totals.card.toFixed(2)}</p>
                      </div>
                      <div className="p-4 rounded-xl text-center" style={{ backgroundColor: 'rgba(255,255,255,0.05)' }}>
                        <p className="text-xs mb-1" style={{ color: '#94A3B8' }}>Transf.</p>
                        <p className="text-xl font-bold" style={{ color: '#c084fc' }}>${reportData.totals.transfer.toFixed(2)}</p>
                      </div>
                    </div>

                    <div className="border p-6 rounded-xl flex items-center justify-between" style={{ backgroundColor: 'rgba(0,255,194,0.1)', borderColor: 'rgba(0,255,194,0.2)' }}>
                      <div>
                        <p className="text-sm font-medium mb-1" style={{ color: '#00FFC2' }}>Ingresos Totales</p>
                        <p className="text-3xl font-bold" style={{ color: '#ffffff' }}>${reportData.totals.total.toFixed(2)}</p>
                      </div>
                      <div className="w-12 h-12 rounded-full flex items-center justify-center shrink-0" style={{ backgroundColor: 'rgba(0,255,194,0.2)', color: '#00FFC2' }}>
                        <svg xmlns="http://www.w3.org/2000/svg" className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                        </svg>
                      </div>
                    </div>
                  </div>

                  <div className="flex gap-4 pt-4 border-t border-white/5">
                    <button 
                      onClick={downloadPDF}
                      className="flex-1 bg-white/10 hover:bg-white/20 text-foreground font-semibold py-3 rounded-xl transition-all flex items-center justify-center gap-2"
                    >
                      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                      </svg>
                      Descargar PDF (Carta)
                    </button>
                    <button 
                      onClick={downloadCSV}
                      className="flex-1 bg-white/10 hover:bg-white/20 text-foreground font-semibold py-3 rounded-xl transition-all flex items-center justify-center gap-2"
                    >
                      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                      </svg>
                      Descargar CSV (Excel)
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
