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

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const pIdx = args.indexOf("--project");
const bIdx = args.indexOf("--bucket");
const projectId = pIdx >= 0 ? args[pIdx + 1] : process.env.GCLOUD_PROJECT;

if (!process.env.FIRESTORE_EMULATOR_HOST && pIdx < 0) {
  console.error("Sin FIRESTORE_EMULATOR_HOST: para correr contra un proyecto real pasa --project <id> de forma explicita.");
  process.exit(1);
}

initializeApp({ projectId });
// shared/firestore configura la instancia (settings() solo puede llamarse una vez).
const { db } = require("../lib/shared/firestore.js");
const { migratePlans } = require("../lib/plans/migration.js");

// --bucket <nombre> mide el almacenamiento que cada negocio ya usa.
let measureStorage;
if (bIdx >= 0) {
  const bucket = require("firebase-admin/storage").getStorage().bucket(args[bIdx + 1]);
  measureStorage = async (bid) => {
    const [files] = await bucket.getFiles({ prefix: `businesses/${bid}/` });
    return files.reduce((n, f) => n + Number(f.metadata.size || 0), 0);
  };
}

migratePlans(db, { dryRun, measureStorage })
  .then((report) => {
    console.log(JSON.stringify({ dryRun, projectId, ...report }, null, 2));
    console.log(`\n${report.actions.length} acciones, ${report.reviews.length} para revision, ${report.skipped.length} omitidos.`);
    if (dryRun) {
      const sum = (key) => report.actions.reduce((n, a) => n + (a.readOnly?.[key] ?? 0), 0);
      const byPlan = {};
      for (const a of report.actions) if (a.role === "tenant") byPlan[a.planId] = (byPlan[a.planId] ?? 0) + 1;
      console.log("Negocios por plan:", byPlan, "| pruebas de Pro:", report.actions.filter((a) => a.startTrial).length);
      console.log(
        `Quedarian en solo lectura: ${sum("catalogItems")} productos/servicios, ${sum("crmContacts")} clientes, ` +
          `${sum("users")} usuarios, ${sum("branches")} establecimientos. Nada se borra.`
      );
    }
    process.exit(0);
  })
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
