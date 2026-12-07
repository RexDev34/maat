#!/usr/bin/env node
/**
 * Generador CLI de paletas curadas de MAAT (RW-03). Requiere `pnpm --filter @maat/theme build`.
 * Uso:
 *   pnpm --filter @maat/theme generate -- --seed "#1ABE91" --out ./out
 *   pnpm --filter @maat/theme generate -- --seed-file ./seed.json --out ./out [--recipes ./recipes.json]
 * Sale con codigo 2 si alguna paleta no pasa contraste WCAG AA.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { DEFAULT_RECIPES, generatePalettes, renderPalettesPreviewHtml } = require('../dist/index.js');

function parseArgs(argv) {
  const args = {};
  const flags = { '--seed': 'seed', '--seed-file': 'seedFile', '--out': 'out', '--recipes': 'recipes' };
  for (let i = 0; i < argv.length; i++) {
    const key = flags[argv[i]];
    if (key && argv[i + 1]) args[key] = argv[++i];
  }
  return args;
}

const args = parseArgs(process.argv.slice(2));
let seedHex = args.seed;
if (!seedHex) {
  if (!args.seedFile) {
    console.error('Falta --seed "#RRGGBB" o --seed-file con { "iconHex": "#RRGGBB" }.');
    process.exit(1);
  }
  const seedJson = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), args.seedFile), 'utf8'));
  if (typeof seedJson.iconHex !== 'string') {
    console.error(`El archivo ${args.seedFile} debe contener { "iconHex": "#RRGGBB" }.`);
    process.exit(1);
  }
  seedHex = seedJson.iconHex;
}

const recipes = args.recipes
  ? JSON.parse(fs.readFileSync(path.resolve(process.cwd(), args.recipes), 'utf8'))
  : DEFAULT_RECIPES;
const outDir = path.resolve(process.cwd(), args.out ?? '.');
fs.mkdirSync(outDir, { recursive: true });

const result = generatePalettes(seedHex, recipes);
fs.writeFileSync(path.join(outDir, 'palettes.json'), JSON.stringify(result, null, 2));
fs.writeFileSync(path.join(outDir, 'palettes-preview.html'), renderPalettesPreviewHtml(result));

const rejected = result.palettes.filter((p) => p.status === 'rejected');
console.log(`Semilla ${result.seed.hex} -> ${result.palettes.length} paletas, ${rejected.length} rechazadas`);
for (const bad of rejected) console.log(` - ${bad.id}: ${bad.rejectReasons.join('; ')}`);
process.exit(rejected.length > 0 ? 2 : 0);
