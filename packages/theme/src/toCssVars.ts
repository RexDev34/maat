import type { ThemeTokenKey, ThemeTokens } from './tokens';

const CSS_VAR_NAMES: Record<ThemeTokenKey, `--maat-${string}`> = {
  background: '--maat-background',
  surface: '--maat-surface',
  surfaceVariant: '--maat-surface-variant',
  border: '--maat-border',
  text: '--maat-text',
  textMuted: '--maat-text-muted',
  success: '--maat-success',
  warning: '--maat-warning',
  danger: '--maat-danger',
  primary: '--maat-primary',
  primaryHover: '--maat-primary-hover',
  onPrimary: '--maat-on-primary',
  primaryContainer: '--maat-primary-container',
  onPrimaryContainer: '--maat-on-primary-container',
  secondary: '--maat-secondary',
  secondaryHover: '--maat-secondary-hover',
  onSecondary: '--maat-on-secondary',
  accent: '--maat-accent',
  onAccent: '--maat-on-accent',
};

export type MaatCssVars = Record<`--maat-${string}`, string>;

export function toCssVars(tokens: ThemeTokens): MaatCssVars {
  const vars: MaatCssVars = {};
  (Object.keys(CSS_VAR_NAMES) as ThemeTokenKey[]).forEach((key) => {
    vars[CSS_VAR_NAMES[key]] = tokens[key];
  });
  return vars;
}

export { CSS_VAR_NAMES };
