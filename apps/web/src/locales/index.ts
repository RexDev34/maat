import { es } from './es';
import { en } from './en';

export type Language = 'es' | 'en';

export const translations = {
  es,
  en,
} as const;

export type TranslationSchema = typeof es;

export { es, en };
