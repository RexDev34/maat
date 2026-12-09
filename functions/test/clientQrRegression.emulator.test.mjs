/**
 * Fase 5 clientes-QR: regresion de extremo a extremo de la capa de funciones (flag, no romper lo existente).
 *   pnpm --filter functions build && firebase emulators:exec --only firestore --project demo-maat \
 *     "node --test functions/test/clientQrRegression.emulator.test.mjs"
 */
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ON_EMULATOR = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
const skip = ON_EMULATOR ? false : "requiere el emulador de Firestore (firebase emulators:exec)";

let db, Timestamp, plans, qrStore, callables, ensureQr, flag, qr, retention;
if (ON_EMULATOR) {
  process.env.GCLOUD_PROJECT = "demo-maat";
  ({ db, Timestamp } = require("../lib/shared/firestore.js"));
  plans = require("../lib/shared/plans/index.js");
  qrStore = require("../lib/client-qr/store.js");
  callables = require("../lib/client-qr/callables.js");
  ensureQr = require("../lib/client-qr/ensureQr.js");
  flag = require("../lib/client-qr/flag.js");
  qr = require("../lib/shared/client-qr/index.js");
  retention = require("../lib/client-qr/retention.js");
}

let seq = 0;
const id = (p) => `${p}_${Date.now()}_${++seq}`;
const ticketToken = () => qr.generateToken((n) => crypto.getRandomValues(new Uint8Array(n)));

async function setup() {
  const bid = id("biz");
  const owner = id("owner");
  const uid = id("cli");
  await db.doc(`businesses/${bid}`).set({
    name: "Taller", ownerId: owner, tenantId: bid, isMainBranch: true, planId: "starter", plan: "STARTER",
    subscriptionStatus: "active", effectiveLimits: plans.getEffectiveLimits("starter"),
  });
  await db.doc(`businesses/${bid}/usage/current`).set({ crmContacts: 0 });
  await db.doc(`users/${owner}`).set({ memberships: [{ businessId: bid, role: "OWNER" }], currentBusinessId: bid });
  await db.doc(`businessMembers/${bid}_${owner}`).set({ businessId: bid, userId: owner, role: "OWNER", status: "active" });
  await db.doc(`users/${uid}`).set({ displayName: "Ana Perez", phone: "5511112222" });
  const code = await qrStore.ensureUserClientQr(uid);
  return { bid, owner, uid, code };
}

const withFlag = async (value, fn) => {
  const prev = process.env.CLIENT_QR_ENABLED;
  process.env.CLIENT_QR_ENABLED = value;
  try { return await fn(); } finally { if (prev === undefined) delete process.env.CLIENT_QR_ENABLED; else process.env.CLIENT_QR_ENABLED = prev; }
};
const saleEvent = (bid, saleId, after) => ({ params: { bid, saleId }, data: { before: { data: () => undefined }, after: { data: () => after } } });

test("flag: variable de entorno manda; sin ella y sin Remote Config queda apagado", { skip }, async () => {
  await withFlag("true", async () => assert.equal(await flag.isClientQrEnabled(), true));
  await withFlag("false", async () => assert.equal(await flag.isClientQrEnabled(), false));
  const prev = process.env.CLIENT_QR_ENABLED;
  delete process.env.CLIENT_QR_ENABLED;
  flag.resetClientQrFlagCache();
  assert.equal(await flag.isClientQrEnabled(), false);
  flag.resetClientQrFlagCache();
  if (prev !== undefined) process.env.CLIENT_QR_ENABLED = prev;
});

test("flag apagado: preview, alta, ticket y sucursal responden FEATURE_DISABLED", { skip }, async () => {
  const { bid, owner, uid, code } = await setup();
  await withFlag("false", async () => {
    for (const [fn, data] of [
      [callables.clientQrPreviewClientByQr, { businessId: bid, token: code.token }],
      [callables.clientQrAddClientByQr, { businessId: bid, token: code.token }],
      [callables.clientQrGetTicket, { token: ticketToken() }],
      [callables.clientQrResolveBranchQr, { token: ticketToken() }],
    ]) {
      await assert.rejects(
        () => fn.run({ auth: { uid: fn === callables.clientQrGetTicket || fn === callables.clientQrResolveBranchQr ? uid : owner }, data }),
        (e) => e.details?.code === "FEATURE_DISABLED",
      );
    }
  });
  const customers = await db.collection(`businesses/${bid}/customers`).get();
  assert.equal(customers.size, 0, "con el flag apagado no se crea ningun cliente");
});

test("flag apagado: la venta se guarda y el trigger no indexa ticket ni crea compras", { skip }, async () => {
  const { bid, uid } = await setup();
  const customerId = id("cust");
  await db.doc(`businesses/${bid}/customers/${customerId}`).set({ name: "Ana", linkedUserId: uid, source: "qr" });
  const token = ticketToken();
  const saleId = id("sale");
  const sale = { total: 50, customerId, ticketToken: token, items: [], createdAt: Timestamp.now() };
  await db.doc(`businesses/${bid}/sales/${saleId}`).set(sale);
  await withFlag("false", () => callables.clientQrOnSaleWritten.run(saleEvent(bid, saleId, sale)));
  assert.equal((await db.doc(`ticketQrTokens/${token}`).get()).exists, false);
  assert.equal((await db.collection(`users/${uid}/purchases`).get()).size, 0);
  assert.equal((await db.doc(`businesses/${bid}/sales/${saleId}`).get()).data().total, 50);
});

