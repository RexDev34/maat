"use client";

import { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';

export interface Option {
  value: string;
  label: string;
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
}

export function CustomSelect({ options, value, onChange, icon, placeholder, className = '', disabled = false, size = 'default' }: CustomSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const selectedOption = options.find(o => o.value === value);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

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
          {icon}
          <span className={`truncate ${selectedOption ? 'text-foreground' : 'text-text-secondary'}`}>
            {selectedOption ? selectedOption.label : (placeholder || 'Select...')}
          </span>
        </div>
        <svg className={`w-5 h-5 text-text-secondary transition-transform shrink-0 ${isOpen ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: -10, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.95 }}
            transition={{ duration: 0.2 }}
            className="absolute left-0 right-0 top-full mt-2 bg-black/80 backdrop-blur-xl border border-white/10 rounded-2xl z-50 shadow-[0_10px_40px_rgba(0,0,0,0.5)] p-2 max-h-60 overflow-y-auto custom-scrollbar"
          >
            {options.map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => {
                  onChange(option.value);
                  setIsOpen(false);
                }}
                className={`w-full text-left px-3 py-2.5 rounded-xl text-sm transition-all flex items-center justify-between mb-1 last:mb-0 group ${
                  value === option.value 
                    ? 'bg-gradient-to-r from-primary/20 to-primary/5 text-white border border-primary/20 shadow-sm' 
                    : 'text-white/60 hover:bg-white/10 hover:text-white border border-transparent'
                }`}
              >
                <span className="truncate pr-4">{option.label}</span>
                {value === option.value && (
                  <svg className="w-4 h-4 text-primary shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                  </svg>
                )}
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
