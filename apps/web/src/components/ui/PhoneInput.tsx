"use client";

import { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useTranslation } from '@/context/LanguageContext';
import { ScrollIndicatorArea } from './ScrollIndicatorArea';

export interface CountryItem {
  name: string;
  code: string;
  flag: string;
  iso: string;
  placeholder: string;
}

export const LATAM_COUNTRIES: CountryItem[] = [
  { name: 'México', code: '+52', flag: '🇲🇽', iso: 'MX', placeholder: '55 1234 5678' },
  { name: 'Colombia', code: '+57', flag: '🇨🇴', iso: 'CO', placeholder: '300 123 4567' },
  { name: 'Argentina', code: '+54', flag: '🇦🇷', iso: 'AR', placeholder: '11 1234 5678' },
  { name: 'Chile', code: '+56', flag: '🇨🇱', iso: 'CL', placeholder: '9 1234 5678' },
  { name: 'Perú', code: '+51', flag: '🇵🇪', iso: 'PE', placeholder: '912 345 678' },
  { name: 'Ecuador', code: '+593', flag: '🇪🇨', iso: 'EC', placeholder: '99 123 4567' },
  { name: 'Guatemala', code: '+502', flag: '🇬🇹', iso: 'GT', placeholder: '5123 4567' },
  { name: 'Costa Rica', code: '+506', flag: '🇨🇷', iso: 'CR', placeholder: '8123 4567' },
  { name: 'Panamá', code: '+507', flag: '🇵🇦', iso: 'PA', placeholder: '6123 4567' },
  { name: 'Rep. Dominicana', code: '+1', flag: '🇩🇴', iso: 'DO', placeholder: '809 123 4567' },
  { name: 'Uruguay', code: '+598', flag: '🇺🇾', iso: 'UY', placeholder: '91 234 567' },
  { name: 'Paraguay', code: '+595', flag: '🇵🇾', iso: 'PY', placeholder: '981 123456' },
  { name: 'Bolivia', code: '+591', flag: '🇧🇴', iso: 'BO', placeholder: '7123 4567' },
  { name: 'El Salvador', code: '+503', flag: '🇸🇻', iso: 'SV', placeholder: '7123 4567' },
  { name: 'Honduras', code: '+504', flag: '🇭🇳', iso: 'HN', placeholder: '9123 4567' },
  { name: 'Nicaragua', code: '+505', flag: '🇳🇮', iso: 'NI', placeholder: '8123 4567' },
  { name: 'Venezuela', code: '+58', flag: '🇻🇪', iso: 'VE', placeholder: '412 123 4567' },
  { name: 'Brasil', code: '+55', flag: '🇧🇷', iso: 'BR', placeholder: '11 91234 5678' },
  { name: 'Puerto Rico', code: '+1', flag: '🇵🇷', iso: 'PR', placeholder: '787 123 4567' },
  { name: 'Cuba', code: '+53', flag: '🇨🇺', iso: 'CU', placeholder: '5 123 4567' },
  { name: 'España', code: '+34', flag: '🇪🇸', iso: 'ES', placeholder: '612 345 678' },
  { name: 'Estados Unidos', code: '+1', flag: '🇺🇸', iso: 'US', placeholder: '202 555 0123' },
  { name: 'Canadá', code: '+1', flag: '🇨🇦', iso: 'CA', placeholder: '416 555 0123' },
];

export interface PhoneInputProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}

