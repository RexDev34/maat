/**
 * Fase 1 clientes-QR: generacion idempotente del QR de cliente y de sucursal.
 *   pnpm --filter functions build && firebase emulators:exec --only firestore --project demo-maat \
 *     "node --test functions/test/clientQr.emulator.test.mjs"
 * Sin FIRESTORE_EMULATOR_HOST las pruebas se omiten.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ON_EMULATOR = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
const skip = ON_EMULATOR ? false : "requiere el emulador de Firestore (firebase emulators:exec)";

let db, store, qr;
if (ON_EMULATOR) {
  process.env.GCLOUD_PROJECT = "demo-maat";
  db = require("../lib/shared/firestore.js").db;
  store = require("../lib/client-qr/store.js");
  qr = require("../lib/shared/client-qr/index.js");
}
let seq = 0;
const id = (p) => `${p}_${Date.now()}_${++seq}`;

test("QR de cliente: se crea una vez y no cambia al repetirse", { skip }, async () => {
  const uid = id("u");
  const a = await store.ensureUserClientQr(uid);
  const b = await store.ensureUserClientQr(uid);
  assert.equal(a.created, true);
  assert.equal(b.created, false);
  assert.equal(a.token, b.token);
  assert.equal(a.shortCode, b.shortCode);
  assert.ok(qr.isValidToken(a.token));
  assert.match(a.shortCode, /^[2-9A-HJKMNP-Z]{8}$/);
});

test("QR de cliente: escribe token, indice por codigo corto y copia en el perfil", { skip }, async () => {
  const uid = id("u");
  const { token, shortCode } = await store.ensureUserClientQr(uid);
  const t = (await db.doc(`clientQrTokens/${token}`).get()).data();
  assert.equal(t.userId, uid);
  assert.equal(t.shortCode, shortCode);
  const s = (await db.doc(`clientQrShortCodes/${shortCode}`).get()).data();
  assert.equal(s.userId, uid);
  assert.equal(s.token, token);
  const p = (await db.doc(`users/${uid}/clientQr/current`).get()).data();
  assert.equal(p.token, token);
  assert.equal(p.shortCode, shortCode);
  // No se toca el documento de usuario.
  assert.equal((await db.doc(`users/${uid}`).get()).exists, false);
});

test("QR de cliente: llamadas simultaneas dejan un solo QR", { skip }, async () => {
  const uid = id("u");
  const results = await Promise.all(Array.from({ length: 6 }, () => store.ensureUserClientQr(uid)));
  assert.equal(new Set(results.map((r) => r.token)).size, 1);
  assert.equal(results.filter((r) => r.created).length, 1);
  const tokens = await db.collection("clientQrTokens").where("userId", "==", uid).get();
  assert.equal(tokens.size, 1);
});

test("QR de cliente: si el codigo corto ya existe reintenta con otro", { skip }, async () => {
  const uid = id("u");
  await db.doc("clientQrShortCodes/22222222").set({ userId: "otro", token: "x" });
  // Cada intento pide primero el token y luego el codigo corto. El 1er codigo (todo ceros) esta ocupado.
  const seqs = [
    Uint8Array.from({ length: 16 }, (_, i) => i + 1),
    new Uint8Array(16),
    Uint8Array.from({ length: 16 }, (_, i) => i + 40),
    Uint8Array.from({ length: 16 }, (_, i) => i + 3),
  ];
  let n = 0;
  const r = await store.ensureUserClientQr(uid, () => seqs[n++]);
  assert.notEqual(r.shortCode, "22222222");
  assert.equal(n, 4);
});

test("QR de sucursal: idempotente, token en indice y en el negocio", { skip }, async () => {
  const bid = id("b");
  await db.doc(`businesses/${bid}`).set({ name: "Sucursal", tenantId: "t1", ownerId: "o1" });
  const a = await store.ensureBusinessQr(bid);
  const b = await store.ensureBusinessQr(bid);
  assert.equal(a.created, true);
  assert.equal(b.created, false);
  assert.equal(a.token, b.token);
  const t = (await db.doc(`branchQrTokens/${a.token}`).get()).data();
  assert.equal(t.businessId, bid);
  assert.equal(t.tenantId, "t1");
  assert.equal((await db.doc(`businesses/${bid}/qr/current`).get()).data().token, a.token);
});

test("QR de sucursal: negocio inexistente no crea nada", { skip }, async () => {
  const bid = id("b");
  const r = await store.ensureBusinessQr(bid);
  assert.equal(r, null);
});
