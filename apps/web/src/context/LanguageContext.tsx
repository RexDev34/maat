"use client";

import React, { createContext, useContext, useEffect, useState, useMemo, useCallback } from 'react';
import { Language, translations, TranslationSchema } from '@/locales';

interface LanguageContextType {
  language: Language;
  setLanguage: (lang: Language) => void;
  t: (key: string, params?: Record<string, string | number>) => string;
  isSpanish: boolean;
  isEnglish: boolean;
}

const LanguageContext = createContext<LanguageContextType>({
  language: 'es',
  setLanguage: () => {},
  t: (key: string) => key,
  isSpanish: true,
  isEnglish: false,
});

const STORAGE_KEY = 'maat_preferred_language';

// Helper to safely resolve nested keys like "common.save" or "landing.featuresTitle"
function getNestedTranslation(obj: any, path: string): string | undefined {
  if (!obj || !path) return undefined;
  const parts = path.split('.');
  let current: any = obj;
  for (const part of parts) {
    if (current && typeof current === 'object' && part in current) {
      current = current[part];
    } else {
      return undefined;
    }
  }
  return typeof current === 'string' ? current : undefined;
}

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguageState] = useState<Language>('es');
  const [isInitialized, setIsInitialized] = useState(false);

  useEffect(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY) as Language | null;
      if (stored === 'es' || stored === 'en') {
        setLanguageState(stored);
        document.documentElement.lang = stored;
      } else {
        // Detect from browser settings
        const browserLang = (navigator.language || (navigator as any).userLanguage || '').toLowerCase();
        const detected: Language = browserLang.startsWith('en') ? 'en' : 'es';
        setLanguageState(detected);
        document.documentElement.lang = detected;
        localStorage.setItem(STORAGE_KEY, detected);
      }
    } catch {
      // Fallback in case localStorage is blocked
    }
    setIsInitialized(true);
  }, []);

  const setLanguage = useCallback((newLang: Language) => {
    setLanguageState(newLang);
    try {
      localStorage.setItem(STORAGE_KEY, newLang);
      document.cookie = `maat_language=${newLang};path=/;max-age=31536000;SameSite=Lax`;
      document.documentElement.lang = newLang;
    } catch (e) {
      console.warn("Could not save language preference:", e);
    }
  }, []);

  const t = useCallback(
    (key: string, params?: Record<string, string | number>): string => {
      const currentDict = translations[language] || translations.es;
      let text = getNestedTranslation(currentDict, key);

      // Fallback to Spanish or English if key not found in active dictionary
      if (text === undefined) {
        text = getNestedTranslation(translations.es, key) || getNestedTranslation(translations.en, key);
      }

      if (text === undefined) {
        return key;
      }

      if (params) {
        let result = text;
        for (const [pKey, pVal] of Object.entries(params)) {
          result = result.replaceAll(`{${pKey}}`, String(pVal));
        }
        return result;
      }

      return text;
    },
    [language]
  );

  const contextValue = useMemo(
    () => ({
      language,
      setLanguage,
      t,
      isSpanish: language === 'es',
      isEnglish: language === 'en',
    }),
    [language, setLanguage, t]
  );

  return (
    <LanguageContext.Provider value={contextValue}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const context = useContext(LanguageContext);
  if (!context) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return context;
}

export const useTranslation = useLanguage;
