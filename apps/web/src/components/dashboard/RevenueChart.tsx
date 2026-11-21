"use client";

import { useState, useMemo, useEffect } from 'react';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { Sale } from '@/lib/sales';
import { useTranslation } from '@/context/LanguageContext';

interface RevenueChartProps {
  sales: Sale[];
}

type Timeframe = '7d' | '30d' | '12m' | 'all';

export function RevenueChart({ sales }: RevenueChartProps) {
  const { t, language } = useTranslation();
  const [timeframe, setTimeframe] = useState<Timeframe>('7d');
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const chartData = useMemo(() => {
    // Process sales based on timeframe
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
        // Group by day: YYYY-MM-DD
        key = d.toLocaleDateString(language === 'en' ? 'en-US' : 'es-MX', { month: 'short', day: 'numeric' });
      } else if (timeframe === '12m' || timeframe === 'all') {
        // Group by month
        key = d.toLocaleDateString(language === 'en' ? 'en-US' : 'es-MX', { month: 'short', year: 'numeric' });
      }
      
      grouped.set(key, (grouped.get(key) || 0) + sale.total);
    });

    const result = [];
    if (timeframe === '7d' || timeframe === '30d') {
      const days = timeframe === '7d' ? 7 : 30;
      for (let i = days - 1; i >= 0; i--) {
        const d = new Date();
        d.setDate(d.getDate() - i);
        const k = d.toLocaleDateString(language === 'en' ? 'en-US' : 'es-MX', { month: 'short', day: 'numeric' });
        result.push({ name: k, total: grouped.get(k) || 0 });
      }
    } else if (timeframe === '12m') {
      for (let i = 11; i >= 0; i--) {
        const d = new Date();
        d.setMonth(d.getMonth() - i);
        const k = d.toLocaleDateString(language === 'en' ? 'en-US' : 'es-MX', { month: 'short', year: 'numeric' });
        result.push({ name: k, total: grouped.get(k) || 0 });
      }
    } else {
       // all: just sort the Map keys
       const sortedKeys = Array.from(grouped.keys()).sort((a,b) => new Date(a).getTime() - new Date(b).getTime());
       sortedKeys.forEach(k => result.push({ name: k, total: grouped.get(k) || 0 }));
    }

    return result;
  }, [sales, timeframe, language]);

  if (!mounted) {
    return <div className="h-full min-h-[300px] w-full bg-white/5 animate-pulse rounded-lg flex items-center justify-center text-text-secondary text-sm">{t('common.loading')}</div>;
  }

  return (
    <div className="h-full flex flex-col">
      <div className="flex justify-between items-center mb-6">
        <h3 className="text-lg font-medium">{t('dashboard.revenueChartTitle')}</h3>
        <div className="flex bg-white/5 rounded-lg p-1">
          {(['7d', '30d', '12m', 'all'] as Timeframe[]).map(t => (
            <button
              key={t}
              onClick={() => setTimeframe(t)}
              className={`px-3 py-1 text-sm rounded-md transition-colors ${timeframe === t ? 'bg-primary text-background font-medium' : 'text-text-secondary hover:text-foreground'}`}
            >
              {t === '7d' ? '7D' : t === '30d' ? '30D' : t === '12m' ? '12M' : 'ALL'}
            </button>
          ))}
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
