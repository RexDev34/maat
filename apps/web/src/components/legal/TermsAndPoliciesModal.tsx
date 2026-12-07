"use client";

import { useState, useEffect } from 'react';
import { getLegalPolicySections, CURRENT_LEGAL_VERSION, CURRENT_LEGAL_DATE } from '@maat/core';
import { ScrollIndicatorArea } from '@/components/ui/ScrollIndicatorArea';
import { useTranslation } from '@/context/LanguageContext';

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
  const { t } = useTranslation();
  const sections = getLegalPolicySections();
  const [activeSectionId, setActiveSectionId] = useState(initialSectionId);
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setMobileDetailOpen(false);
      return;
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (mobileDetailOpen) {
          setMobileDetailOpen(false);
        } else {
          onClose();
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen, mobileDetailOpen, onClose]);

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

  const handleSelectPolicy = (sectionId: string) => {
    setActiveSectionId(sectionId);
    setMobileDetailOpen(true);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="legal-policies-title"
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-6"
    >
      <div className="w-full max-w-4xl bg-[#0E131A] border border-white/10 rounded-3xl shadow-2xl flex flex-col h-[90dvh] max-h-[90dvh] overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3.5 sm:px-6 sm:py-4 border-b border-white/10 flex items-start justify-between gap-3 bg-white/[0.02] shrink-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-primary/20 text-primary border border-primary/30 shrink-0">
                v{CURRENT_LEGAL_VERSION}
              </span>
              <span className="text-[11px] sm:text-xs text-text-secondary">{t('legalModal.updated')} {CURRENT_LEGAL_DATE}</span>
            </div>
            <h2 id="legal-policies-title" className="text-base sm:text-xl font-heading font-bold text-foreground mt-1 leading-snug">
              {t('legalModal.title')}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('legalModal.closeModalAria')}
            className="w-9 h-9 text-text-secondary hover:text-foreground hover:bg-white/10 rounded-full transition-colors flex items-center justify-center shrink-0 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Search Bar */}
        <div className="px-4 py-2.5 sm:px-6 sm:py-3 border-b border-white/5 bg-white/[0.01] shrink-0">
          <div className="relative">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('legalModal.searchPlaceholder')}
              className="w-full bg-input/80 border border-white/10 rounded-xl pl-9 pr-8 py-2 text-xs text-foreground placeholder:text-text-secondary/60 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all"
            />
            <svg
              className="w-4 h-4 text-text-secondary absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              aria-hidden="true"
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
                aria-label={t('legalModal.clearSearchAria')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-text-secondary hover:text-foreground cursor-pointer"
              >
                ✕
              </button>
            )}
          </div>
        </div>

        {/* Content Layout: Fully Scrollable on Mobile (List <-> Reader Dialog) & Master-Detail on Desktop */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
          {/* Navigation Sidebar (Full scrollable list on mobile when detail is closed; persistent left rail on md+) */}
          <ScrollIndicatorArea
            direction="vertical"
            className={`${
              mobileDetailOpen ? 'hidden md:block' : 'block flex-1 md:flex-none'
            } w-full md:w-72 md:border-r border-white/5 bg-black/20 min-h-0`}
            contentClassName="p-3 space-y-2"
            fadeFromClass="from-[#0B0F15]/90"
          >
            {filteredSections.length === 0 ? (
              <div className="py-10 px-4 text-center text-xs text-text-secondary">
                {t('legalModal.noResults', { query: searchQuery })}
              </div>
            ) : (
              filteredSections.map((sec) => {
                const isSelected = sec.id === activeSectionId;
                const isHighlight = sec.id === 'abandonment-clause';
                return (
                  <button
                    key={sec.id}
                    type="button"
                    onClick={() => handleSelectPolicy(sec.id)}
                    className={`w-full text-left p-3.5 rounded-2xl transition-all flex items-start justify-between gap-2.5 border cursor-pointer ${
                      isSelected
                        ? 'bg-primary/10 border-primary/40 text-foreground shadow-sm'
                        : isHighlight
                        ? 'bg-amber-500/5 hover:bg-amber-500/10 border-amber-500/20 text-amber-200'
                        : 'hover:bg-white/5 border-white/5 md:border-transparent text-text-secondary hover:text-foreground'
                    }`}
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-semibold leading-snug">{sec.title}</span>
                        {isHighlight && (
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30 whitespace-nowrap shrink-0">
                            30 Días
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] opacity-75 line-clamp-2 leading-relaxed">{sec.shortDescription}</p>
                    </div>
                    <svg
                      className="w-4 h-4 text-text-secondary/60 shrink-0 mt-0.5 md:hidden"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                      aria-hidden="true"
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                    </svg>
                  </button>
                );
              })
            )}
          </ScrollIndicatorArea>

          {/* Section Reader Body (Opens as full readable view on mobile when a policy is pressed; always visible on md+) */}
          <div
            className={`${
              mobileDetailOpen ? 'flex' : 'hidden md:flex'
            } flex-1 min-h-0 flex-col overflow-hidden`}
          >
            {/* Mobile Reader Back Bar */}
            <div className="md:hidden px-4 py-2.5 border-b border-white/10 bg-white/[0.03] flex items-center justify-between gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setMobileDetailOpen(false)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:text-primary/80 py-1 px-2 -ml-2 rounded-lg cursor-pointer"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M15 19l-7-7 7-7" />
                </svg>
                <span>{t('legalModal.backToPolicies')}</span>
              </button>
              <button
                type="button"
                onClick={() => setMobileDetailOpen(false)}
                aria-label={t('legalModal.closeReading')}
                className="text-xs font-medium text-text-secondary hover:text-foreground px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 cursor-pointer"
              >
                {t('legalModal.closeReading')}
              </button>
            </div>

            <ScrollIndicatorArea
              direction="vertical"
              className="flex-1 min-h-0"
              contentClassName="p-4 sm:p-6 space-y-4"
              fadeFromClass="from-[#0E131A]/90"
            >
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/5 pb-3">
                <div className="min-w-0 flex-1">
                  <h3 className="text-base font-heading font-bold text-foreground leading-snug">{activeSection.title}</h3>
                  <p className="text-xs text-text-secondary mt-1">{activeSection.shortDescription}</p>
                </div>
                {activeSection.id === 'abandonment-clause' && (
                  <div className="px-2.5 py-1 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs font-semibold flex items-center gap-1.5 shrink-0">
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
                      />
                    </svg>
                    {t('legalModal.crucialClause')}
                  </div>
                )}
              </div>

              <div className="space-y-3 text-xs sm:text-sm text-foreground/90 leading-relaxed font-sans">
                {activeSection.content.map((paragraph, idx) => (
                  <div
                    key={idx}
                    className={`p-3.5 rounded-xl border ${
                      activeSection.id === 'abandonment-clause'
                        ? 'bg-amber-500/[0.04] border-amber-500/20'
                        : 'bg-white/[0.02] border-white/5'
                    }`}
                  >
                    <p>{paragraph}</p>
                  </div>
                ))}
              </div>
            </ScrollIndicatorArea>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-4 py-3.5 sm:px-6 sm:py-4 border-t border-white/10 bg-white/[0.02] flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
          <p className="text-[11px] text-text-secondary leading-snug">
            {t('legalModal.consentNotice')}
          </p>
          <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2 w-full sm:w-auto shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="w-full sm:w-auto min-h-[40px] px-4 py-2 rounded-xl text-xs font-medium text-text-secondary hover:text-foreground bg-white/5 hover:bg-white/10 border border-white/10 transition-colors cursor-pointer text-center"
            >
              {t('legalModal.close')}
            </button>
            {onAccept && (
              <button
                type="button"
                onClick={() => {
                  onAccept();
                  onClose();
                }}
                className="w-full sm:w-auto min-h-[40px] px-4 sm:px-5 py-2 rounded-xl text-xs font-bold text-black bg-primary hover:bg-primary/90 transition shadow-lg shadow-primary/20 cursor-pointer whitespace-nowrap text-center"
              >
                {t('legalModal.acceptAndContinue')}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
