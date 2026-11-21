"use client";

import React, { createContext, useContext, useState, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useTranslation } from '@/context/LanguageContext';

export type AlertType = 'info' | 'success' | 'warning' | 'error' | 'danger';

export interface AlertOptions {
  title?: string;
  message: string;
  type?: AlertType;
  confirmText?: string;
}

export interface ConfirmOptions {
  title?: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  isDestructive?: boolean;
  type?: AlertType;
}

interface AlertModalContextType {
  showAlert: (options: AlertOptions | string) => Promise<void>;
  showConfirm: (options: ConfirmOptions | string) => Promise<boolean>;
}

const AlertModalContext = createContext<AlertModalContextType | undefined>(undefined);

export function AlertModalProvider({ children }: { children: React.ReactNode }) {
  const { t } = useTranslation();
  const [modalState, setModalState] = useState<{
    isOpen: boolean;
    isConfirm: boolean;
    title: string;
    message: string;
    type: AlertType;
    confirmText: string;
    cancelText: string;
    isDestructive: boolean;
  }>({
    isOpen: false,
    isConfirm: false,
    title: '',
    message: '',
    type: 'info',
    confirmText: 'Aceptar',
    cancelText: 'Cancelar',
    isDestructive: false,
  });

  const resolverRef = useRef<((value: boolean) => void) | null>(null);

  const showAlert = useCallback((options: AlertOptions | string): Promise<void> => {
    return new Promise((resolve) => {
      const opts: AlertOptions = typeof options === 'string' ? { message: options } : options;
      
      resolverRef.current = () => resolve();

      setModalState({
        isOpen: true,
        isConfirm: false,
        title: opts.title || (opts.type === 'error' ? t('common.error') : 'Notificación'),
        message: opts.message,
        type: opts.type || 'info',
        confirmText: opts.confirmText || 'Entendido',
        cancelText: '',
        isDestructive: false,
      });
    });
  }, [t]);

  const showConfirm = useCallback((options: ConfirmOptions | string): Promise<boolean> => {
    return new Promise((resolve) => {
      const opts: ConfirmOptions = typeof options === 'string' ? { message: options } : options;
      
      resolverRef.current = (confirmed: boolean) => resolve(confirmed);

      const isDestructive = opts.isDestructive ?? (opts.type === 'danger');

      setModalState({
        isOpen: true,
        isConfirm: true,
        title: opts.title || (isDestructive ? 'Confirmar Acción' : 'Confirmación'),
        message: opts.message,
        type: opts.type || (isDestructive ? 'danger' : 'warning'),
        confirmText: opts.confirmText || (isDestructive ? 'Eliminar' : 'Confirmar'),
        cancelText: opts.cancelText || t('common.cancel'),
        isDestructive,
      });
    });
  }, [t]);

  const handleConfirm = () => {
    setModalState(prev => ({ ...prev, isOpen: false }));
    if (resolverRef.current) {
      resolverRef.current(true);
      resolverRef.current = null;
    }
  };

  const handleCancel = () => {
    setModalState(prev => ({ ...prev, isOpen: false }));
    if (resolverRef.current) {
      resolverRef.current(false);
      resolverRef.current = null;
    }
  };

  const renderIcon = (type: AlertType) => {
    switch (type) {
      case 'error':
      case 'danger':
        return (
          <div className="w-12 h-12 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-400 flex items-center justify-center shrink-0">
            <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          </div>
        );
      case 'warning':
        return (
          <div className="w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-400 flex items-center justify-center shrink-0">
            <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>
        );
      case 'success':
        return (
          <div className="w-12 h-12 rounded-2xl bg-primary/15 border border-primary/30 text-primary flex items-center justify-center shrink-0">
            <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
            </svg>
          </div>
        );
      default:
        return (
          <div className="w-12 h-12 rounded-2xl bg-secondary/15 border border-secondary/30 text-secondary flex items-center justify-center shrink-0">
            <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>
        );
    }
  };

  return (
    <AlertModalContext.Provider value={{ showAlert, showConfirm }}>
      {children}

      <AnimatePresence>
        {modalState.isOpen && (
          <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4">
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={modalState.isConfirm ? handleCancel : handleConfirm}
              className="absolute inset-0 bg-black/75 backdrop-blur-md"
            />

            {/* Dialog Card */}
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              transition={{ duration: 0.2 }}
              className="relative w-full max-w-md bg-[#0C1017]/95 border border-white/15 rounded-3xl p-6 shadow-[0_24px_70px_rgba(0,0,0,0.9)] overflow-hidden flex flex-col gap-4"
              role="alertdialog"
              aria-modal="true"
            >
              {/* Header Icon + Title */}
              <div className="flex items-start gap-4">
                {renderIcon(modalState.type)}
                <div className="flex-1 min-w-0 pt-0.5">
                  <h3 className="text-lg font-heading font-bold text-foreground">
                    {modalState.title}
                  </h3>
                  <p className="text-sm text-text-secondary mt-1 whitespace-pre-wrap leading-relaxed">
                    {modalState.message}
                  </p>
                </div>
              </div>

              {/* Actions */}
              <div className="flex items-center justify-end gap-3 pt-3 border-t border-white/10 mt-2">
                {modalState.isConfirm && (
                  <button
                    type="button"
                    onClick={handleCancel}
                    className="min-h-[42px] px-5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-text-secondary hover:text-foreground transition-all"
                  >
                    {modalState.cancelText}
                  </button>
                )}
                <button
                  type="button"
                  autoFocus
                  onClick={handleConfirm}
                  className={`min-h-[42px] px-6 py-2 rounded-xl text-xs font-bold transition-all shadow-md ${
                    modalState.isDestructive
                      ? 'bg-rose-500 hover:bg-rose-600 text-white shadow-rose-500/20'
                      : 'bg-primary hover:bg-primary/90 text-black shadow-primary/20'
                  }`}
                >
                  {modalState.confirmText}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </AlertModalContext.Provider>
  );
}

export function useAlertModal() {
  const context = useContext(AlertModalContext);
  if (!context) {
    throw new Error('useAlertModal must be used within an AlertModalProvider');
  }
  return context;
}
