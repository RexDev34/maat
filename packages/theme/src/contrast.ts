import { hexToRgb } from './oklch';
import type { ThemeMode, ThemeTokenKey, ThemeTokens } from './tokens';

const toLinear = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

export function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map(toLinear) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(hexA: string, hexB: string): number {
  const lumA = relativeLuminance(hexA);
  const lumB = relativeLuminance(hexB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

export interface ContrastPairRequirement {
  foreground: ThemeTokenKey;
  background: ThemeTokenKey;
  minRatio: number;
}

/**
 * Mandatory WCAG AA contrast pairs defined in maat-rewards-palettes.
 */
export const REQUIRED_CONTRAST_PAIRS: readonly ContrastPairRequirement[] = [
  { foreground: 'onPrimary', background: 'primary', minRatio: 4.5 },
  { foreground: 'primary', background: 'background', minRatio: 3.0 },
  { foreground: 'primary', background: 'surface', minRatio: 3.0 },
  { foreground: 'onPrimaryContainer', background: 'primaryContainer', minRatio: 4.5 },
  { foreground: 'secondary', background: 'background', minRatio: 3.0 },
  { foreground: 'onSecondary', background: 'secondary', minRatio: 4.5 },
  { foreground: 'accent', background: 'background', minRatio: 3.0 },
  { foreground: 'text', background: 'background', minRatio: 4.5 },
  { foreground: 'text', background: 'surface', minRatio: 4.5 },
  { foreground: 'textMuted', background: 'surface', minRatio: 4.5 },
  { foreground: 'textMuted', background: 'background', minRatio: 4.5 },
];

export function pickAccessibleOnColor(bgHex: string): '#FFFFFF' | '#111111' {
  return contrastRatio(bgHex, '#FFFFFF') >= contrastRatio(bgHex, '#111111') ? '#FFFFFF' : '#111111';
}

export function validatePaletteContrast(tokens: ThemeTokens, mode: ThemeMode): string[] {
  const failures: string[] = [];
  for (const pair of REQUIRED_CONTRAST_PAIRS) {
    const ratio = contrastRatio(tokens[pair.foreground], tokens[pair.background]);
    if (ratio < pair.minRatio) {
      failures.push(`${mode}: ${pair.foreground}/${pair.background} = ${ratio.toFixed(2)} < ${pair.minRatio}`);
    }
  }
  return failures;
}
