"use client";

import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useTranslation } from '@/context/LanguageContext';

interface DatePickerProps {
  value: string; // "YYYY-MM-DD"
  onChange: (dateStr: string) => void;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
}

const MONTH_NAMES_ES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
];

const MONTH_NAMES_EN = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

const DAY_NAMES_ES = ['Do', 'Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá'];
const DAY_NAMES_EN = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

export function DatePicker({
  value,
  onChange,
  placeholder = 'dd/mm/aaaa',
  className = '',
  disabled = false,
}: DatePickerProps) {
  const { language } = useTranslation();
  const isEn = language === 'en';
  const monthNames = isEn ? MONTH_NAMES_EN : MONTH_NAMES_ES;
  const dayNames = isEn ? DAY_NAMES_EN : DAY_NAMES_ES;

  const [isOpen, setIsOpen] = useState(false);
  const [popoverStyle, setPopoverStyle] = useState<React.CSSProperties>({});
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  // Parse initial selected date
  const parsedDate = useMemo(() => {
    if (!value) return null;
    const parts = value.split('-');
    if (parts.length === 3) {
      const y = parseInt(parts[0], 10);
      const m = parseInt(parts[1], 10) - 1;
      const d = parseInt(parts[2], 10);
      return new Date(y, m, d);
    }
    return null;
  }, [value]);

  // View state for current calendar month/year
  const [viewYear, setViewYear] = useState(() => parsedDate ? parsedDate.getFullYear() : new Date().getFullYear());
  const [viewMonth, setViewMonth] = useState(() => parsedDate ? parsedDate.getMonth() : new Date().getMonth());

  // Keep view aligned if value changes from outside
  useEffect(() => {
    if (parsedDate) {
      setViewYear(parsedDate.getFullYear());
      setViewMonth(parsedDate.getMonth());
    }
  }, [parsedDate]);

  const updatePopoverPosition = useCallback(() => {
    if (!triggerRef.current || typeof window === 'undefined') return;
    const rect = triggerRef.current.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = Math.min(300, vw - 24);
    const estHeight = 330;
    const gap = 8;
    const spaceBelow = vh - rect.bottom - gap - 12;
    const spaceAbove = rect.top - gap - 12;
    const openUp = spaceBelow < estHeight && spaceAbove > spaceBelow;
    const left = Math.max(12, Math.min(rect.left, vw - width - 12));

    setPopoverStyle(
      openUp
        ? { position: 'fixed', bottom: vh - rect.top + gap, left, width }
        : { position: 'fixed', top: rect.bottom + gap, left, width }
    );
  }, []);

  // Click outside to close + keep portal aligned
  useEffect(() => {
    if (!isOpen) return;
    updatePopoverPosition();

    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        containerRef.current &&
        !containerRef.current.contains(target) &&
        (!popoverRef.current || !popoverRef.current.contains(target))
      ) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', updatePopoverPosition);
    window.addEventListener('scroll', updatePopoverPosition, true);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', updatePopoverPosition);
      window.removeEventListener('scroll', updatePopoverPosition, true);
    };
  }, [isOpen, updatePopoverPosition]);

  const handlePrevMonth = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear(prev => prev - 1);
    } else {
      setViewMonth(prev => prev - 1);
    }
  };

  const handleNextMonth = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear(prev => prev + 1);
    } else {
      setViewMonth(prev => prev + 1);
    }
  };

  const handleSelectDay = (day: number) => {
    const mStr = String(viewMonth + 1).padStart(2, '0');
    const dStr = String(day).padStart(2, '0');
    onChange(`${viewYear}-${mStr}-${dStr}`);
    setIsOpen(false);
  };

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    onChange('');
    setIsOpen(false);
  };

  const handleToday = (e: React.MouseEvent) => {
    e.stopPropagation();
    const today = new Date();
    const yStr = today.getFullYear();
    const mStr = String(today.getMonth() + 1).padStart(2, '0');
    const dStr = String(today.getDate()).padStart(2, '0');
    setViewYear(today.getFullYear());
    setViewMonth(today.getMonth());
    onChange(`${yStr}-${mStr}-${dStr}`);
    setIsOpen(false);
  };

  // Generate calendar grid (days in month, blank offset)
  const calendarDays = useMemo(() => {
    const firstDayIndex = new Date(viewYear, viewMonth, 1).getDay(); // 0 is Sunday
    const daysInCurrentMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const daysInPrevMonth = new Date(viewYear, viewMonth, 0).getDate();

    const days = [];

    // Previous month padding
    for (let i = firstDayIndex - 1; i >= 0; i--) {
      days.push({
        day: daysInPrevMonth - i,
        isCurrentMonth: false,
        key: `prev-${i}`
      });
    }

    // Current month days
    for (let i = 1; i <= daysInCurrentMonth; i++) {
      days.push({
        day: i,
        isCurrentMonth: true,
        key: `curr-${i}`
      });
    }

    // Next month padding to fill grid (multiple of 7)
    const remaining = (7 - (days.length % 7)) % 7;
    for (let i = 1; i <= remaining; i++) {
      days.push({
        day: i,
        isCurrentMonth: false,
        key: `next-${i}`
      });
    }

    return days;
  }, [viewYear, viewMonth]);

  const today = new Date();
  const isToday = (day: number) => 
    today.getDate() === day && today.getMonth() === viewMonth && today.getFullYear() === viewYear;

  const isSelected = (day: number) => 
    parsedDate !== null && 
    parsedDate.getDate() === day && 
    parsedDate.getMonth() === viewMonth && 
    parsedDate.getFullYear() === viewYear;

  // Format display string
  const displayString = useMemo(() => {
    if (!parsedDate) return '';
    const dStr = String(parsedDate.getDate()).padStart(2, '0');
    const mStr = String(parsedDate.getMonth() + 1).padStart(2, '0');
    const yStr = parsedDate.getFullYear();
    return `${dStr}/${mStr}/${yStr}`;
  }, [parsedDate]);

  return (
    <div className={`relative ${className}`} ref={containerRef}>
      {/* Trigger Button */}
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        onClick={() => !disabled && setIsOpen(!isOpen)}
        className={`w-full bg-input/80 hover:bg-input rounded-xl px-4 py-3 min-h-[46px] focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all flex items-center justify-between shadow-inner group ${
          isOpen
            ? 'border border-primary ring-2 ring-primary/40 bg-input'
            : 'border border-white/10 hover:border-primary/40'
        } ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer text-foreground'}`}
      >
        <div className="flex items-center gap-2.5 truncate">
          <svg className="w-4 h-4 text-primary shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
          </svg>
          <span className={`text-sm font-medium ${displayString ? 'text-foreground font-mono' : 'text-text-secondary'}`}>
            {displayString || placeholder}
          </span>
        </div>

        <div className={`w-6 h-6 rounded-lg bg-white/5 border border-white/5 flex items-center justify-center shrink-0 ml-2 transition-all duration-200 group-hover:bg-white/10 ${isOpen ? 'rotate-180 border-primary/30 text-primary' : 'text-text-secondary'}`}>
          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M19 9l-7 7-7-7" />
          </svg>
        </div>
      </button>

      {/* Popover Calendar rendered via Portal so it never clips inside modals */}
      {typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {isOpen && (
            <motion.div
              ref={popoverRef}
              initial={{ opacity: 0, y: -6, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6, scale: 0.98 }}
              transition={{ duration: 0.15 }}
              style={popoverStyle}
              className="bg-[#0C1017]/98 backdrop-blur-2xl border border-primary/30 rounded-2xl z-[140] shadow-[0_18px_55px_rgba(0,0,0,0.9)] p-4 flex flex-col select-none"
            >
            {/* Header: Month/Year navigation */}
            <div className="flex items-center justify-between pb-3 border-b border-white/10 mb-3">
              <span className="text-sm font-heading font-bold text-foreground capitalize tracking-wide">
                {monthNames[viewMonth]} {viewYear}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={handlePrevMonth}
                  className="w-7 h-7 rounded-lg bg-white/5 hover:bg-white/10 hover:border-primary/40 border border-white/10 flex items-center justify-center text-text-secondary hover:text-foreground transition-all"
                  title="Anterior"
                >
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M15 19l-7-7 7-7" />
                  </svg>
                </button>
                <button
                  type="button"
                  onClick={handleNextMonth}
                  className="w-7 h-7 rounded-lg bg-white/5 hover:bg-white/10 hover:border-primary/40 border border-white/10 flex items-center justify-center text-text-secondary hover:text-foreground transition-all"
                  title="Siguiente"
                >
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M9 5l7 7-7 7" />
                  </svg>
                </button>
              </div>
            </div>

            {/* Days of Week header */}
            <div className="grid grid-cols-7 gap-1 text-center mb-1">
              {dayNames.map((d, idx) => (
                <div key={idx} className="text-[11px] font-semibold text-text-secondary py-1">
                  {d}
                </div>
              ))}
            </div>

            {/* Days grid */}
            <div className="grid grid-cols-7 gap-1">
              {calendarDays.map((item) => {
                if (!item.isCurrentMonth) {
                  return (
                    <div
                      key={item.key}
                      className="h-8 flex items-center justify-center text-xs text-white/15"
                    >
                      {item.day}
                    </div>
                  );
                }

                const sel = isSelected(item.day);
                const tod = isToday(item.day);

                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => handleSelectDay(item.day)}
                    className={`h-8 w-8 mx-auto flex items-center justify-center rounded-xl text-xs font-medium transition-all ${
                      sel
                        ? 'bg-primary text-black font-bold shadow-[0_0_15px_rgba(0,255,194,0.4)] scale-105'
                        : tod
                        ? 'border border-primary/50 text-primary font-semibold hover:bg-primary/10'
                        : 'text-white/80 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    {item.day}
                  </button>
                );
              })}
            </div>

            {/* Footer actions */}
            <div className="flex items-center justify-between pt-3 mt-3 border-t border-white/10 text-xs">
              <button
                type="button"
                onClick={handleClear}
                className="min-w-[55px] text-left text-text-secondary hover:text-rose-400 transition-colors font-medium"
              >
                {isEn ? 'Clear' : 'Borrar'}
              </button>
              <button
                type="button"
                onClick={handleToday}
                className="min-w-[55px] text-right text-primary hover:text-primary/80 font-bold transition-colors"
              >
                {isEn ? 'Today' : 'Hoy'}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>,
      document.body
      )}
    </div>
  );
}
