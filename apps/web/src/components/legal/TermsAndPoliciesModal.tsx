"use client";

import { useState } from 'react';
import { getLegalPolicySections, CURRENT_LEGAL_VERSION, CURRENT_LEGAL_DATE } from '@maat/core';

interface TermsAndPoliciesModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAccept?: () => void;
  initialSectionId?: string;
}

export function TermsAndPoliciesModal({
  isOpen,
  onClose,
  onAccept,
  initialSectionId = 'abandonment-clause',
}: TermsAndPoliciesModalProps) {
  const sections = getLegalPolicySections();
  const [activeSectionId, setActiveSectionId] = useState(initialSectionId);
  const [searchQuery, setSearchQuery] = useState('');

  if (!isOpen) return null;

  const activeSection = sections.find((s) => s.id === activeSectionId) || sections[0];

  const filteredSections = searchQuery.trim()
    ? sections.filter(
        (s) =>
          s.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
          s.shortDescription.toLowerCase().includes(searchQuery.toLowerCase()) ||
          s.content.some((c) => c.toLowerCase().includes(searchQuery.toLowerCase()))
      )
    : sections;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="legal-policies-title"
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4 sm:p-6"
    >
      <div className="w-full max-w-4xl bg-[#0E131A] border border-white/10 rounded-3xl shadow-2xl flex flex-col max-h-[90vh] overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between bg-white/[0.02]">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-primary/20 text-primary border border-primary/30">
                v{CURRENT_LEGAL_VERSION}
              </span>
              <span className="text-xs text-text-secondary">Actualizado: {CURRENT_LEGAL_DATE}</span>
            </div>
            <h2 id="legal-policies-title" className="text-lg md:text-xl font-heading font-bold text-foreground mt-0.5">
              Términos de Servicio, Garantía y Políticas Legales
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar modal"
            className="p-2 text-text-secondary hover:text-foreground hover:bg-white/10 rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Search Bar */}
        <div className="px-6 py-3 border-b border-white/5 bg-white/[0.01]">
          <div className="relative">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar cláusula (ej. 30 días, abandono, garantía, refacciones, privacidad)..."
              className="w-full bg-input/80 border border-white/10 rounded-xl pl-9 pr-4 py-2 text-xs text-foreground placeholder:text-text-secondary/60 focus:outline-none focus:border-primary transition-all"
            />
            <svg
              className="w-4 h-4 text-text-secondary absolute left-3 top-1/2 -translate-y-1/2"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
              />
            </svg>
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-text-secondary hover:text-foreground"
              >
                ✕
              </button>
            )}
          </div>
        </div>

        {/* Content Layout */}
        <div className="flex-1 flex flex-col md:flex-row overflow-hidden">
          {/* Navigation Sidebar */}
          <div className="w-full md:w-72 border-r border-white/5 bg-black/20 p-3 space-y-1 overflow-y-auto custom-scrollbar shrink-0">
            {filteredSections.map((sec) => {
              const isSelected = sec.id === activeSectionId;
              const isHighlight = sec.id === 'abandonment-clause';
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => setActiveSectionId(sec.id)}
                  className={`w-full text-left p-3 rounded-xl transition-all flex flex-col gap-1 border ${
                    isSelected
                      ? 'bg-primary/10 border-primary/40 text-foreground shadow-sm'
                      : isHighlight
                      ? 'bg-amber-500/5 hover:bg-amber-500/10 border-amber-500/20 text-amber-200'
                      : 'hover:bg-white/5 border-transparent text-text-secondary hover:text-foreground'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-xs font-semibold line-clamp-1">{sec.title}</span>
                    {isHighlight && (
                      <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                        30 Días
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] opacity-70 line-clamp-2">{sec.shortDescription}</p>
                </button>
              );
            })}
          </div>

          {/* Section Body */}
          <div className="flex-1 p-6 overflow-y-auto custom-scrollbar space-y-4">
            <div className="flex items-start justify-between gap-4 border-b border-white/5 pb-3">
              <div>
                <h3 className="text-base font-heading font-bold text-foreground">{activeSection.title}</h3>
                <p className="text-xs text-text-secondary mt-0.5">{activeSection.shortDescription}</p>
              </div>
              {activeSection.id === 'abandonment-clause' && (
                <div className="px-2.5 py-1 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs font-semibold flex items-center gap-1.5 shrink-0">
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
                    />
                  </svg>
                  Cláusula Crucial
                </div>
              )}
            </div>

            <div className="space-y-3 text-xs md:text-sm text-foreground/90 leading-relaxed font-sans">
              {activeSection.content.map((paragraph, idx) => (
                <div
                  key={idx}
                  className={`p-3 rounded-xl border ${
                    activeSection.id === 'abandonment-clause'
                      ? 'bg-amber-500/[0.04] border-amber-500/20'
                      : 'bg-white/[0.02] border-white/5'
                  }`}
                >
                  <p>{paragraph}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 border-t border-white/10 bg-white/[0.02] flex items-center justify-between gap-3 flex-wrap">
          <p className="text-[11px] text-text-secondary">
            Al registrar una orden o adquirir productos, el cliente manifiesta su consentimiento y aceptación expresa.
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-medium text-text-secondary hover:text-foreground bg-white/5 hover:bg-white/10 transition-colors"
            >
              Cerrar
            </button>
            {onAccept && (
              <button
                type="button"
                onClick={() => {
                  onAccept();
                  onClose();
                }}
                className="px-5 py-2 rounded-xl text-xs font-bold text-black bg-primary hover:bg-primary/90 transition shadow-lg shadow-primary/20"
              >
                Aceptar Políticas y Continuar
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