test("flag encendido: el mismo trigger si indexa y crea la compra (control del caso anterior)", { skip }, async () => {
  const { bid, uid } = await setup();
  const customerId = id("cust");
  await db.doc(`businesses/${bid}/customers/${customerId}`).set({ name: "Ana", linkedUserId: uid, source: "qr" });
  const token = ticketToken();
  const saleId = id("sale");
  const sale = { total: 50, customerId, ticketToken: token, items: [], createdAt: Timestamp.now() };
  await db.doc(`businesses/${bid}/sales/${saleId}`).set(sale);
  await withFlag("true", () => callables.clientQrOnSaleWritten.run(saleEvent(bid, saleId, sale)));
  assert.equal((await db.doc(`ticketQrTokens/${token}`).get()).exists, true);
  assert.equal((await db.collection(`users/${uid}/purchases`).get()).size, 1);
});

test("desvincular funciona aunque el flag este apagado", { skip }, async () => {
  const { bid, owner, uid, code } = await setup();
  const added = await withFlag("true", () => callables.clientQrAddClientByQr.run({ auth: { uid: owner }, data: { businessId: bid, token: code.token } }));
  const after = (await db.doc(`businesses/${bid}/customers/${added.customerId}`).get()).data();
  await callables.clientQrOnCustomerWritten.run({
    params: { bid, customerId: added.customerId },
    data: { before: { data: () => undefined }, after: { data: () => after } },
  });
  await withFlag("false", () => callables.clientQrUnlinkBusiness.run({ auth: { uid }, data: { tenantId: bid } }));
  const customers = await db.collection(`businesses/${bid}/customers`).get();
  assert.equal(customers.docs[0].data().linkedUserId ?? null, null);
});

test("registro: crear el negocio nunca falla y deja su QR; un negocio inexistente no rompe el trigger", { skip }, async () => {
  const bid = id("biz");
  await db.doc(`businesses/${bid}`).set({ name: "Nuevo", ownerId: "o", tenantId: bid });
  await ensureQr.clientQrOnBusinessCreated.run({ params: { bid } });
  assert.ok((await db.doc(`businesses/${bid}/qr/current`).get()).data().token);
  await assert.doesNotReject(() => ensureQr.clientQrOnBusinessCreated.run({ params: { bid: id("ghost") } }));
});

test("QR del cliente: el mismo usuario recibe siempre el mismo QR al volver a entrar", { skip }, async () => {
  const uid = id("cli");
  await db.doc(`users/${uid}`).set({ displayName: "Luis" });
  const a = await ensureQr.clientQrEnsureMyClientQr.run({ auth: { uid }, data: {} });
  const b = await ensureQr.clientQrEnsureMyClientQr.run({ auth: { uid }, data: {} });
  assert.deepEqual(a, b);
  await assert.rejects(() => ensureQr.clientQrEnsureMyClientQr.run({ data: {} }), "sin sesion no hay QR");
});

test("datos antiguos: ventas y clientes sin ningun campo de QR se procesan sin error ni efectos", { skip }, async () => {
  const { bid } = await setup();
  const customerId = id("cust");
  await db.doc(`businesses/${bid}/customers/${customerId}`).set({ name: "Cliente viejo", phone: "5599998888" });
  const saleId = id("sale");
  const old = { total: 10, customerId, items: [{ name: "x", quantity: 1, price: 10 }] };
  await db.doc(`businesses/${bid}/sales/${saleId}`).set(old);
  await withFlag("true", () => callables.clientQrOnSaleWritten.run(saleEvent(bid, saleId, old)));
  assert.equal((await db.collectionGroup("purchases").where("saleId", "==", saleId).get()).size, 0);
  assert.deepEqual((await db.doc(`businesses/${bid}/sales/${saleId}`).get()).data(), old);
});

test("retencion: nunca toca ventas, clientes ni el indice del ticket, y repetirla no cambia nada", { skip }, async () => {
  const { bid, uid } = await setup();
  const customerId = id("cust");
  await db.doc(`businesses/${bid}/customers/${customerId}`).set({ name: "Ana", linkedUserId: uid, source: "qr" });
  const token = ticketToken();
  const saleId = id("sale");
  const sale = { total: 70, customerId, ticketToken: token, items: [{ name: "x", quantity: 1, price: 70 }], createdAt: Timestamp.now() };
  await db.doc(`businesses/${bid}/sales/${saleId}`).set(sale);
  await withFlag("true", () => callables.clientQrOnSaleWritten.run(saleEvent(bid, saleId, sale)));
  const later = Date.now() + 31 * 86_400_000;
  const first = await retention.runRetention({ now: later });
  const snap1 = (await db.doc(`users/${uid}/purchases/${bid}_${saleId}`).get()).data();
  const second = await retention.runRetention({ now: later });
  const snap2 = (await db.doc(`users/${uid}/purchases/${bid}_${saleId}`).get()).data();
  assert.ok(first.notesRetired >= 1);
  assert.equal(second.notesRetired, 0);
  assert.equal(snap1.note ?? null, null);
  assert.deepEqual(snap1.noteRetiredAt, snap2.noteRetiredAt);
  assert.equal((await db.doc(`businesses/${bid}/sales/${saleId}`).get()).data().total, 70);
  assert.equal((await db.doc(`ticketQrTokens/${token}`).get()).exists, true);
  assert.ok((await db.doc(`businesses/${bid}/customers/${customerId}`).get()).exists);
});
