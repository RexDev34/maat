import { contrastRatio, pickAccessibleOnColor, validatePaletteContrast } from './contrast';
import { hexToOklch, oklchToHex } from './oklch';
import type {
  GeneratedPalette,
  GeneratedPalettesBundle,
  OklchColor,
  PaletteRecipe,
  SharedTokens,
  ThemeMode,
  ThemeTokens,
  TonalRamp,
  TonalStop,
} from './tokens';

const STOPS: readonly TonalStop[] = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];
const L_STOPS = [0.975, 0.94, 0.88, 0.8, 0.71, 0.62, 0.54, 0.46, 0.38, 0.3, 0.23] as const;
const C_FACT = [0.18, 0.32, 0.55, 0.78, 0.93, 1, 1, 0.94, 0.82, 0.66, 0.5] as const;
const MAX_HUE_SHIFT = 40;
const MAX_SECONDARY_HUE_SHIFT = 60;
const MAX_COMPLEMENTARY_ACCENT_CHROMA = 0.6;

/**
 * Recetas curadas. `minPlan` sigue la regla de planes (docs/planes/especificacion-planes.md):
 * Free = 1 paleta (Original), Starter = 3 paletas, Pro y Enterprise = todas.
 * El super-admin aprueba cada paleta antes de publicarla en paletteCatalog.
 */
export const DEFAULT_RECIPES: readonly PaletteRecipe[] = [
  { id: 'original', name: 'Original', minPlan: 'free', hue: 0, chroma: 1, light: 0, secondaryHue: 18, accentHue: 36 },
  { id: 'suave', name: 'Suave', minPlan: 'starter', hue: 0, chroma: 0.7, light: 0.04, secondaryHue: 18, accentHue: 36 },
  { id: 'profunda', name: 'Profunda', minPlan: 'starter', hue: 0, chroma: 1, light: -0.06, secondaryHue: -18, accentHue: 24 },
  { id: 'analoga-calida', name: 'Análoga cálida', minPlan: 'pro', hue: 18, chroma: 1, light: 0, secondaryHue: 36, accentHue: -18 },
  { id: 'analoga-fria', name: 'Análoga fría', minPlan: 'pro', hue: -18, chroma: 1, light: 0, secondaryHue: -36, accentHue: 18 },
  { id: 'niebla', name: 'Niebla', minPlan: 'pro', hue: 0, chroma: 0.6, light: 0.02, secondaryHue: 0, accentHue: 18, secondaryChroma: 0.45 },
  { id: 'contraste', name: 'Contraste', minPlan: 'pro', hue: 0, chroma: 1.1, light: -0.02, secondaryHue: 36, accentHue: -36 },
  { id: 'duotono', name: 'Duotono', minPlan: 'pro', hue: 0, chroma: 1, light: 0, secondaryHue: 36, accentHue: 36, secondaryChroma: 1 },
  { id: 'acento-complementario', name: 'Acento complementario', minPlan: 'pro', hue: 0, chroma: 1, light: 0, secondaryHue: 18, accentHue: 180, accentChroma: 0.55 },
  { id: 'medianoche', name: 'Medianoche', minPlan: 'pro', hue: -8, chroma: 0.9, light: -0.03, secondaryHue: 20, accentHue: 40, defaultMode: 'dark' },
  { id: 'ejecutiva', name: 'Ejecutiva', minPlan: 'pro', hue: 0, chroma: 0.45, light: -0.04, secondaryHue: 0, accentHue: 18, secondaryChroma: 0.3 },
  { id: 'temporada', name: 'Temporada', minPlan: 'pro', hue: 30, chroma: 1, light: 0, secondaryHue: 54, accentHue: -20, status: 'draft' },
];

function buildRamp(params: { H: number; C: number; lightShift?: number }): TonalRamp {
  const { H, C, lightShift = 0 } = params;
  const out = {} as TonalRamp;
  STOPS.forEach((stop, i) => {
    out[stop] = oklchToHex({
      L: Math.min(0.985, Math.max(0.12, (L_STOPS[i] ?? 0.5) + lightShift)),
      C: C * (C_FACT[i] ?? 1),
      H,
    });
  });
  return out;
}

