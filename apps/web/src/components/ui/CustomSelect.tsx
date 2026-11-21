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
  allowCustomValue?: boolean;
  createOptionLabel?: (query: string) => string;
  onCreateOption?: (value: string) => void;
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
  searchPlaceholder = 'Buscar opción...',
  allowCustomValue = false,
  createOptionLabel,
  onCreateOption
}: CustomSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const selectedOption = options.find(o => o.value === value);
  const displayLabel = selectedOption 
    ? selectedOption.label 
    : (value && value !== 'new' && value !== 'walk-in' 
        ? value.replace(/^custom:/, '') 
        : (placeholder || 'Seleccionar...'));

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
        className={`w-full bg-input/90 hover:bg-input border border-white/10 hover:border-white/20 rounded-xl ${buttonPadding} focus:border-primary focus:ring-1 focus:ring-primary transition-all flex items-center justify-between shadow-inner group ${disabled ? 'opacity-50 cursor-not-allowed text-white/50' : 'text-foreground'}`}
      >
        <div className="flex items-center gap-2.5 truncate min-w-0 pr-2">
          {selectedOption?.icon || icon}
          <span className={`truncate text-sm font-medium ${selectedOption || (value && value !== 'new') ? 'text-foreground' : 'text-text-secondary'}`}>
            {displayLabel}
          </span>
        </div>
        <div className={`w-6 h-6 rounded-lg bg-white/5 border border-white/5 flex items-center justify-center shrink-0 ml-2 transition-all duration-200 group-hover:bg-white/10 ${isOpen ? 'rotate-180 border-primary/30 text-primary' : 'text-text-secondary'}`}>
          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M19 9l-7 7-7-7" />
          </svg>
        </div>
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }}
            transition={{ duration: 0.15 }}
            className="absolute left-0 right-0 top-full mt-2 bg-[#0C1017]/95 backdrop-blur-2xl border border-white/15 rounded-2xl z-[60] shadow-[0_16px_50px_rgba(0,0,0,0.85)] p-1.5 flex flex-col"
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
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        if (allowCustomValue && searchQuery.trim()) {
                          const val = searchQuery.trim();
                          if (onCreateOption) {
                            onCreateOption(val);
                          } else {
                            onChange(val);
                          }
                          setIsOpen(false);
                        } else if (filteredOptions.length > 0) {
                          onChange(filteredOptions[0].value);
                          setIsOpen(false);
                        }
                      }
                    }}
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
              {allowCustomValue && searchQuery.trim() && (
                <button
                  type="button"
                  onClick={() => {
                    const customVal = searchQuery.trim();
                    if (onCreateOption) {
                      onCreateOption(customVal);
                    } else {
                      onChange(customVal);
                    }
                    setIsOpen(false);
                  }}
                  className="w-full text-left px-3 py-2 rounded-xl text-xs sm:text-sm transition-all flex items-center gap-2 bg-primary/10 hover:bg-primary/20 text-primary border border-primary/25 hover:border-primary/50 font-medium mb-1 group"
                >
                  <div className="w-5 h-5 rounded-md bg-primary/20 text-primary flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform">
                    <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M12 4v16m8-8H4" />
                    </svg>
                  </div>
                  <span className="truncate">
                    {createOptionLabel ? createOptionLabel(searchQuery.trim()) : `Usar "${searchQuery.trim()}"`}
                  </span>
                </button>
              )}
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
                    className={`w-full text-left px-3 py-2.5 rounded-xl text-xs sm:text-sm transition-all flex items-center justify-between group ${
                      value === option.value 
                        ? 'bg-gradient-to-r from-primary/20 to-primary/5 text-primary font-semibold border border-primary/30 shadow-sm' 
                        : 'text-white/70 hover:bg-white/10 hover:text-white border border-transparent'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 truncate pr-2">
                      {option.icon}
                      <div className="truncate">
                        <div className="truncate text-xs sm:text-sm font-medium">{option.label}</div>
                        {option.sublabel && (
                          <div className="text-[11px] text-text-secondary/70 truncate">{option.sublabel}</div>
                        )}
                      </div>
                    </div>
                    {value === option.value && (
                      <div className="w-5 h-5 rounded-full bg-primary/20 text-primary flex items-center justify-center shrink-0">
                        <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                        </svg>
                      </div>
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
