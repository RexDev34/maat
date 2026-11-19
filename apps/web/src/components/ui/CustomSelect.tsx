"use client";

import { useState, useRef, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';

export interface Option {
  value: string;
  label: string;
  sublabel?: string;
  icon?: React.ReactNode;
}

interface CustomSelectProps {
  options: Option[];
  value: string;
  onChange: (value: string) => void;
  icon?: React.ReactNode;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  size?: 'sm' | 'default';
  searchable?: boolean;
  searchPlaceholder?: string;
}

export function CustomSelect({ 
  options, 
  value, 
  onChange, 
  icon, 
  placeholder, 
  className = '', 
  disabled = false, 
  size = 'default',
  searchable,
  searchPlaceholder = 'Buscar opción...'
}: CustomSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const selectedOption = options.find(o => o.value === value);

  const isSearchEnabled = searchable !== undefined ? searchable : options.length > 7;

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  useEffect(() => {
    if (isOpen) {
      setSearchQuery('');
      if (isSearchEnabled) {
        setTimeout(() => searchInputRef.current?.focus(), 50);
      }
    }
  }, [isOpen, isSearchEnabled]);

  const filteredOptions = useMemo(() => {
    if (!searchQuery.trim()) return options;
    const query = searchQuery.toLowerCase().trim();
    return options.filter(opt => 
      opt.label.toLowerCase().includes(query) || 
      (opt.sublabel && opt.sublabel.toLowerCase().includes(query)) ||
      opt.value.toLowerCase().includes(query)
    );
  }, [options, searchQuery]);

  const buttonPadding = size === 'sm' ? 'px-3 py-1.5 text-sm' : 'px-4 py-3';

  return (
    <div className={`relative ${className}`} ref={containerRef}>
      <button
        type="button"
        disabled={disabled}
        onClick={() => !disabled && setIsOpen(!isOpen)}
        className={`w-full bg-input/80 border border-white/5 rounded-xl ${buttonPadding} focus:border-primary focus:ring-1 focus:ring-primary transition-all flex items-center justify-between shadow-inner ${disabled ? 'opacity-50 cursor-not-allowed text-white/50' : 'text-foreground'}`}
      >
        <div className="flex items-center gap-2 truncate">
          {selectedOption?.icon || icon}
          <span className={`truncate ${selectedOption ? 'text-foreground' : 'text-text-secondary'}`}>
            {selectedOption ? selectedOption.label : (placeholder || 'Seleccionar...')}
          </span>
        </div>
        <svg className={`w-5 h-5 text-text-secondary transition-transform shrink-0 ${isOpen ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: -8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.98 }}
            transition={{ duration: 0.15 }}
            className="absolute left-0 right-0 top-full mt-2 bg-[#0E131A]/95 backdrop-blur-2xl border border-white/10 rounded-2xl z-50 shadow-[0_12px_45px_rgba(0,0,0,0.7)] p-2 flex flex-col"
            style={{ maxHeight: '280px' }}
          >
            {isSearchEnabled && (
              <div className="p-1 mb-1.5 border-b border-white/5 pb-2">
                <div className="relative">
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={searchPlaceholder}
                    className="w-full bg-white/5 border border-white/10 rounded-lg pl-8 pr-3 py-1.5 text-xs text-foreground placeholder:text-text-secondary/70 focus:outline-none focus:border-primary/80 transition-all"
                    onClick={(e) => e.stopPropagation()}
                  />
                  <svg className="w-3.5 h-3.5 text-text-secondary absolute left-2.5 top-1/2 -translate-y-1/2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                  </svg>
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-text-secondary hover:text-white"
                    >
                      <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                      </svg>
                    </button>
                  )}
                </div>
              </div>
            )}

            <div className="overflow-y-auto custom-scrollbar overscroll-contain flex-1 pr-1 space-y-1">
              {filteredOptions.length === 0 ? (
                <div className="py-4 text-center text-xs text-text-secondary">
                  No se encontraron resultados
                </div>
              ) : (
                filteredOptions.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => {
                      onChange(option.value);
                      setIsOpen(false);
                    }}
                    className={`w-full text-left px-3 py-2 rounded-xl text-sm transition-all flex items-center justify-between group ${
                      value === option.value 
                        ? 'bg-gradient-to-r from-primary/20 to-primary/5 text-white border border-primary/30 shadow-sm' 
                        : 'text-white/70 hover:bg-white/10 hover:text-white border border-transparent'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 truncate pr-2">
                      {option.icon}
                      <div className="truncate">
                        <div className="truncate text-sm font-medium">{option.label}</div>
                        {option.sublabel && (
                          <div className="text-[11px] text-text-secondary/70 truncate">{option.sublabel}</div>
                        )}
                      </div>
                    </div>
                    {value === option.value && (
                      <svg className="w-4 h-4 text-primary shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                      </svg>
                    )}
                  </button>
                ))
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