export function buildSharedBase(seed: OklchColor): Record<ThemeMode, SharedTokens> {
  const neutral = (L: number, C = 0.012) => oklchToHex({ L, C, H: seed.H });
  const state = (H: number, L: number, C: number) => oklchToHex({ L, C, H });
  return {
    light: {
      background: neutral(0.985, 0.004),
      surface: neutral(1, 0),
      surfaceVariant: neutral(0.955, 0.008),
      border: neutral(0.88, 0.012),
      text: neutral(0.22, 0.02),
      textMuted: neutral(0.45, 0.018),
      success: state(150, 0.52, 0.13),
      warning: state(70, 0.6, 0.14),
      danger: state(27, 0.52, 0.19),
    },
    dark: {
      background: neutral(0.17, 0.012),
      surface: neutral(0.21, 0.014),
      surfaceVariant: neutral(0.26, 0.016),
      border: neutral(0.34, 0.016),
      text: neutral(0.95, 0.008),
      textMuted: neutral(0.74, 0.012),
      success: state(150, 0.74, 0.14),
      warning: state(75, 0.8, 0.14),
      danger: state(25, 0.7, 0.16),
    },
  };
}

type Ramps = GeneratedPalette['ramps'];

function shiftLightness(hex: string, deltaL: number): string {
  const c = hexToOklch(hex);
  return oklchToHex({ ...c, L: Math.min(0.98, Math.max(0.06, c.L + deltaL)) });
}

function buildModeTokens(
  mode: ThemeMode,
  base: Record<ThemeMode, SharedTokens>,
  ramps: Ramps
): { tokens: ThemeTokens; failures: string[] } {
  const isLight = mode === 'light';
  const pickStop = (rp: TonalRamp, lightStop: TonalStop, darkStop: TonalStop) =>
    rp[isLight ? lightStop : darkStop];

  const primary = pickStop(ramps.primary, 600, 400);
  const secondary = pickStop(ramps.secondary, 600, 400);
  const accent = pickStop(ramps.accent, 500, 400);

  const tokens: ThemeTokens = {
    ...base[mode],
    primary,
    primaryHover: pickStop(ramps.primary, 700, 300),
    onPrimary: pickAccessibleOnColor(primary),
    primaryContainer: pickStop(ramps.primary, 100, 900),
    onPrimaryContainer: pickStop(ramps.primary, 900, 100),
    secondary,
    secondaryHover: pickStop(ramps.secondary, 700, 300),
    onSecondary: pickAccessibleOnColor(secondary),
    accent,
    onAccent: pickAccessibleOnColor(accent),
  };

  // Ajuste automatico de luminosidad para cumplir WCAG AA contra fondo y superficie.
  for (const key of ['primary', 'secondary', 'accent'] as const) {
    const startL = hexToOklch(tokens[key]).L;
    let guard = 0;
    const needsBg = () => contrastRatio(tokens[key], tokens.background) < 3.0;
    const needsSurface = () => key === 'primary' && contrastRatio(tokens[key], tokens.surface) < 3.0;
    const needsOn = () =>
      key !== 'accent' && contrastRatio(tokens[key], pickAccessibleOnColor(tokens[key])) < 4.5;
    while ((needsBg() || needsSurface() || needsOn()) && guard++ < 14) {
      const c = hexToOklch(tokens[key]);
      const nextL = Math.min(0.96, Math.max(0.08, c.L + (isLight ? -0.025 : 0.025)));
      tokens[key] = oklchToHex({ ...c, L: nextL });
    }
    const deltaL = hexToOklch(tokens[key]).L - startL;
    if (Math.abs(deltaL) > 1e-4) {
      if (key === 'primary') tokens.primaryHover = shiftLightness(tokens.primaryHover, deltaL);
      else if (key === 'secondary') tokens.secondaryHover = shiftLightness(tokens.secondaryHover, deltaL);
    }
    if (key === 'primary') tokens.onPrimary = pickAccessibleOnColor(tokens.primary);
    if (key === 'secondary') tokens.onSecondary = pickAccessibleOnColor(tokens.secondary);
    if (key === 'accent') tokens.onAccent = pickAccessibleOnColor(tokens.accent);
  }

  return { tokens, failures: validatePaletteContrast(tokens, mode) };
}

