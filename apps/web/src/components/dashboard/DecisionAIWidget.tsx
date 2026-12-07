"use client";

import { useState, useEffect } from 'react';
import { fetchDecisionAIReport, DecisionAIReport } from '@/lib/decision-ai';
import { useAlertModal } from '@/context/AlertModalContext';
import { ScrollIndicatorArea } from '@/components/ui/ScrollIndicatorArea';
import { useTranslation } from '@/context/LanguageContext';

interface DecisionAIWidgetProps {
  businessId: string;
}

function translateSummary(summary: string, isEn: boolean): string {
  if (!summary || !isEn) return summary;

  // Pattern 1: El inventario se encuentra balanceado. Hay X productos...
  const balancedMatch = summary.match(/El inventario se encuentra balanceado\.\s*Hay\s*(\d+)\s*productos con cobertura adecuada de stock y ventas estables\.\s*Continúe monitoreando la rotación semanal\./i);
  if (balancedMatch) {
    return `Inventory is balanced. There are ${balancedMatch[1]} products with adequate stock coverage and steady sales. Continue monitoring weekly turnover.`;
  }

  // Pattern 2: Se detectaron X productos en riesgo de desabasto...
  const riskMatch = summary.match(/Se detectaron\s*(\d+)\s*productos en riesgo de desabasto a corto plazo con demanda activa\.\s*Se recomienda emitir órdenes de compra prioritarias para evitar ventas perdidas\.\s*Hay\s*(\d+)\s*artículos estancados que podrían liquidarse con promociones\./i);
  if (riskMatch) {
    return `Detected ${riskMatch[1]} products at short-term stockout risk with active demand. Priority purchase orders are recommended to avoid lost sales. There are ${riskMatch[2]} stagnant items that could be liquidated with promotions.`;
  }

  return summary;
}

function translateReason(reason: string, isEn: boolean): string {
  if (!reason || !isEn) return reason;
  if (reason.includes("Agotado totalmente con demanda activa")) {
    return "Completely out of stock with active demand.";
  }
  const velocityMatch = reason.match(/Ritmo de venta de\s*([\d\.]+)\s*u\/día\.\s*El inventario actual se agotará en aprox\.\s*(\d+)\s*días\./i);
  if (velocityMatch) {
    return `Sales velocity of ${velocityMatch[1]} units/day. Current inventory will deplete in approx. ${velocityMatch[2]} days.`;
  }
  return reason;
}

function translateRationale(rationale: string, isEn: boolean): string {
  if (!rationale || !isEn) return rationale;
  const noSalesMatch = rationale.match(/Sin ventas en los últimos 30 días y cuenta con\s*(\d+)\s*unidades en almacén\.\s*Un descuento del (\d+%) o paquete promocional liberará liquidez\./i);
  if (noSalesMatch) {
    return `No sales in the last 30 days with ${noSalesMatch[1]} units in stock. A ${noSalesMatch[2]} discount or promotional bundle will free up liquidity.`;
  }
  return rationale;
}

