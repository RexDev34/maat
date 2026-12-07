#!/usr/bin/env node
// Copia el codigo fuente de @maat/plans a functions/src/shared/plans/ (Cloud Functions se
// despliega sin workspaces de pnpm). Con --check falla si la copia esta desactualizada (CI).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const srcDir = path.resolve(here, '../src');
const outDir = path.resolve(here, '../../../functions/src/shared/plans');
const HEADER = '// GENERADO desde packages/plans/src por scripts/sync-to-functions.mjs. NO EDITAR A MANO.\n';
const check = process.argv.includes('--check');

const files = fs
  .readdirSync(srcDir)
  .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))
  .sort();

let stale = [];
if (!check) fs.mkdirSync(outDir, { recursive: true });
for (const file of files) {
  const expected = HEADER + fs.readFileSync(path.join(srcDir, file), 'utf8');
  const target = path.join(outDir, file);
  const current = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : null;
  if (current === expected) continue;
  if (check) stale.push(file);
  else fs.writeFileSync(target, expected);
}
if (fs.existsSync(outDir)) {
  for (const extra of fs.readdirSync(outDir)) {
    if (!files.includes(extra)) {
      if (check) stale.push(`${extra} (sobrante)`);
      else fs.rmSync(path.join(outDir, extra));
    }
  }
}
if (check && stale.length) {
  console.error(`functions/src/shared/plans desactualizado: ${stale.join(', ')}. Corre: pnpm --filter @maat/plans sync:functions`);
  process.exit(1);
}
console.log(check ? 'functions/src/shared/plans al dia.' : `Sincronizados ${files.length} archivos en ${outDir}`);
