import { pickAccessibleOnColor } from './contrast';
import { hexToArgbInt } from './oklch';
import { ALL_TOKEN_KEYS, type NativeTheme, type ThemeMode, type ThemeTokenKey, type ThemeTokens } from './tokens';

/**
 * Converts MAAT ThemeTokens into a cross-platform native theme contract:
 * - `colors`: hex tokens for React Native / JSON consumers
 * - `argb`: 32-bit 0xFFRRGGBB integers for Flutter `Color(...)`
 * - `flutterColorScheme`: Flutter 3.x non-deprecated ColorScheme fields
 * - `flutterExtension`: additional MAAT hover/status/muted tokens for ThemeExtension
 */
export function toNativeTheme(tokens: ThemeTokens, mode: ThemeMode): NativeTheme {
  const argb = {} as Record<ThemeTokenKey, number>;
  for (const key of ALL_TOKEN_KEYS) {
    argb[key] = hexToArgbInt(tokens[key]);
  }
  return {
    mode,
    isDark: mode === 'dark',
    colors: { ...tokens },
    argb,
    flutterColorScheme: {
      brightness: mode,
      primary: argb.primary,
      onPrimary: argb.onPrimary,
      primaryContainer: argb.primaryContainer,
      onPrimaryContainer: argb.onPrimaryContainer,
      secondary: argb.secondary,
      onSecondary: argb.onSecondary,
      tertiary: argb.accent,
      onTertiary: argb.onAccent,
      surface: argb.surface,
      surfaceContainerLowest: argb.background,
      surfaceContainerHighest: argb.surfaceVariant,
      onSurface: argb.text,
      onSurfaceVariant: argb.textMuted,
      outline: argb.border,
      error: argb.danger,
      onError: hexToArgbInt(pickAccessibleOnColor(tokens.danger)),
    },
    flutterExtension: {
      background: argb.background,
      primaryHover: argb.primaryHover,
      secondaryHover: argb.secondaryHover,
      textMuted: argb.textMuted,
      success: argb.success,
      warning: argb.warning,
      danger: argb.danger,
    },
  };
}
