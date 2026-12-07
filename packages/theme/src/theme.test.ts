import { describe, expect, it } from 'vitest';
import {
  ALL_TOKEN_KEYS,
  DEFAULT_RECIPES,
  contrastRatio,
  generatePalettes,
  hexToArgbInt,
  hexToOklch,
  hueDeltaDegrees,
  oklchToHex,
  renderPalettesPreviewHtml,
  toCssVars,
  toNativeTheme,
  validatePaletteContrast,
} from './index';

const SEED = '#1ABE91';

describe('OKLCH', () => {
  it('el icono #1ABE91 coincide con la semilla documentada (L 0.714, C 0.141, H 167.6)', () => {
    const c = hexToOklch(SEED);
    expect(c.L).toBeCloseTo(0.714, 2);
    expect(c.C).toBeCloseTo(0.141, 2);
    expect(c.H).toBeCloseTo(167.6, 0);
  });

  it('ida y vuelta conserva el color', () => {
    expect(oklchToHex(hexToOklch(SEED))).toBe(SEED);
  });

  it('fuera de gamut reduce croma sin fallar', () => {
    expect(oklchToHex({ L: 0.7, C: 0.5, H: 167 })).toMatch(/^#[0-9A-F]{6}$/);
  });

  it('ARGB para Flutter y delta de tono', () => {
    expect(hexToArgbInt('#1ABE91')).toBe(0xff1abe91);
    expect(hueDeltaDegrees(10, 350)).toBe(20);
    expect(() => hexToArgbInt('nope')).toThrow();
  });
});

describe('generatePalettes', () => {
  const bundle = generatePalettes(SEED);

  it('genera las 12 recetas', () => {
    expect(bundle.palettes).toHaveLength(DEFAULT_RECIPES.length);
    expect(bundle.seed.hex).toBe(SEED);
  });

  it('ninguna paleta aprobable incumple WCAG AA', () => {
    for (const p of bundle.palettes.filter((x) => x.status !== 'rejected')) {
      expect(validatePaletteContrast(p.light, 'light')).toEqual([]);
      expect(validatePaletteContrast(p.dark, 'dark')).toEqual([]);
      expect(contrastRatio(p.light.onPrimary, p.light.primary)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('el generador nunca marca approved: lo decide el super-admin', () => {
    expect(bundle.palettes.some((p) => p.status === 'approved')).toBe(false);
  });

  it('cupos por plan: Free 1, Starter 3, Pro todas', () => {
    const count = (plans: string[]) => DEFAULT_RECIPES.filter((r) => plans.includes(r.minPlan)).length;
    expect(count(['free'])).toBe(1);
    expect(count(['free', 'starter'])).toBe(3);
    expect(count(['free', 'starter', 'pro'])).toBe(DEFAULT_RECIPES.length);
  });

  it('rechaza recetas fuera de la familia del icono', () => {
    const bad = generatePalettes(SEED, [
      { id: 'x', name: 'X', minPlan: 'pro', hue: 90, chroma: 1, light: 0, secondaryHue: 0, accentHue: 0 },
    ]);
    expect(bad.palettes[0]?.status).toBe('rejected');
  });
});

describe('adaptadores', () => {
  const palette = generatePalettes(SEED).palettes[0]!;

  it('CSS vars con prefijo --maat-', () => {
    const vars = toCssVars(palette.light);
    expect(Object.keys(vars)).toHaveLength(ALL_TOKEN_KEYS.length);
    expect(vars['--maat-primary']).toBe(palette.light.primary);
  });

  it('tema nativo', () => {
    const native = toNativeTheme(palette.dark, 'dark');
    expect(native.isDark).toBe(true);
    expect(native.flutterColorScheme.primary).toBe(hexToArgbInt(palette.dark.primary));
  });

  it('el preview escapa nombres', () => {
    const html = renderPalettesPreviewHtml(
      generatePalettes(SEED, [{ ...DEFAULT_RECIPES[0]!, name: '<script>x</script>' }])
    );
    expect(html).not.toContain('<script>x</script>');
  });
});
