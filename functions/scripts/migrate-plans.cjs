#!/usr/bin/env node
/**
 * Migracion idempotente al modelo de planes (docs/planes/especificacion-planes.md).
 *
 *   pnpm --filter functions build
 *   # 1) Emulador (obligatorio antes de cualquier otro entorno):
 *   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 GCLOUD_PROJECT=demo-maat node scripts/migrate-plans.cjs --dry-run
 *   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 GCLOUD_PROJECT=demo-maat node scripts/migrate-plans.cjs
 *   # 2) Proyecto real (con credenciales de administrador y --project explicito):
 *   GOOGLE_APPLICATION_CREDENTIALS=... node scripts/migrate-plans.cjs --project maat-business-platform --dry-run
 *
 * Nunca borra datos. Repetirla no cambia el resultado.
 */
const { initializeApp } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const pIdx = args.indexOf("--project");
const projectId = pIdx >= 0 ? args[pIdx + 1] : process.env.GCLOUD_PROJECT;

if (!process.env.FIRESTORE_EMULATOR_HOST && pIdx < 0) {
  console.error("Sin FIRESTORE_EMULATOR_HOST: para correr contra un proyecto real pasa --project <id> de forma explicita.");
  process.exit(1);
}

initializeApp({ projectId });
const db = getFirestore();
db.settings({ ignoreUndefinedProperties: true });
const { migratePlans } = require("../lib/plans/migration.js");

migratePlans(db, { dryRun })
  .then((report) => {
    console.log(JSON.stringify({ dryRun, projectId, ...report }, null, 2));
    console.log(`\n${report.actions.length} acciones, ${report.reviews.length} para revision, ${report.skipped.length} omitidos.`);
    process.exit(0);
  })
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
