#!/usr/bin/env node
// MAAT - generador de paletas curadas desde el color del icono.
// Sin dependencias. Uso:
//   node generate_palettes.mjs --seed "#RRGGBB" [--out ./out] [--recipes recipes.json]
// Salidas: <out>/palettes.json y <out>/palettes-preview.html
// Referencia para portar a packages/theme (RW-03).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// ---------- color math (sRGB <-> OKLab <-> OKLCH) ----------
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const toLin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toGam = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

export function hexToRgb(hex) {
  const h = hex.replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(h)) throw new Error(`hex invalido: ${hex}`);
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
}
export function rgbToHex([r, g, b]) {
  return '#' + [r, g, b].map((c) => Math.round(clamp01(c) * 255).toString(16).padStart(2, '0')).join('').toUpperCase();
}
function rgbToOklab([r, g, b]) {
  const [R, G, B] = [r, g, b].map(toLin);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}
function oklabToLinRgb([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}
export function hexToOklch(hex) {
  const [L, a, b] = rgbToOklab(hexToRgb(hex));
  const C = Math.hypot(a, b);
  let H = (Math.atan2(b, a) * 180) / Math.PI;
  if (H < 0) H += 360;
  return { L, C, H };
}
const inGamut = (rgb) => rgb.every((c) => c >= -1e-4 && c <= 1 + 1e-4);
// Reduce croma hasta entrar en sRGB (conserva tono y luminosidad).
export function oklchToHex({ L, C, H }) {
  const h = ((H % 360) + 360) % 360;
  let lo = 0, hi = Math.max(0, C), best = 0;
  for (let i = 0; i < 24; i++) {
    const mid = i === 0 ? hi : (lo + hi) / 2;
    const rad = (h * Math.PI) / 180;
    const lin = oklabToLinRgb([L, mid * Math.cos(rad), mid * Math.sin(rad)]);
    if (inGamut(lin)) { best = mid; if (i === 0) break; lo = mid; } else { hi = mid; }
  }
  const rad = (h * Math.PI) / 180;
  const lin = oklabToLinRgb([L, best * Math.cos(rad), best * Math.sin(rad)]);
  return rgbToHex(lin.map((c) => toGam(clamp01(c))));
}

// ---------- WCAG ----------
export function luminance(hex) {
  const [r, g, b] = hexToRgb(hex).map(toLin);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

// ---------- rampas tonales ----------
const STOPS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];
const L_STOPS = [0.975, 0.94, 0.88, 0.8, 0.71, 0.62, 0.54, 0.46, 0.38, 0.3, 0.23];
const C_FACT = [0.18, 0.32, 0.55, 0.78, 0.93, 1, 1, 0.94, 0.82, 0.66, 0.5];

function ramp({ H, C, lightShift = 0 }) {
  const out = {};
  STOPS.forEach((s, i) => {
    out[s] = oklchToHex({ L: Math.min(0.985, Math.max(0.12, L_STOPS[i] + lightShift)), C: C * C_FACT[i], H });
  });
  return out;
}

// ---------- base compartida (identica en todas las paletas) ----------
function sharedBase(seed) {
  const n = (L, C = 0.012) => oklchToHex({ L, C, H: seed.H });
  const state = (H, L, C) => oklchToHex({ L, C, H });
  return {
    light: {
      background: n(0.985, 0.004), surface: n(1, 0), surfaceVariant: n(0.955, 0.008),
      border: n(0.88, 0.012), text: n(0.22, 0.02), textMuted: n(0.45, 0.018),
      success: state(150, 0.52, 0.13), warning: state(70, 0.6, 0.14), danger: state(27, 0.52, 0.19),
    },
    dark: {
      background: n(0.17, 0.012), surface: n(0.21, 0.014), surfaceVariant: n(0.26, 0.016),
      border: n(0.34, 0.016), text: n(0.95, 0.008), textMuted: n(0.74, 0.012),
      success: state(150, 0.74, 0.14), warning: state(75, 0.8, 0.14), danger: state(25, 0.7, 0.16),
    },
  };
}

// ---------- recetas (todas relativas al icono) ----------
export const DEFAULT_RECIPES = [
  { id: 'original', name: 'Original', minPlan: 'free', hue: 0, chroma: 1, light: 0, secondaryHue: 18, accentHue: 36 },
  { id: 'suave', name: 'Suave', minPlan: 'free', hue: 0, chroma: 0.7, light: 0.04, secondaryHue: 18, accentHue: 36 },
  { id: 'profunda', name: 'Profunda', minPlan: 'starter', hue: 0, chroma: 1, light: -0.06, secondaryHue: -18, accentHue: 24 },
  { id: 'analoga-calida', name: 'Analoga calida', minPlan: 'starter', hue: 18, chroma: 1, light: 0, secondaryHue: 36, accentHue: -18 },
  { id: 'analoga-fria', name: 'Analoga fria', minPlan: 'starter', hue: -18, chroma: 1, light: 0, secondaryHue: -36, accentHue: 18 },
  { id: 'niebla', name: 'Niebla', minPlan: 'starter', hue: 0, chroma: 0.6, light: 0.02, secondaryHue: 0, accentHue: 18, secondaryChroma: 0.45 },
  { id: 'contraste', name: 'Contraste', minPlan: 'pro', hue: 0, chroma: 1.1, light: -0.02, secondaryHue: 36, accentHue: -36 },
  { id: 'duotono', name: 'Duotono', minPlan: 'pro', hue: 0, chroma: 1, light: 0, secondaryHue: 36, accentHue: 36, secondaryChroma: 1 },
  { id: 'acento-complementario', name: 'Acento complementario', minPlan: 'pro', hue: 0, chroma: 1, light: 0, secondaryHue: 18, accentHue: 180, accentChroma: 0.55 },
  { id: 'medianoche', name: 'Medianoche', minPlan: 'pro', hue: -8, chroma: 0.9, light: -0.03, secondaryHue: 20, accentHue: 40, defaultMode: 'dark' },
  { id: 'ejecutiva', name: 'Ejecutiva', minPlan: 'enterprise', hue: 0, chroma: 0.45, light: -0.04, secondaryHue: 0, accentHue: 18, secondaryChroma: 0.3 },
  { id: 'temporada', name: 'Temporada', minPlan: 'enterprise', hue: 30, chroma: 1, light: 0, secondaryHue: 54, accentHue: -20, status: 'draft' },
];

const MAX_HUE_SHIFT = 40; // salvo acento complementario

function pickOn(bg) {
  return contrast(bg, '#FFFFFF') >= contrast(bg, '#111111') ? '#FFFFFF' : '#111111';
}

// Pares obligatorios: [token, fondo, minimo]
const PAIRS = [
  ['onPrimary', 'primary', 4.5],
  ['primary', 'background', 3],
  ['primary', 'surface', 3],
  ['onPrimaryContainer', 'primaryContainer', 4.5],
  ['secondary', 'background', 3],
  ['onSecondary', 'secondary', 4.5],
  ['accent', 'background', 3],
  ['text', 'background', 4.5],
  ['text', 'surface', 4.5],
  ['textMuted', 'surface', 4.5],
  ['textMuted', 'background', 4.5],
];

function buildMode(mode, r, base, ramps) {
  const isLight = mode === 'light';
  const t = (rp, lightStop, darkStop) => rp[isLight ? lightStop : darkStop];
  const tokens = {
    ...base[mode],
    primary: t(ramps.primary, 600, 400),
    primaryHover: t(ramps.primary, 700, 300),
    primaryContainer: t(ramps.primary, 100, 900),
    onPrimaryContainer: t(ramps.primary, 900, 100),
    secondary: t(ramps.secondary, 600, 400),
    secondaryHover: t(ramps.secondary, 700, 300),
    accent: t(ramps.accent, 500, 400),
  };
  tokens.onPrimary = pickOn(tokens.primary);
  tokens.onSecondary = pickOn(tokens.secondary);
  tokens.onAccent = pickOn(tokens.accent);
  // ajuste automatico: oscurecer (light) o aclarar (dark) primario/secundario/acento si fallan
  for (const key of ['primary', 'secondary', 'accent']) {
    let guard = 0;
    const onOk = () => contrast(tokens[key], pickOn(tokens[key])) >= 4.5;
    while ((contrast(tokens[key], tokens.background) < 3 || (key !== 'accent' && !onOk())) && guard++ < 14) {
      const c = hexToOklch(tokens[key]);
      tokens[key] = oklchToHex({ ...c, L: c.L + (isLight ? -0.025 : 0.025) });
    }
    const onKey = 'on' + key[0].toUpperCase() + key.slice(1);
    tokens[onKey] = pickOn(tokens[key]);
  }
  const failures = PAIRS.filter(([a, b, min]) => contrast(tokens[a], tokens[b]) < min)
    .map(([a, b, min]) => `${mode}: ${a}/${b} = ${contrast(tokens[a], tokens[b]).toFixed(2)} < ${min}`);
  return { tokens, failures };
}

export function generate(seedHex, recipes = DEFAULT_RECIPES) {
  const seed = hexToOklch(seedHex);
  const base = sharedBase(seed);
  const palettes = recipes.map((r) => {
    const issues = [];
    if (Math.abs(r.hue) > MAX_HUE_SHIFT || Math.abs(r.secondaryHue) > MAX_HUE_SHIFT + 20) issues.push('tono fuera de la familia del icono');
    if (Math.abs(r.accentHue) > MAX_HUE_SHIFT && !(r.accentChroma <= 0.6)) issues.push('acento lejano debe tener croma <= 0.6');
    const pC = seed.C * r.chroma;
    const ramps = {
      primary: ramp({ H: seed.H + r.hue, C: pC, lightShift: r.light }),
      secondary: ramp({ H: seed.H + r.secondaryHue, C: pC * (r.secondaryChroma ?? 0.75), lightShift: r.light }),
      accent: ramp({ H: seed.H + r.accentHue, C: pC * (r.accentChroma ?? 0.9), lightShift: r.light }),
    };
    const light = buildMode('light', r, base, ramps);
    const dark = buildMode('dark', r, base, ramps);
    const failures = [...issues, ...light.failures, ...dark.failures];
    return {
      id: r.id,
      name: r.name,
      minPlan: r.minPlan,
      defaultMode: r.defaultMode ?? 'light',
      status: failures.length ? 'rejected' : r.status ?? 'pending_review',
      rejectReasons: failures,
      recipe: r,
      ramps,
      light: light.tokens,
      dark: dark.tokens,
    };
  });
  return {
    generatedAt: new Date().toISOString(),
    seed: { hex: seedHex.toUpperCase(), oklch: { L: +seed.L.toFixed(4), C: +seed.C.toFixed(4), H: +seed.H.toFixed(2) } },
    palettes,
  };
}

function previewHtml(result) {
  const card = (p, mode) => {
    const t = p[mode];
    return `<div class="card" style="background:${t.background};color:${t.text};border:1px solid ${t.border}">
      <div class="head"><b>${p.name}</b> <small style="color:${t.textMuted}">${mode} - ${p.minPlan} - ${p.status}</small></div>
      <div class="row">${['primary', 'secondary', 'accent', 'primaryContainer', 'surfaceVariant', 'success', 'warning', 'danger']
        .map((k) => `<span class="sw" title="${k} ${t[k]}" style="background:${t[k]}"></span>`).join('')}</div>
      <div class="panel" style="background:${t.surface};border:1px solid ${t.border}">
        <button style="background:${t.primary};color:${t.onPrimary}">Cobrar</button>
        <button style="background:${t.secondary};color:${t.onSecondary}">Nueva orden</button>
        <span class="chip" style="background:${t.primaryContainer};color:${t.onPrimaryContainer}">500 servicios entregados</span>
        <p style="color:${t.textMuted}">Te faltan 8 servicios para Oro</p>
        <div class="bar" style="background:${t.surfaceVariant}"><div style="width:72%;background:${t.accent}"></div></div>
      </div>
      ${p.rejectReasons.length ? `<pre>${p.rejectReasons.join('\n')}</pre>` : ''}
    </div>`;
  };
  return `<!doctype html><html lang="es"><meta charset="utf-8"><title>Paletas MAAT</title>
<style>body{font-family:system-ui;margin:24px;background:#f4f4f5}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(320px,1fr));gap:16px}
.card{border-radius:12px;padding:14px}.head{margin-bottom:8px}.row{display:flex;gap:4px;margin-bottom:10px}.sw{width:28px;height:28px;border-radius:6px;display:inline-block}
.panel{border-radius:10px;padding:12px}button{border:0;border-radius:8px;padding:8px 12px;margin:0 6px 8px 0;font-weight:600}
.chip{display:inline-block;border-radius:999px;padding:4px 10px;font-size:12px}.bar{height:8px;border-radius:99px;overflow:hidden}.bar div{height:100%}
pre{color:#b91c1c;font-size:11px;white-space:pre-wrap}</style>
<h1>Paletas MAAT - semilla ${result.seed.hex}</h1>
<p>Revisa cada paleta en claro y oscuro. Marca <code>status: "approved"</code> en palettes.json solo las que apruebes.</p>
<div class="grid">${result.palettes.map((p) => card(p, 'light') + card(p, 'dark')).join('')}</div></html>`;
}

// ---------- CLI ----------
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, arr) => {
    if (a.startsWith('--')) acc.push([a.slice(2), arr[i + 1] && !arr[i + 1].startsWith('--') ? arr[i + 1] : true]);
    return acc;
  }, []));
  if (!args.seed) { console.error('Falta --seed "#RRGGBB" (hex del icono de MAAT)'); process.exit(1); }
  const recipes = args.recipes ? JSON.parse(fs.readFileSync(args.recipes, 'utf8')) : DEFAULT_RECIPES;
  const out = args.out || '.';
  fs.mkdirSync(out, { recursive: true });
  const result = generate(args.seed, recipes);
  fs.writeFileSync(path.join(out, 'palettes.json'), JSON.stringify(result, null, 2));
  fs.writeFileSync(path.join(out, 'palettes-preview.html'), previewHtml(result));
  const bad = result.palettes.filter((p) => p.status === 'rejected');
  console.log(`Semilla ${result.seed.hex} -> ${result.palettes.length} paletas, ${bad.length} rechazadas`);
  bad.forEach((p) => console.log(` - ${p.id}: ${p.rejectReasons.join('; ')}`));
  process.exit(bad.length ? 2 : 0);
}