export function PhoneInput({
  id,
  value,
  onChange,
  placeholder,
  disabled = false,
  className = '',
}: PhoneInputProps) {
  const { language } = useTranslation();

  // Parse initial value if it starts with an existing country code
  const initialCountry = useMemo(() => {
    if (!value) return LATAM_COUNTRIES[0]; // Default to México
    const match = LATAM_COUNTRIES.find(c => value.startsWith(c.code));
    return match || LATAM_COUNTRIES[0];
  }, []);

  const [selectedCountry, setSelectedCountry] = useState<CountryItem>(initialCountry);
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [menuStyle, setMenuStyle] = useState<React.CSSProperties>({});
  const [openUpward, setOpenUpward] = useState(false);
  
  // Extract number part without the country code prefix
  const rawNumber = useMemo(() => {
    if (!value) return '';
    if (value.startsWith(selectedCountry.code)) {
      const rest = value.slice(selectedCountry.code.length);
      return rest.startsWith(' ') ? rest.slice(1) : rest;
    }
    return value;
  }, [value, selectedCountry.code]);

  const containerRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const updateMenuPosition = useCallback(() => {
    if (!containerRef.current || typeof window === 'undefined') return;
    const rect = containerRef.current.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const gap = 6;
    const estimatedMaxHeight = 290;
    const spaceBelow = vh - rect.bottom - gap - 12;
    const spaceAbove = rect.top - gap - 12;
    const shouldOpenUp = spaceBelow < Math.min(220, estimatedMaxHeight) && spaceAbove > spaceBelow;

    const width = Math.min(300, Math.max(rect.width, 260), vw - 24);
    const left = Math.max(12, Math.min(rect.left, vw - width - 12));
    const maxHeight = Math.max(
      160,
      Math.min(estimatedMaxHeight, shouldOpenUp ? spaceAbove : spaceBelow)
    );

    setOpenUpward(shouldOpenUp);
    setMenuStyle(
      shouldOpenUp
        ? {
            position: 'fixed',
            bottom: vh - rect.top + gap,
            left,
            width,
            maxHeight,
          }
        : {
            position: 'fixed',
            top: rect.bottom + gap,
            left,
            width,
            maxHeight,
          }
    );
  }, []);

  // Sync selectedCountry when external value changes with a country prefix
  useEffect(() => {
    if (value && value.startsWith('+')) {
      const match = LATAM_COUNTRIES.find(c => value.startsWith(c.code));
      if (match && match.code !== selectedCountry.code) {
        setSelectedCountry(match);
      }
    }
  }, [value, selectedCountry.code]);

  useEffect(() => {
    if (!isOpen) return;

    updateMenuPosition();

    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        containerRef.current &&
        !containerRef.current.contains(target) &&
        (!menuRef.current || !menuRef.current.contains(target))
      ) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    const handleScrollOrResize = (e: Event) => {
      if (menuRef.current && e.target instanceof Node && menuRef.current.contains(e.target)) {
        return;
      }
      updateMenuPosition();
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('scroll', handleScrollOrResize, true);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('scroll', handleScrollOrResize, true);
    };
  }, [isOpen, updateMenuPosition]);

  useEffect(() => {
    if (isOpen) {
      setSearch('');
      const timer = setTimeout(() => {
        searchInputRef.current?.focus({ preventScroll: true });
      }, 40);
      return () => clearTimeout(timer);
    }
  }, [isOpen]);

  const handleCountrySelect = (country: CountryItem) => {
    setSelectedCountry(country);
    setIsOpen(false);
    if (rawNumber && rawNumber.trim()) {
      onChange(`${country.code} ${rawNumber.trim()}`);
    }
  };

  const handleNumberChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    if (!val.trim()) {
      onChange('');
    } else {
      onChange(`${selectedCountry.code} ${val.startsWith(' ') ? val.trimStart() : val}`);
    }
  };

  const filteredCountries = useMemo(() => {
    if (!search.trim()) return LATAM_COUNTRIES;
    const q = search.toLowerCase().trim();
    return LATAM_COUNTRIES.filter(
      c => c.name.toLowerCase().includes(q) || 
           c.code.includes(q) || 
           c.iso.toLowerCase().includes(q)
    );
  }, [search]);

  return (
    <div className={`relative flex items-stretch w-full ${className}`} ref={containerRef}>
      {/* Country Prefix Trigger */}
      <button
        type="button"
        disabled={disabled}
        onClick={() => !disabled && setIsOpen(!isOpen)}
        className="min-h-[44px] h-11 w-20 sm:w-22 flex items-center justify-between gap-1 px-2.5 bg-input hover:bg-white/5 border border-r-0 border-white/10 rounded-l-xl text-foreground text-sm font-medium transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-primary shrink-0 cursor-pointer"
        title={`${selectedCountry.name} (${selectedCountry.code})`}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
      >
        <span className="text-sm font-bold text-primary font-mono shrink-0">{selectedCountry.iso}</span>
        <span className="text-xs text-text-secondary font-mono shrink-0">{selectedCountry.code}</span>
        <svg 
          className={`w-3.5 h-3.5 text-text-secondary transition-transform shrink-0 ${isOpen ? 'rotate-180' : ''}`} 
          fill="none" 
          viewBox="0 0 24 24" 
          stroke="currentColor"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {/* Local Phone Number Input */}
      <input
        id={id}
        type="tel"
        disabled={disabled}
        value={rawNumber}
        onChange={handleNumberChange}
        placeholder={placeholder || selectedCountry.placeholder}
        className="w-full min-h-[44px] h-11 bg-input border border-white/10 rounded-r-xl px-3.5 py-2 text-foreground placeholder:text-text-secondary/50 focus:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-all text-sm outline-none"
      />

      {/* Country Code Dropdown rendered in Portal so it never shifts or clips inside modals */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {isOpen && (
              <motion.div
                ref={menuRef}
                role="listbox"
                initial={{ opacity: 0, y: openUpward ? 6 : -6, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: openUpward ? 6 : -6, scale: 0.98 }}
                transition={{ duration: 0.14 }}
                style={menuStyle}
                className="bg-[#0E131A]/95 backdrop-blur-2xl border border-white/10 rounded-2xl z-[9999] shadow-[0_12px_45px_rgba(0,0,0,0.8)] p-2 flex flex-col overflow-hidden"
              >
                {/* Search Input */}
                <div className="p-1 mb-1.5 border-b border-white/5 pb-2 shrink-0">
                  <div className="relative">
                    <input
                      ref={searchInputRef}
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder={language === 'en' ? 'Search country or code...' : 'Buscar país o lada...'}
                      className="w-full bg-white/5 border border-white/10 rounded-lg pl-8 pr-7 py-1.5 text-xs text-foreground placeholder:text-text-secondary/70 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all"
                      onClick={(e) => e.stopPropagation()}
                    />
                    <svg className="w-3.5 h-3.5 text-text-secondary absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                    </svg>
                    {search && (
                      <button
                        type="button"
                        aria-label={language === 'en' ? 'Clear search' : 'Limpiar búsqueda'}
                        onClick={() => setSearch('')}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-text-secondary hover:text-white cursor-pointer"
                      >
                        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                        </svg>
                      </button>
                    )}
                  </div>
                </div>

                {/* List with subtle semi-transparent scroll indicator */}
                <ScrollIndicatorArea
                  direction="vertical"
                  className="flex-1 min-h-0"
                  contentClassName="overscroll-contain pr-1 space-y-0.5 max-h-[210px]"
                  fadeFromClass="from-[#0E131A]/90"
                >
                  {filteredCountries.length === 0 ? (
                    <div className="py-4 text-center text-xs text-text-secondary">
                      {language === 'en' ? 'No country found' : 'No se encontró ningún país'}
                    </div>
                  ) : (
                    filteredCountries.map((c) => {
                      const isSelected = selectedCountry.iso === c.iso;
                      return (
                        <button
                          key={`${c.iso}-${c.code}`}
                          type="button"
                          role="option"
                          aria-selected={isSelected}
                          onClick={() => handleCountrySelect(c)}
                          className={`w-full text-left px-3 py-2 rounded-xl text-sm transition-all flex items-center justify-between group cursor-pointer ${
                            isSelected
                              ? 'bg-gradient-to-r from-primary/20 to-primary/5 text-white border border-primary/30 shadow-sm'
                              : 'text-white/70 hover:bg-white/10 hover:text-white border border-transparent'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 truncate pr-2">
                            <span className="text-lg leading-none shrink-0" role="img" aria-label={c.name}>
                              {c.flag}
                            </span>
                            <span className="text-xs font-medium truncate">{c.name}</span>
                          </div>
                          <span className="text-xs font-mono text-primary font-semibold shrink-0">
                            {c.code}
                          </span>
                        </button>
                      );
                    })
                  )}
                </ScrollIndicatorArea>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </div>
  );
}
