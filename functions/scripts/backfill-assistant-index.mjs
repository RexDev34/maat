#!/usr/bin/env node
/**
 * Relleno del indice del asistente (AS-08).
 *
 *   pnpm --filter functions build
 *   node functions/scripts/backfill-assistant-index.mjs --dry-run            # solo cuenta
 *   node functions/scripts/backfill-assistant-index.mjs --business <id>      # un negocio
 *   node functions/scripts/backfill-assistant-index.mjs                      # todos
 *
 * Credenciales: ADC (gcloud auth application-default login) o GOOGLE_APPLICATION_CREDENTIALS;
 * con FIRESTORE_EMULATOR_HOST apunta al emulador. Lee productos y servicios en paginas de 500.
 * Es idempotente: reescribe los chunks completos y recalcula chunkCount.
 */
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const bi = args.indexOf("--business");
const only = bi >= 0 ? args[bi + 1] : null;
if (bi >= 0 && (!only || only.startsWith("--"))) {
  console.error("--business requiere un id");
  process.exit(1);
}

const { db } = require("../lib/shared/firestore.js");
const { seedBusinessIndex } = require("../lib/business-tools/assistantIndex.js");

const target = process.env.FIRESTORE_EMULATOR_HOST
  ? `emulador ${process.env.FIRESTORE_EMULATOR_HOST}`
  : `proyecto ${process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT || "(ADC)"}`;
console.log(`${dryRun ? "[dry-run] " : ""}Destino: ${target}`);

const ids = [];
if (only) {
  ids.push(only);
} else {
  let last;
  for (;;) {
    let q = db.collection("businesses").select().orderBy("__name__").limit(500);
    if (last) q = q.startAfter(last);
    const snap = await q.get();
    ids.push(...snap.docs.map((d) => d.id));
    if (snap.size < 500) break;
    last = snap.docs[snap.docs.length - 1];
  }
}

let products = 0;
let services = 0;
let failed = 0;
for (const id of ids) {
  try {
    const r = await seedBusinessIndex(id, { dryRun, pageSize: 500 });
    products += r.products;
    services += r.services;
    console.log(`${id}: ${r.products} productos, ${r.services} servicios, chunks=${r.chunkCount}`);
  } catch (err) {
    failed++;
    console.error(`${id}: ERROR ${err?.message || err}`);
  }
}
console.log(`Negocios: ${ids.length}, productos: ${products}, servicios: ${services}, errores: ${failed}${dryRun ? " (dry-run, sin escrituras)" : ""}`);
process.exit(failed ? 1 : 0);
