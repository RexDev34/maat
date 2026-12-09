/**
 * El backfill es idempotente y omite usuarios con negocio.
 *   pnpm --filter functions build && firebase emulators:exec --only firestore --project demo-maat \
 *     "node --test functions/test/backfillClientQr.emulator.test.mjs"
 */
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const ON_EMULATOR = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
const skip = ON_EMULATOR ? false : "requiere el emulador de Firestore (firebase emulators:exec)";
const script = fileURLToPath(new URL("../scripts/backfill-client-qr.mjs", import.meta.url));
const run = (...a) =>
  JSON.parse(execFileSync("node", [script, ...a], { env: { ...process.env, GCLOUD_PROJECT: "demo-maat" } }).toString().split("\n").slice(1).join("\n"));

test("backfill: crea faltantes, omite usuarios con negocio y es idempotente", { skip }, async () => {
  process.env.GCLOUD_PROJECT = "demo-maat";
  const { db } = require("../lib/shared/firestore.js");
  await db.doc("businesses/bf_b1").set({ name: "A", tenantId: "bf_b1" });
  await db.doc("users/bf_cliente").set({ email: "c@x.mx" });
  await db.doc("users/bf_dueno").set({ email: "d@x.mx", memberships: [{ businessId: "bf_b1", role: "OWNER" }] });

  const dry = run("--dry-run");
  assert.equal((await db.doc("users/bf_cliente/clientQr/current").get()).exists, false);
  assert.ok(dry.users.created >= 1 && dry.businesses.created >= 1);

  run();
  const q1 = (await db.doc("users/bf_cliente/clientQr/current").get()).data();
  const b1 = (await db.doc("businesses/bf_b1/qr/current").get()).data();
  assert.ok(q1.token && b1.token);
  assert.equal((await db.doc("users/bf_dueno/clientQr/current").get()).exists, false);

  // Otros archivos de prueba pueden crear documentos en paralelo, asi que solo se verifica lo propio.
  run();
  assert.equal((await db.doc("users/bf_cliente/clientQr/current").get()).data().token, q1.token);
  assert.equal((await db.doc("businesses/bf_b1/qr/current").get()).data().token, b1.token);

  run("--include-business-users");
  assert.equal((await db.doc("users/bf_dueno/clientQr/current").get()).exists, true);
});
