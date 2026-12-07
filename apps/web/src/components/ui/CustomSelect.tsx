"use client";

import { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { ScrollIndicatorArea } from './ScrollIndicatorArea';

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
  dropdownClassName?: string;
  align?: 'left' | 'right';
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
  dropdownClassName = '',
  align = 'left',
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
  const [menuStyle, setMenuStyle] = useState<React.CSSProperties>({});
  const [openUpward, setOpenUpward] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const selectedOption = options.find(o => o.value === value);
  const displayLabel = selectedOption 
    ? selectedOption.label 
    : (value && value !== 'new' && value !== 'walk-in' 
        ? value.replace(/^custom:/, '') 
        : (placeholder || 'Seleccionar...'));

  const isSearchEnabled = searchable !== undefined ? searchable : options.length > 7;

  const updateMenuPosition = useCallback(() => {
    if (!triggerRef.current || typeof window === 'undefined') return;
    const rect = triggerRef.current.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const gap = 6;
    const estimatedMaxHeight = 280;
    const spaceBelow = vh - rect.bottom - gap - 12;
    const spaceAbove = rect.top - gap - 12;
    const shouldOpenUp = spaceBelow < Math.min(200, estimatedMaxHeight) && spaceAbove > spaceBelow;

    const minWidth = Math.max(rect.width, 190);
    const maxWidth = Math.min(380, vw - 24);
    const width = Math.min(Math.max(minWidth, rect.width), maxWidth);

    let left = align === 'right' ? rect.right - width : rect.left;
    left = Math.max(12, Math.min(left, vw - width - 12));

    const maxHeight = Math.max(140, Math.min(estimatedMaxHeight, shouldOpenUp ? spaceAbove : spaceBelow));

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
  }, [align]);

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
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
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

  const buttonPadding = size === 'sm' ? 'px-2.5 py-1.5 text-xs min-h-[34px]' : 'px-4 py-2.5 min-h-[44px]';

  return (
    <div className={`relative min-w-0 ${className}`} ref={containerRef}>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        onClick={() => !disabled && setIsOpen((prev) => !prev)}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        className={`w-full min-w-0 bg-input/90 hover:bg-input rounded-xl ${buttonPadding} focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all flex items-center justify-between shadow-inner group ${
          isOpen
            ? 'border border-primary ring-2 ring-primary/40 bg-input'
            : 'border border-white/10 hover:border-primary/40'
        } ${disabled ? 'opacity-50 cursor-not-allowed text-white/50' : 'text-foreground cursor-pointer'}`}
      >
        <div className="flex items-center gap-2 truncate min-w-0 pr-1 flex-1">
          {selectedOption?.icon || icon}
          <span className={`truncate text-xs sm:text-sm font-medium ${selectedOption || (value && value !== 'new') ? 'text-foreground' : 'text-text-secondary'}`}>
            {displayLabel}
          </span>
        </div>
        <div className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ml-1.5 transition-all duration-200 ${isOpen ? 'rotate-180 bg-primary/15 border-primary/40 text-primary' : 'bg-white/5 border-white/5 group-hover:bg-white/10 text-text-secondary'}`}>
          <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M19 9l-7 7-7-7" />
          </svg>
        </div>
      </button>

      {typeof document !== 'undefined' && createPortal(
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
              className={`bg-[#0C1017]/98 backdrop-blur-2xl border border-primary/30 rounded-xl z-[140] shadow-[0_18px_55px_rgba(0,0,0,0.9)] p-1.5 flex flex-col overflow-hidden ${dropdownClassName}`}
            >
              {isSearchEnabled && (
                <div className="p-1 mb-1.5 border-b border-white/5 pb-2 shrink-0">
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
                      className="w-full bg-white/5 border border-white/10 rounded-lg pl-8 pr-3 py-1.5 text-xs text-foreground placeholder:text-text-secondary/70 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all"
                      onClick={(e) => e.stopPropagation()}
                    />
                    <svg className="w-3.5 h-3.5 text-text-secondary absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                    </svg>
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        aria-label="Limpiar búsqueda"
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-text-secondary hover:text-white cursor-pointer"
                      >
                        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                        </svg>
                      </button>
                    )}
                  </div>
                </div>
              )}

              <ScrollIndicatorArea
                direction="vertical"
                className="flex-1 min-h-0"
                contentClassName="overscroll-contain pr-0.5 space-y-1"
                fadeFromClass="from-[#0C1017]/95"
              >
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
                    className="w-full text-left px-3 py-2 rounded-xl text-xs sm:text-sm transition-all flex items-center gap-2 bg-primary/10 hover:bg-primary/20 text-primary border border-primary/25 hover:border-primary/50 font-medium mb-1 group cursor-pointer"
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
                      role="option"
                      aria-selected={value === option.value}
                      onClick={() => {
                        onChange(option.value);
                        setIsOpen(false);
                      }}
                      className={`w-full text-left px-3 py-2.5 rounded-xl text-xs sm:text-sm transition-all flex items-center justify-between group cursor-pointer ${
                        value === option.value 
                          ? 'bg-gradient-to-r from-primary/20 to-primary/5 text-primary font-semibold border border-primary/30 shadow-sm' 
                          : 'text-white/75 hover:bg-white/10 hover:text-white border border-transparent'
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
              </ScrollIndicatorArea>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body
      )}
    </div>
  );
}
