import type { OklchColor } from './tokens';

export type RgbTuple = [number, number, number];

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
const toLinear = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toGamma = (c: number): number => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

function cleanHex(hex: string): string {
  const cleaned = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    throw new Error(`Hex invalido: ${hex}`);
  }
  return cleaned;
}

export function hexToRgb(hex: string): RgbTuple {
  const cleaned = cleanHex(hex);
  return [
    parseInt(cleaned.slice(0, 2), 16) / 255,
    parseInt(cleaned.slice(2, 4), 16) / 255,
    parseInt(cleaned.slice(4, 6), 16) / 255,
  ];
}

export function rgbToHex([r, g, b]: RgbTuple): string {
  return (
    '#' +
    [r, g, b]
      .map((c) => Math.round(clamp01(c) * 255).toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

export function hexToArgbInt(hex: string): number {
  return (0xff000000 | parseInt(cleanHex(hex), 16)) >>> 0;
}

function rgbToOklab([r, g, b]: RgbTuple): RgbTuple {
  const R = toLinear(r);
  const G = toLinear(g);
  const B = toLinear(b);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function oklabToLinRgb([L, a, b]: RgbTuple): RgbTuple {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

export function hexToOklch(hex: string): OklchColor {
  const [L, a, b] = rgbToOklab(hexToRgb(hex));
  const C = Math.hypot(a, b);
  let H = (Math.atan2(b, a) * 180) / Math.PI;
  if (H < 0) H += 360;
  return { L, C, H };
}

const inGamut = (rgb: RgbTuple): boolean => rgb.every((c) => c >= -1e-4 && c <= 1 + 1e-4);

/**
 * Converts OKLCH to sRGB hex, binary-searching chroma down until inside sRGB gamut
 * while preserving hue (H) and lightness (L).
 */
export function oklchToHex({ L, C, H }: OklchColor): string {
  const clampedL = clamp01(L);
  const h = ((H % 360) + 360) % 360;
  const rad = (h * Math.PI) / 180;
  const cosH = Math.cos(rad);
  const sinH = Math.sin(rad);
  let lo = 0;
  let hi = Math.max(0, C);
  let best = 0;
  for (let i = 0; i < 24; i++) {
    const mid = i === 0 ? hi : (lo + hi) / 2;
    const lin = oklabToLinRgb([clampedL, mid * cosH, mid * sinH]);
    if (inGamut(lin)) {
      best = mid;
      if (i === 0) break;
      lo = mid;
    } else {
      hi = mid;
    }
  }
  const lin = oklabToLinRgb([clampedL, best * cosH, best * sinH]);
  return rgbToHex([toGamma(clamp01(lin[0])), toGamma(clamp01(lin[1])), toGamma(clamp01(lin[2]))]);
}

/** Shortest signed angular difference in degrees in (-180, 180]. */
export function hueDeltaDegrees(a: number, b: number): number {
  const diff = ((((a - b) % 360) + 540) % 360) - 180;
  return diff === -180 ? 180 : diff;
}