export function generatePalettes(
  seedHex: string,
  recipes: readonly PaletteRecipe[] = DEFAULT_RECIPES
): GeneratedPalettesBundle {
  const seed = hexToOklch(seedHex);
  const base = buildSharedBase(seed);

  const palettes: GeneratedPalette[] = recipes.map((recipe) => {
    const issues: string[] = [];
    if (Math.abs(recipe.hue) > MAX_HUE_SHIFT || Math.abs(recipe.secondaryHue) > MAX_SECONDARY_HUE_SHIFT) {
      issues.push('tono fuera de la familia del icono');
    }
    if (
      Math.abs(recipe.accentHue) > MAX_HUE_SHIFT &&
      (recipe.accentChroma ?? 0.9) > MAX_COMPLEMENTARY_ACCENT_CHROMA
    ) {
      issues.push('acento lejano debe tener croma <= 0.6');
    }

    const primaryChroma = seed.C * recipe.chroma;
    const ramps: Ramps = {
      primary: buildRamp({ H: seed.H + recipe.hue, C: primaryChroma, lightShift: recipe.light }),
      secondary: buildRamp({
        H: seed.H + recipe.secondaryHue,
        C: primaryChroma * (recipe.secondaryChroma ?? 0.75),
        lightShift: recipe.light,
      }),
      accent: buildRamp({
        H: seed.H + recipe.accentHue,
        C: primaryChroma * (recipe.accentChroma ?? 0.9),
        lightShift: recipe.light,
      }),
    };

    const light = buildModeTokens('light', base, ramps);
    const dark = buildModeTokens('dark', base, ramps);
    const rejectReasons = [...issues, ...light.failures, ...dark.failures];

    return {
      id: recipe.id,
      name: recipe.name,
      minPlan: recipe.minPlan,
      defaultMode: recipe.defaultMode ?? 'light',
      status: rejectReasons.length > 0 ? 'rejected' : recipe.status ?? 'pending_review',
      rejectReasons,
      recipe,
      ramps,
      light: light.tokens,
      dark: dark.tokens,
    };
  });

  return {
    generatedAt: new Date().toISOString(),
    seed: {
      hex: seedHex.trim().toUpperCase(),
      oklch: {
        L: Number(seed.L.toFixed(4)),
        C: Number(seed.C.toFixed(4)),
        H: Number(seed.H.toFixed(2)),
      },
    },
    palettes,
  };
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const SAFE_HEX = /^#[0-9A-F]{6}$/i;
const css = (value: string): string => (SAFE_HEX.test(value) ? value : '#000000');

export function renderPalettesPreviewHtml(result: GeneratedPalettesBundle): string {
  const card = (p: GeneratedPalette, mode: ThemeMode) => {
    const t = p[mode];
    const swatches = (
      ['primary', 'secondary', 'accent', 'primaryContainer', 'surfaceVariant', 'success', 'warning', 'danger'] as const
    )
      .map((k) => `<span class="sw" title="${k} ${css(t[k])}" style="background:${css(t[k])}"></span>`)
      .join('');
    return `<div class="card" style="background:${css(t.background)};color:${css(t.text)};border:1px solid ${css(t.border)}">
      <div class="head"><b>${escapeHtml(p.name)}</b> <small style="color:${css(t.textMuted)}">${mode} - ${escapeHtml(p.minPlan)} - ${escapeHtml(p.status)}</small></div>
      <div class="row">${swatches}</div>
      <div class="panel" style="background:${css(t.surface)};border:1px solid ${css(t.border)}">
        <button style="background:${css(t.primary)};color:${css(t.onPrimary)}">Cobrar</button>
        <button style="background:${css(t.secondary)};color:${css(t.onSecondary)}">Nueva orden</button>
        <span class="chip" style="background:${css(t.primaryContainer)};color:${css(t.onPrimaryContainer)}">500 servicios entregados</span>
        <p style="color:${css(t.textMuted)}">Te faltan 8 servicios para Oro</p>
        <div class="bar" style="background:${css(t.surfaceVariant)}"><div style="width:72%;background:${css(t.accent)}"></div></div>
      </div>
      ${p.rejectReasons.length ? `<pre>${escapeHtml(p.rejectReasons.join('\n'))}</pre>` : ''}
    </div>`;
  };
  return `<!doctype html><html lang="es"><meta charset="utf-8"><title>Paletas MAAT</title>
<style>body{font-family:system-ui;margin:24px;background:#f4f4f5}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(320px,1fr));gap:16px}
.card{border-radius:12px;padding:14px}.head{margin-bottom:8px}.row{display:flex;gap:4px;margin-bottom:10px}.sw{width:28px;height:28px;border-radius:6px;display:inline-block}
.panel{border-radius:10px;padding:12px}button{border:0;border-radius:8px;padding:8px 12px;margin:0 6px 8px 0;font-weight:600}
.chip{display:inline-block;border-radius:999px;padding:4px 10px;font-size:12px}.bar{height:8px;border-radius:99px;overflow:hidden}.bar div{height:100%}
pre{color:#b91c1c;font-size:11px;white-space:pre-wrap}</style>
<h1>Paletas MAAT - semilla ${escapeHtml(result.seed.hex)}</h1>
<p>Revisa cada paleta en claro y oscuro. Marca <code>status: "approved"</code> en palettes.json solo las que apruebes.</p>
<div class="grid">${result.palettes.map((p) => card(p, 'light') + card(p, 'dark')).join('')}</div></html>`;
}
