#!/usr/bin/env node
/**
 * Relleno idempotente de QR (cliente y sucursal). No borra ni modifica datos del negocio.
 *
 *   pnpm --filter functions build
 *   node functions/scripts/backfill-client-qr.mjs --dry-run                  # solo cuenta
 *   node functions/scripts/backfill-client-qr.mjs                            # sucursales + usuarios sin negocio
 *   node functions/scripts/backfill-client-qr.mjs --only businesses|users
 *   node functions/scripts/backfill-client-qr.mjs --include-business-users   # tambien duenos/equipo de negocios
 *
 * Por defecto los usuarios con negocio (memberships/currentBusinessId) se omiten: el QR de cliente
 * nace en Maat-Mobile. Credenciales: ADC o GOOGLE_APPLICATION_CREDENTIALS; con
 * FIRESTORE_EMULATOR_HOST apunta al emulador. Correrlo varias veces no cambia ningun QR existente.
 */
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const includeBusinessUsers = args.includes("--include-business-users");
const oi = args.indexOf("--only");
const only = oi >= 0 ? args[oi + 1] : null;
if (oi >= 0 && !["businesses", "users"].includes(only)) {
  console.error("--only acepta businesses | users");
  process.exit(1);
}

const { db } = require("../lib/shared/firestore.js");
const { ensureBusinessQr, ensureUserClientQr } = require("../lib/client-qr/store.js");

const PAGE = 300;
const stats = { businesses: { seen: 0, created: 0, skipped: 0 }, users: { seen: 0, created: 0, skipped: 0 } };

async function eachPage(collection, fn) {
  let last = null;
  for (;;) {
    let q = db.collection(collection).orderBy("__name__").limit(PAGE);
    if (last) q = q.startAfter(last);
    const snap = await q.get();
    if (snap.empty) break;
    for (const doc of snap.docs) await fn(doc);
    last = snap.docs[snap.docs.length - 1];
    if (snap.size < PAGE) break;
  }
}

console.log(
  `${dryRun ? "[dry-run] " : ""}Destino: ${process.env.FIRESTORE_EMULATOR_HOST ? `emulador ${process.env.FIRESTORE_EMULATOR_HOST}` : "PRODUCCION"}`
);

if (only !== "users") {
  await eachPage("businesses", async (doc) => {
    stats.businesses.seen++;
    const has = (await db.doc(`businesses/${doc.id}/qr/current`).get()).exists;
    if (has) return void stats.businesses.skipped++;
    if (!dryRun) await ensureBusinessQr(doc.id);
    stats.businesses.created++;
  });
}

if (only !== "businesses") {
  await eachPage("users", async (doc) => {
    stats.users.seen++;
    const d = doc.data() || {};
    const hasBusiness = (Array.isArray(d.memberships) && d.memberships.length > 0) || d.currentBusinessId || d.businessId;
    if (hasBusiness && !includeBusinessUsers) return void stats.users.skipped++;
    const has = (await db.doc(`users/${doc.id}/clientQr/current`).get()).exists;
    if (has) return void stats.users.skipped++;
    if (!dryRun) await ensureUserClientQr(doc.id);
    stats.users.created++;
  });
}

console.log(JSON.stringify(stats, null, 2));
