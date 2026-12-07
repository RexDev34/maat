"use client";

import { useState, useMemo, useEffect, useRef } from 'react';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { DailySalesStat, Sale } from '@/lib/sales';
import { useTranslation } from '@/context/LanguageContext';

interface RevenueChartProps {
  sales: Sale[];
  dailyStats?: DailySalesStat[];
}

type Timeframe = '7d' | '30d' | '12m' | 'all';

const TIMEFRAME_OPTIONS: Array<{
  id: Timeframe;
  short: string;
  labelEs: string;
  labelEn: string;
}> = [
  { id: '7d', short: '7D', labelEs: 'Semanal (7D)', labelEn: 'Weekly (7D)' },
  { id: '30d', short: '30D', labelEs: 'Mensual (30D)', labelEn: 'Monthly (30D)' },
  { id: '12m', short: '12M', labelEs: 'Anual (12M)', labelEn: 'Yearly (12M)' },
  { id: 'all', short: 'ALL', labelEs: 'Todo (ALL)', labelEn: 'All Time' },
];

export function RevenueChart({ sales, dailyStats }: RevenueChartProps) {
  const { t, language } = useTranslation();
  const [timeframe, setTimeframe] = useState<Timeframe>('7d');
  const [mounted, setMounted] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const mobileDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!isMobileMenuOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (mobileDropdownRef.current && !mobileDropdownRef.current.contains(event.target as Node)) {
        setIsMobileMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsMobileMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isMobileMenuOpen]);

  const activeOption = TIMEFRAME_OPTIONS.find((opt) => opt.id === timeframe) || TIMEFRAME_OPTIONS[0];

  const chartData = useMemo(() => {
    const locale = language === 'en' ? 'en-US' : 'es-MX';
    const usePreAggregated = Array.isArray(dailyStats) && dailyStats.length > 0;

    if (usePreAggregated) {
      const byDayKey = new Map<string, number>();
      const byMonthKey = new Map<string, number>();

      for (const stat of dailyStats) {
        if (!stat.date) continue;
        // Parse YYYY-MM-DD safely at local noon to avoid timezone date shifts
        const [y, m, d] = stat.date.split('-').map(Number);
        if (!y || !m || !d) continue;
        const dt = new Date(y, m - 1, d, 12, 0, 0);
        const dayLabel = dt.toLocaleDateString(locale, { month: 'short', day: 'numeric' });
        const monthLabel = dt.toLocaleDateString(locale, { month: 'short', year: 'numeric' });
        byDayKey.set(dayLabel, (byDayKey.get(dayLabel) || 0) + stat.revenue);
        byMonthKey.set(monthLabel, (byMonthKey.get(monthLabel) || 0) + stat.revenue);
      }

      const result: Array<{ name: string; total: number }> = [];
      if (timeframe === '7d' || timeframe === '30d') {
        const days = timeframe === '7d' ? 7 : 30;
        for (let i = days - 1; i >= 0; i--) {
          const d = new Date();
          d.setDate(d.getDate() - i);
          const k = d.toLocaleDateString(locale, { month: 'short', day: 'numeric' });
          result.push({ name: k, total: byDayKey.get(k) || 0 });
        }
      } else if (timeframe === '12m') {
        for (let i = 11; i >= 0; i--) {
          const d = new Date();
          d.setMonth(d.getMonth() - i);
          const k = d.toLocaleDateString(locale, { month: 'short', year: 'numeric' });
          result.push({ name: k, total: byMonthKey.get(k) || 0 });
        }
      } else {
        for (const [k, total] of byMonthKey.entries()) {
          result.push({ name: k, total });
        }
      }
      return result;
    }

    // Fallback: process raw sales docs when pre-aggregated stats are not yet populated
    const now = new Date();
    let startDate = new Date();
    
    if (timeframe === '7d') startDate.setDate(now.getDate() - 7);
    if (timeframe === '30d') startDate.setDate(now.getDate() - 30);
    if (timeframe === '12m') startDate.setMonth(now.getMonth() - 12);
    if (timeframe === 'all') startDate = new Date(2000, 0, 1);

    const filteredSales = sales.filter(s => {
      if (!s.createdAt) return false;
      const d = new Date(s.createdAt);
      return d >= startDate;
    });

    // Grouping
    const grouped = new Map<string, number>();

    filteredSales.forEach(sale => {
      const d = new Date(sale.createdAt);
      let key = '';
      
      if (timeframe === '7d' || timeframe === '30d') {
        key = d.toLocaleDateString(locale, { month: 'short', day: 'numeric' });
      } else if (timeframe === '12m' || timeframe === 'all') {
        key = d.toLocaleDateString(locale, { month: 'short', year: 'numeric' });
      }
      
      grouped.set(key, (grouped.get(key) || 0) + sale.total);
    });

    const result = [];
    if (timeframe === '7d' || timeframe === '30d') {
      const days = timeframe === '7d' ? 7 : 30;
      for (let i = days - 1; i >= 0; i--) {
        const d = new Date();
        d.setDate(d.getDate() - i);
        const k = d.toLocaleDateString(locale, { month: 'short', day: 'numeric' });
        result.push({ name: k, total: grouped.get(k) || 0 });
      }
    } else if (timeframe === '12m') {
      for (let i = 11; i >= 0; i--) {
        const d = new Date();
        d.setMonth(d.getMonth() - i);
        const k = d.toLocaleDateString(locale, { month: 'short', year: 'numeric' });
        result.push({ name: k, total: grouped.get(k) || 0 });
      }
    } else {
       const sortedKeys = Array.from(grouped.keys()).sort((a,b) => new Date(a).getTime() - new Date(b).getTime());
       sortedKeys.forEach(k => result.push({ name: k, total: grouped.get(k) || 0 }));
    }

    return result;
  }, [sales, dailyStats, timeframe, language]);

  if (!mounted) {
    return <div className="h-full min-h-[300px] w-full bg-white/5 animate-pulse rounded-lg flex items-center justify-center text-text-secondary text-sm">{t('common.loading')}</div>;
  }

  return (
    <div className="h-full flex flex-col">
      <div className="flex justify-between items-center gap-3 mb-6">
        <h3 className="text-base sm:text-lg font-medium min-w-0 truncate">{t('dashboard.revenueChartTitle')}</h3>

        {/* Mobile (< sm): Compact Dropdown Menu Button */}
        <div className="sm:hidden relative shrink-0" ref={mobileDropdownRef}>
          <button
            type="button"
            onClick={() => setIsMobileMenuOpen((prev) => !prev)}
            aria-haspopup="listbox"
            aria-expanded={isMobileMenuOpen}
            aria-label={language === 'en' ? 'Select chart period' : 'Seleccionar periodo de ventas'}
            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-primary/15 border border-primary/35 text-primary text-xs font-bold flex items-center gap-1.5 cursor-pointer hover:bg-primary/20 transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <span>{activeOption.short}</span>
            <svg
              className={`w-3.5 h-3.5 transition-transform duration-200 ${isMobileMenuOpen ? 'rotate-180' : ''}`}
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              aria-hidden="true"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M19 9l-7 7-7-7" />
            </svg>
          </button>

          {isMobileMenuOpen && (
            <div
              role="listbox"
              className="absolute right-0 top-full mt-2 w-44 rounded-2xl bg-[#0C1017]/95 backdrop-blur-2xl border border-white/15 shadow-[0_14px_40px_rgba(0,0,0,0.85)] p-1.5 z-30 space-y-1"
            >
              {TIMEFRAME_OPTIONS.map((opt) => {
                const isSelected = opt.id === timeframe;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => {
                      setTimeframe(opt.id);
                      setIsMobileMenuOpen(false);
                    }}
                    className={`w-full min-h-[38px] px-3 py-2 rounded-xl text-xs text-left flex items-center justify-between transition border cursor-pointer ${
                      isSelected
                        ? 'bg-primary/10 border-primary text-primary font-medium'
                        : 'border-transparent text-text-secondary hover:text-foreground hover:bg-white/5 font-medium'
                    }`}
                  >
                    <span>{language === 'en' ? opt.labelEn : opt.labelEs}</span>
                    {isSelected && (
                      <svg className="w-3.5 h-3.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                      </svg>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Tablet & Desktop (>= sm): Reference Filter Tabs */}
        <div className="hidden sm:flex items-center gap-1.5 shrink-0">
          {TIMEFRAME_OPTIONS.map((opt) => {
            const isActive = timeframe === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTimeframe(opt.id)}
                className={`px-3 py-1.5 rounded-xl text-xs sm:text-sm whitespace-nowrap transition border cursor-pointer ${
                  isActive
                    ? 'bg-primary/10 border-primary text-primary font-medium shadow-sm shadow-primary/10'
                    : 'bg-card border-border text-text-secondary hover:text-foreground hover:border-border/80'
                }`}
              >
                {opt.short}
              </button>
            );
          })}
        </div>
      </div>
      <div className="flex-1 min-h-0">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
            <defs>
              <linearGradient id="colorTotal" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#10b981" stopOpacity={0.3}/>
                <stop offset="95%" stopColor="#10b981" stopOpacity={0}/>
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#ffffff10" vertical={false} />
            <XAxis dataKey="name" stroke="#ffffff50" fontSize={12} tickLine={false} axisLine={false} />
            <YAxis stroke="#ffffff50" fontSize={12} tickLine={false} axisLine={false} tickFormatter={(value) => `$${value}`} />
            <Tooltip 
              contentStyle={{ backgroundColor: '#1a2228', borderColor: '#ffffff10', borderRadius: '8px' }}
              itemStyle={{ color: '#10b981' }}
              formatter={(value: any) => [`$${Number(value || 0).toFixed(2)}`, 'Revenue']}
            />
            <Area type="monotone" dataKey="total" stroke="#10b981" strokeWidth={2} fillOpacity={1} fill="url(#colorTotal)" />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
