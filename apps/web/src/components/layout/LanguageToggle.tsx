"use client";

import React from 'react';
import { useLanguage } from '@/context/LanguageContext';

interface LanguageToggleProps {
  className?: string;
  variant?: 'pill' | 'compact' | 'minimal';
}

export function LanguageToggle({ className = '', variant = 'pill' }: LanguageToggleProps) {
  const { language, setLanguage, isSpanish } = useLanguage();

  const toggleLanguage = () => {
    setLanguage(isSpanish ? 'en' : 'es');
  };

  if (variant === 'minimal') {
    return (
      <button
        type="button"
        onClick={toggleLanguage}
        className={`w-16 h-8 text-xs font-semibold rounded-lg border border-white/10 hover:border-primary/40 bg-white/5 hover:bg-white/10 transition-all text-text-secondary hover:text-foreground flex items-center justify-center gap-1.5 focus:outline-none focus:ring-1 focus:ring-primary shrink-0 select-none ${className}`}
        title={isSpanish ? "Switch to English" : "Cambiar a Español"}
        aria-label="Change language / Cambiar idioma"
      >
        <span className="text-sm leading-none shrink-0">{isSpanish ? '🇲🇽' : '🇺🇸'}</span>
        <span className="uppercase tracking-wider font-mono text-[11px] w-5 text-center">{language}</span>
      </button>
    );
  }

  if (variant === 'compact') {
    return (
      <button
        type="button"
        onClick={toggleLanguage}
        className={`relative inline-flex items-center justify-center gap-1.5 w-20 h-9 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 hover:border-primary/30 transition-all text-xs font-medium text-text-secondary hover:text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 shrink-0 select-none ${className}`}
        title={isSpanish ? "Switch to English" : "Cambiar a Español"}
        aria-label="Change language / Cambiar idioma"
      >
        <svg
          className="w-3.5 h-3.5 text-primary shrink-0"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={2}
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M3 5h12M9 3v2m1.048 9.5A18.022 18.022 0 016.412 9m6.088 9h7M11 21l5-10 5 10M12.751 5C11.783 10.77 8.07 15.61 3 18.129"
          />
        </svg>
        <span className="font-semibold uppercase tracking-wider text-[11px] w-5 text-center">{language}</span>
      </button>
    );
  }

  // Pill variant: Segmented switch with ES / EN of fixed dimensions
  return (
    <div
      className={`inline-flex items-center justify-center w-[118px] h-8 p-0.5 rounded-xl bg-black/40 border border-white/10 shadow-inner shrink-0 select-none ${className}`}
      role="group"
      aria-label="Language selection"
    >
      <button
        type="button"
        onClick={() => setLanguage('es')}
        className={`w-14 h-7 rounded-lg text-xs font-bold tracking-wide transition-all flex items-center justify-center gap-1.5 shrink-0 cursor-pointer ${
          isSpanish
            ? 'bg-gradient-to-r from-primary to-accent text-black shadow-sm'
            : 'text-text-secondary hover:text-foreground hover:bg-white/5'
        }`}
        aria-pressed={isSpanish}
      >
        <span className="text-xs shrink-0">🇲🇽</span>
        <span className="text-[11px] w-5 text-center shrink-0">ES</span>
      </button>
      <button
        type="button"
        onClick={() => setLanguage('en')}
        className={`w-14 h-7 rounded-lg text-xs font-bold tracking-wide transition-all flex items-center justify-center gap-1.5 shrink-0 cursor-pointer ${
          !isSpanish
            ? 'bg-gradient-to-r from-primary to-accent text-black shadow-sm'
            : 'text-text-secondary hover:text-foreground hover:bg-white/5'
        }`}
        aria-pressed={!isSpanish}
      >
        <span className="text-xs shrink-0">🇺🇸</span>
        <span className="text-[11px] w-5 text-center shrink-0">EN</span>
      </button>
    </div>
  );
}