export function DecisionAIWidget({ businessId }: DecisionAIWidgetProps) {
  const { showConfirm } = useAlertModal();
  const { t, language } = useTranslation();
  const isEn = language === 'en';

  const [report, setReport] = useState<DecisionAIReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeTab, setActiveTab] = useState<'reorder' | 'pricing' | 'top' | 'stagnant'>('reorder');

  const loadReport = async (forceRefresh = false) => {
    if (!businessId) return;
    if (forceRefresh) setRefreshing(true);
    else setLoading(true);

    try {
      const data = await fetchDecisionAIReport(businessId, forceRefresh);
      setReport(data);
    } catch (err) {
      console.error('Error fetching Decision AI report:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const handleConfirmRefreshAI = async () => {
    if (refreshing || loading) return;
    const confirmed = await showConfirm({
      title: t('decisionAI.refreshConfirmTitle'),
      message: t('decisionAI.refreshConfirmMessage'),
      confirmText: t('common.confirm') || 'OK',
      cancelText: t('common.cancel') || 'Cancel',
      type: 'info',
    });
    if (confirmed) {
      await loadReport(true);
    }
  };

  useEffect(() => {
    loadReport(false);
  }, [businessId]);

  const score = report?.businessHealthScore || 0;
  const scoreColor =
    score >= 80 ? 'text-emerald-400 border-emerald-500/30 bg-emerald-500/10' :
    score >= 60 ? 'text-amber-400 border-amber-500/30 bg-amber-500/10' :
    'text-rose-400 border-rose-500/30 bg-rose-500/10';

  return (
    <div className="glass-panel p-6 sm:p-7 rounded-3xl border border-white/5 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/5 pb-5">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-primary/20 to-secondary/20 border border-primary/30 flex items-center justify-center text-primary shadow-[0_0_15px_rgba(32,201,151,0.2)]">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
            </svg>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-heading font-bold text-foreground">
                {t('decisionAI.title')}
              </h2>
              <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20">
                {t('decisionAI.badge')}
              </span>
            </div>
            <p className="text-xs text-text-secondary mt-0.5">
              {t('decisionAI.subtitle')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {report && (
            <div className={`px-3 py-1.5 rounded-xl border flex items-center gap-2 ${scoreColor}`}>
              <span className="text-xs font-semibold">{t('decisionAI.health')}</span>
              <span className="text-sm font-extrabold">{score}/100</span>
            </div>
          )}

          <button
            type="button"
            onClick={handleConfirmRefreshAI}
            disabled={refreshing || loading}
            className="px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-semibold text-text-secondary hover:text-foreground border border-white/10 transition-all flex items-center gap-2 disabled:opacity-50 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <svg
              className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin text-primary' : ''}`}
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
            </svg>
            {refreshing ? t('decisionAI.analyzing') : t('decisionAI.refreshBtn')}
          </button>
        </div>
      </div>

      {loading ? (
        <div className="py-12 flex flex-col items-center justify-center gap-3 text-text-secondary">
          <div className="w-7 h-7 border-2 border-primary border-t-transparent rounded-full animate-spin" />
          <span className="text-xs">{t('decisionAI.loading')}</span>
        </div>
      ) : !report ? (
        <div className="py-8 text-center text-text-secondary text-xs">
          {t('decisionAI.empty')}
        </div>
      ) : (
        <div className="space-y-5">
          {/* Executive Summary */}
          {report.executiveSummary && (
            <div className="p-4 rounded-2xl bg-white/[0.02] border border-white/5 text-xs text-foreground/90 leading-relaxed flex items-start gap-3">
              <span className="text-primary text-base select-none">💡</span>
              <p>{translateSummary(report.executiveSummary, isEn)}</p>
            </div>
          )}

          {/* Tab Navigation matching Image 2 reference pills */}
          <ScrollIndicatorArea
            direction="horizontal"
            className="border-b border-white/5"
            contentClassName="flex gap-2 pb-3"
            fadeFromClass="from-[#101620]/90"
          >
            {([
              { id: 'reorder', label: t('decisionAI.tabReorder'), count: report.reorderRecommendations.length },
              { id: 'pricing', label: t('decisionAI.tabPricing'), count: report.pricingRecommendations.length },
              { id: 'top', label: t('decisionAI.tabTop'), count: report.topPerformers.length },
              { id: 'stagnant', label: t('decisionAI.tabStagnant'), count: report.stagnantInventory.length },
            ] as const).map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm whitespace-nowrap shrink-0 transition border cursor-pointer ${
                    isActive
                      ? 'bg-primary/10 border-primary text-primary font-medium shadow-sm shadow-primary/10'
                      : 'bg-card border-border text-text-secondary hover:text-foreground hover:border-border/80'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`text-xs px-2 py-0.5 rounded-full ${
                      isActive ? 'bg-primary text-black font-semibold' : 'bg-white/5 text-text-secondary'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </ScrollIndicatorArea>

          {/* Tab Content */}
          <div className="space-y-3">
            {activeTab === 'reorder' && (
              report.reorderRecommendations.length === 0 ? (
                <p className="text-xs text-text-secondary py-4 text-center">
                  {t('decisionAI.reorderAllGood')}
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {report.reorderRecommendations.map((item, idx) => (
                    <div
                      key={idx}
                      className="p-3.5 rounded-2xl bg-white/[0.02] border border-white/5 space-y-2 hover:border-white/10 transition-all"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-xs text-foreground truncate max-w-[200px]">
                          {item.name}
                        </span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            item.urgency === 'CRITICAL'
                              ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                              : item.urgency === 'HIGH'
                              ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                              : 'bg-blue-500/20 text-blue-400 border border-blue-500/30'
                          }`}
                        >
                          {item.urgency === 'CRITICAL'
                            ? t('decisionAI.critical')
                            : item.urgency === 'HIGH'
                            ? t('decisionAI.urgent')
                            : t('decisionAI.plan')}
                        </span>
                      </div>
                      <p className="text-[11px] text-text-secondary leading-normal">
                        {translateReason(item.reason, isEn)}
                      </p>
                      <div className="flex items-center justify-between pt-1 text-[11px] border-t border-white/5">
                        <span className="text-text-secondary">
                          {t('decisionAI.stock')} <strong className="text-foreground">{item.currentStock}</strong>
                        </span>
                        <span className="text-primary font-bold">
                          {t('decisionAI.orderQty', { qty: item.suggestedReorderQty })}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )
            )}

            {activeTab === 'pricing' && (
              report.pricingRecommendations.length === 0 ? (
                <p className="text-xs text-text-secondary py-4 text-center">
                  {t('decisionAI.pricingAllGood')}
                </p>
              ) : (
                <div className="space-y-2.5">
                  {report.pricingRecommendations.map((p, idx) => (
                    <div
                      key={idx}
                      className="p-3.5 rounded-2xl bg-white/[0.02] border border-white/5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-0.5">
                        <h4 className="text-xs font-semibold text-foreground">{p.name}</h4>
                        <p className="text-[11px] text-text-secondary">{translateRationale(p.rationale, isEn)}</p>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <div className="text-right">
                          <span className="text-[10px] text-text-secondary block">
                            {t('decisionAI.currentPrice', { price: p.currentPrice.toFixed(2) })}
                          </span>
                          <span className="text-xs font-bold text-emerald-400">
                            {t('decisionAI.suggestedPrice', { price: p.suggestedPrice.toFixed(2) })}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )
            )}

            {activeTab === 'top' && (
              report.topPerformers.length === 0 ? (
                <p className="text-xs text-text-secondary py-4 text-center">
                  {t('decisionAI.topEmpty')}
                </p>
              ) : (
                <div className="space-y-2">
                  {report.topPerformers.map((item, idx) => (
                    <div
                      key={idx}
                      className="p-3 rounded-xl bg-white/[0.02] border border-white/5 flex items-center justify-between"
                    >
                      <div className="flex items-center gap-2.5">
                        <span className="w-5 h-5 rounded-full bg-primary/10 text-primary font-bold text-[10px] flex items-center justify-center">
                          #{idx + 1}
                        </span>
                        <div>
                          <h4 className="text-xs font-semibold text-foreground">{item.name}</h4>
                          <span className="text-[10px] font-mono text-text-secondary">{item.sku}</span>
                        </div>
                      </div>
                      <div className="text-right">
                        <span className="text-xs font-bold text-foreground block">
                          {t('decisionAI.unitsSold', { count: item.unitsSold })}
                        </span>
                        <span className="text-[10px] text-emerald-400 font-semibold">${item.revenue.toFixed(2)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )
            )}

            {activeTab === 'stagnant' && (
              report.stagnantInventory.length === 0 ? (
                <p className="text-xs text-text-secondary py-4 text-center">
                  {t('decisionAI.stagnantAllGood')}
                </p>
              ) : (
                <div className="space-y-2">
                  {report.stagnantInventory.map((item, idx) => (
                    <div
                      key={idx}
                      className="p-3 rounded-xl bg-white/[0.02] border border-white/5 flex items-center justify-between"
                    >
                      <div>
                        <h4 className="text-xs font-semibold text-foreground">{item.name}</h4>
                        <span className="text-[10px] text-text-secondary">
                          {t('decisionAI.unitsNoMovement', { count: item.stock })}
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="text-xs font-bold text-amber-400 block">${item.costTiedUp.toFixed(2)}</span>
                        <span className="text-[10px] text-text-secondary">{t('decisionAI.tiedUpCapital')}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )
            )}
          </div>
        </div>
      )}
    </div>
  );
}
