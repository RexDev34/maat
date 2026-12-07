export type ThemeMode = 'light' | 'dark';
export type PlanTier = 'free' | 'starter' | 'pro' | 'enterprise';
export type PaletteStatus = 'approved' | 'retired' | 'pending_review' | 'rejected' | 'draft';

export const SHARED_TOKEN_KEYS = [
  'background',
  'surface',
  'surfaceVariant',
  'border',
  'text',
  'textMuted',
  'success',
  'warning',
  'danger',
] as const;

export const PALETTE_TOKEN_KEYS = [
  'primary',
  'primaryHover',
  'onPrimary',
  'primaryContainer',
  'onPrimaryContainer',
  'secondary',
  'secondaryHover',
  'onSecondary',
  'accent',
  'onAccent',
] as const;

export const ALL_TOKEN_KEYS = [...SHARED_TOKEN_KEYS, ...PALETTE_TOKEN_KEYS] as const;

export type SharedTokenKey = (typeof SHARED_TOKEN_KEYS)[number];
export type PaletteTokenKey = (typeof PALETTE_TOKEN_KEYS)[number];
export type ThemeTokenKey = (typeof ALL_TOKEN_KEYS)[number];
export type SharedTokens = Record<SharedTokenKey, string>;
export type PaletteTokens = Record<PaletteTokenKey, string>;
export type ThemeTokens = SharedTokens & PaletteTokens;

export type TonalStop = 50 | 100 | 200 | 300 | 400 | 500 | 600 | 700 | 800 | 900 | 950;
export type TonalRamp = Record<TonalStop, string>;

export interface OklchColor {
  L: number;
  C: number;
  H: number;
}

export interface PaletteRecipe {
  id: string;
  name: string;
  minPlan: PlanTier;
  hue: number;
  chroma: number;
  light: number;
  secondaryHue: number;
  accentHue: number;
  secondaryChroma?: number;
  accentChroma?: number;
  defaultMode?: ThemeMode;
  status?: Exclude<PaletteStatus, 'rejected'>;
}

export interface GeneratedPalette {
  id: string;
  name: string;
  minPlan: PlanTier;
  defaultMode: ThemeMode;
  status: PaletteStatus;
  rejectReasons: string[];
  recipe: PaletteRecipe;
  ramps: { primary: TonalRamp; secondary: TonalRamp; accent: TonalRamp };
  light: ThemeTokens;
  dark: ThemeTokens;
}

export interface GeneratedPalettesBundle {
  generatedAt: string;
  seed: { hex: string; oklch: OklchColor };
  palettes: GeneratedPalette[];
}

export interface FlutterColorScheme {
  brightness: ThemeMode;
  primary: number;
  onPrimary: number;
  primaryContainer: number;
  onPrimaryContainer: number;
  secondary: number;
  onSecondary: number;
  tertiary: number;
  onTertiary: number;
  surface: number;
  surfaceContainerLowest: number;
  surfaceContainerHighest: number;
  onSurface: number;
  onSurfaceVariant: number;
  outline: number;
  error: number;
  onError: number;
}

export interface FlutterThemeExtension {
  background: number;
  primaryHover: number;
  secondaryHover: number;
  textMuted: number;
  success: number;
  warning: number;
  danger: number;
}

export interface NativeTheme {
  mode: ThemeMode;
  isDark: boolean;
  colors: ThemeTokens;
  argb: Record<ThemeTokenKey, number>;
  flutterColorScheme: FlutterColorScheme;
  flutterExtension: FlutterThemeExtension;
}
