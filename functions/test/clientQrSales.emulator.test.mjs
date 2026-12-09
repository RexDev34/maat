/**
 * Fase 3 clientes-QR: trigger de ventas, compras del cliente, consulta de ticket y retencion de 30 dias.
 *   pnpm --filter functions build && firebase emulators:exec --only firestore --project demo-maat \
 *     "node --test functions/test/clientQrSales.emulator.test.mjs"
 */
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ON_EMULATOR = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
const skip = ON_EMULATOR ? false : "requiere el emulador de Firestore (firebase emulators:exec)";

let db, Timestamp, plans, qrStore, sales, tickets, retention, qr;
if (ON_EMULATOR) {
  process.env.GCLOUD_PROJECT = "demo-maat";
  ({ db, Timestamp } = require("../lib/shared/firestore.js"));
  plans = require("../lib/shared/plans/index.js");
  qrStore = require("../lib/client-qr/store.js");
  sales = require("../lib/client-qr/sales.js");
  tickets = require("../lib/client-qr/tickets.js");
  retention = require("../lib/client-qr/retention.js");
  qr = require("../lib/shared/client-qr/index.js");
}

const DAY = 86_400_000;
let seq = 0;
const id = (p) => `${p}_${Date.now()}_${++seq}`;
const ticketToken = () => qr.generateToken((n) => crypto.getRandomValues(new Uint8Array(n)));

async function business({ crmLimit, used = 0, name = "Refaccionaria Sol", branchName } = {}) {
  const bid = id("biz");
  const limits = { ...plans.getEffectiveLimits("starter") };
  if (crmLimit !== undefined) limits.crmContacts = crmLimit;
  await db.doc(`businesses/${bid}`).set({
    name: branchName || name, ownerId: `owner_${bid}`, tenantId: bid, isMainBranch: true,
    planId: "starter", plan: "STARTER", subscriptionStatus: "active", effectiveLimits: limits,
  });
  await db.doc(`businesses/${bid}/usage/current`).set({ crmContacts: used });
  return bid;
}

async function user({ name = "Ana Perez", phone = "5512345678" } = {}) {
  const uid = id("u");
  await db.doc(`users/${uid}`).set({ displayName: name, phone, email: "ana@mail.com" });
  return { uid, ...(await qrStore.ensureUserClientQr(uid)) };
}

function saleData(over = {}) {
  return {
    folio: 7,
    items: [{ productId: "p1", name: "Pantalla", price: 100, cost: 60, quantity: 2, total: 200 }],
    subtotal: 200, tax: 32, discount: 10, total: 222, paymentMethod: "CASH", amountPaid: 250, change: 28,
    cashierId: "cajero1", createdAt: Timestamp.fromMillis(Date.now()), ...over,
  };
}

async function newSale(bid, over, saleId = id("sale")) {
  const data = saleData(over);
  await db.doc(`businesses/${bid}/sales/${saleId}`).set(data);
  await sales.processSaleWritten({ businessId: bid, saleId, before: undefined, after: data });
  return { saleId, data };
}

const purchaseOf = async (uid, bid, saleId) => (await db.doc(`users/${uid}/purchases/${bid}_${saleId}`).get());
async function code(promise) { try { await promise; } catch (e) { return e; } assert.fail("se esperaba un error"); }

test("venta con ticketToken: indexa el token y no crea compras sin cliente vinculado", { skip }, async () => {
  const bid = await business();
  const t = ticketToken();
  const { saleId } = await newSale(bid, { ticketToken: t });
  const idx = (await db.doc(`ticketQrTokens/${t}`).get()).data();
  assert.equal(idx.businessId, bid);
  assert.equal(idx.saleId, saleId);
  assert.equal((await db.collectionGroup("purchases").where("tenantId", "==", bid).get()).size, 0);
});

test("venta de un cliente vinculado: crea la entrada de Mis compras con la nota, sin costos", { skip }, async () => {
  const bid = await business({ name: "Cadena Sol" });
  const u = await user();
  await db.doc(`businesses/${bid}/customers/c1`).set({ name: "Ana", linkedUserId: u.uid });
  const t = ticketToken();
  const { saleId, data } = await newSale(bid, { ticketToken: t, customerId: "c1", customerName: "Ana" });
  const p = (await purchaseOf(u.uid, bid, saleId)).data();
  assert.equal(p.tenantId, bid);
  assert.equal(p.businessName, "Cadena Sol");
  assert.equal(p.branchName, "Cadena Sol");
  assert.equal(p.folio, 7);
  assert.equal(p.total, 222);
  assert.equal(p.ticketToken, t);
  assert.equal(p.status, "COMPLETED");
  assert.equal(p.noteExpiresAt.toMillis(), data.createdAt.toMillis() + 30 * DAY);
  assert.equal(p.note.items[0].name, "Pantalla");
  assert.equal(p.note.items[0].cost, undefined);
  assert.equal(p.note.paymentMethod, "CASH");
  assert.equal(p.note.discount, 10);
});

test("venta de un cliente sin cuenta no genera compras", { skip }, async () => {
  const bid = await business();
  await db.doc(`businesses/${bid}/customers/manual`).set({ name: "Mostrador" });
  await newSale(bid, { customerId: "manual" });
  assert.equal((await db.collectionGroup("purchases").where("tenantId", "==", bid).get()).size, 0);
});

test("reprocesar la venta no duplica ni restaura una nota ya retirada", { skip }, async () => {
  const bid = await business();
  const u = await user();
  await db.doc(`businesses/${bid}/customers/c1`).set({ name: "Ana", linkedUserId: u.uid });
  const { saleId, data } = await newSale(bid, { ticketToken: ticketToken(), customerId: "c1" });
  await db.doc(`users/${u.uid}/purchases/${bid}_${saleId}`).update({ note: null, noteExpiresAt: null, noteRetiredAt: new Date() });
  await sales.processSaleWritten({ businessId: bid, saleId, before: undefined, after: data });
  const p = (await purchaseOf(u.uid, bid, saleId)).data();
  assert.equal(p.note, null);
  assert.equal((await db.collection(`users/${u.uid}/purchases`).get()).size, 1);
});

test("pendingClientQrToken valido: vincula al cliente, completa la venta y no toca importes", { skip }, async () => {
  const bid = await business();
  const u = await user();
  const { saleId, data } = await newSale(bid, { pendingClientQrToken: u.token, ticketToken: ticketToken() });
  const s = (await db.doc(`businesses/${bid}/sales/${saleId}`).get()).data();
  assert.ok(s.customerId);
  assert.equal(s.customerName, "Ana Perez");
  assert.equal(s.clientQrStatus, "linked");
  assert.equal(s.pendingClientQrToken, undefined);
  for (const k of ["total", "subtotal", "tax", "discount", "paymentMethod", "folio", "amountPaid", "change"]) assert.equal(s[k], data[k]);
  const c = (await db.doc(`businesses/${bid}/customers/${s.customerId}`).get()).data();
  assert.equal(c.linkedUserId, u.uid);
  assert.equal((await purchaseOf(u.uid, bid, saleId)).exists, true);
});

test("pendingClientQrToken invalido: la venta queda igual y se limpia el token", { skip }, async () => {
  const bid = await business();
  const { saleId } = await newSale(bid, { pendingClientQrToken: "abcdefghijklmnopqrstuv" });
  const s = (await db.doc(`businesses/${bid}/sales/${saleId}`).get()).data();
  assert.equal(s.customerId, undefined);
  assert.equal(s.clientQrStatus, "invalid");
  assert.equal(s.pendingClientQrToken, undefined);
  assert.equal(s.total, 222);
});

test("pendingClientQrToken con el limite de clientes lleno: la venta sigue sin cliente", { skip }, async () => {
  const bid = await business({ crmLimit: 1, used: 1 });
  const u = await user();
  const { saleId } = await newSale(bid, { pendingClientQrToken: u.token });
  const s = (await db.doc(`businesses/${bid}/sales/${saleId}`).get()).data();
  assert.equal(s.customerId, undefined);
  assert.equal(s.clientQrStatus, "limit");
  assert.equal((await db.collection(`businesses/${bid}/customers`).get()).size, 0);
});

test("pendingClientQrToken en una venta que ya tiene cliente: se ignora y se limpia", { skip }, async () => {
  const bid = await business();
  const u = await user();
  await db.doc(`businesses/${bid}/customers/elegido`).set({ name: "Elegido" });
  const { saleId } = await newSale(bid, { customerId: "elegido", pendingClientQrToken: u.token });
  const s = (await db.doc(`businesses/${bid}/sales/${saleId}`).get()).data();
  assert.equal(s.customerId, "elegido");
  assert.equal(s.pendingClientQrToken, undefined);
  assert.equal((await db.collection(`businesses/${bid}/customers`).get()).size, 1);
});

test("cancelar o devolver la venta actualiza el estado de la compra", { skip }, async () => {
  const bid = await business();
  const u = await user();
  await db.doc(`businesses/${bid}/customers/c1`).set({ name: "Ana", linkedUserId: u.uid });
  const { saleId, data } = await newSale(bid, { customerId: "c1" });
  const after = { ...data, status: "CANCELLED" };
  await db.doc(`businesses/${bid}/sales/${saleId}`).set(after);
  await sales.processSaleWritten({ businessId: bid, saleId, before: data, after });
  assert.equal((await purchaseOf(u.uid, bid, saleId)).data().status, "CANCELLED");
  await sales.processSaleWritten({ businessId: bid, saleId, before: data, after }); // reproceso
  assert.equal((await purchaseOf(u.uid, bid, saleId)).data().status, "CANCELLED");
});

// ------------------------------------------------------------------ consulta del ticket

async function ticketScenario() {
  const bid = await business({ name: "Cadena Sol" });
  const u = await user();
  await db.doc(`businesses/${bid}/customers/c1`).set({ name: "Ana", linkedUserId: u.uid });
  const t = ticketToken();
  const { saleId } = await newSale(bid, { ticketToken: t, customerId: "c1" });
  return { bid, u, t, saleId };
}
const asStaff = (bid) => async (b) => b === bid;
const noStaff = async () => false;

test("ticket: el cliente vinculado ve la nota completa", { skip }, async () => {
  const { u, t } = await ticketScenario();
  const r = await tickets.getTicket({ uid: u.uid, token: t, isMember: noStaff });
  assert.equal(r.available, true);
  assert.equal(r.kind, "customer");
  assert.equal(r.ticket.businessName, "Cadena Sol");
  assert.equal(r.ticket.folio, 7);
  assert.equal(r.ticket.total, 222);
  assert.equal(r.ticket.status, "COMPLETED");
  assert.equal(r.ticket.items[0].name, "Pantalla");
  assert.equal(typeof r.ticket.date, "string");
  assert.equal(JSON.stringify(r).includes("cajero1"), false);
});

test("ticket: otro usuario o ticket inexistente -> no disponible, sin detalles", { skip }, async () => {
  const { t } = await ticketScenario();
  const stranger = await user({ name: "Otro" });
  assert.deepEqual(await tickets.getTicket({ uid: stranger.uid, token: t, isMember: noStaff }), { available: false });
  assert.deepEqual(await tickets.getTicket({ uid: stranger.uid, token: ticketToken(), isMember: noStaff }), { available: false });
  assert.deepEqual(await tickets.getTicket({ uid: stranger.uid, token: "x", isMember: noStaff }), { available: false });
});

test("ticket: personal del negocio abre la venta; de otro negocio, no", { skip }, async () => {
  const { bid, t, saleId } = await ticketScenario();
  const r = await tickets.getTicket({ uid: "staff1", token: t, isMember: asStaff(bid) });
  assert.deepEqual({ kind: r.kind, businessId: r.businessId, saleId: r.saleId, available: r.available }, {
    kind: "staff", businessId: bid, saleId, available: true,
  });
  assert.deepEqual(await tickets.getTicket({ uid: "staff2", token: t, isMember: asStaff("otro") }), { available: false });
});

test("ticket: a los 30 dias o con la nota retirada ya no esta disponible; cancelado se indica", { skip }, async () => {
  const { bid, u, t, saleId } = await ticketScenario();
  const ref = db.doc(`users/${u.uid}/purchases/${bid}_${saleId}`);
  await ref.update({ status: "CANCELLED" });
  assert.equal((await tickets.getTicket({ uid: u.uid, token: t, isMember: noStaff })).ticket.status, "CANCELLED");
  const future = Date.now() + 31 * DAY;
  assert.deepEqual(await tickets.getTicket({ uid: u.uid, token: t, isMember: noStaff, now: future }), { available: false });
  await ref.update({ note: null, noteExpiresAt: null });
  assert.deepEqual(await tickets.getTicket({ uid: u.uid, token: t, isMember: noStaff }), { available: false });
});

test("QR de sucursal: devuelve los datos publicos del perfil", { skip }, async () => {
  const bid = await business({ name: "Sol Norte" });
  await db.doc(`publicProfiles/sol-norte`).set({ businessId: bid, name: "Sol Norte", slug: "sol-norte" });
  const { token } = await qrStore.ensureBusinessQr(bid);
  const r = await tickets.resolveBranch({ token });
  assert.deepEqual(r, { businessId: bid, name: "Sol Norte", slug: "sol-norte" });
  const e = await code(tickets.resolveBranch({ token: ticketToken() }));
  assert.equal(e.code, "not-found");
});

// ------------------------------------------------------------------ retencion

async function purchase(uid, k, expiresMs) {
  await db.doc(`users/${uid}/purchases/${k}`).set({
    tenantId: "t", folio: 1, total: 5, status: "COMPLETED",
    note: { items: [{ name: "x" }] }, noteExpiresAt: Timestamp.fromMillis(expiresMs),
  });
}

test("retencion: retira notas vencidas por lotes, conserva el resumen y no toca ventas", { skip }, async () => {
  const bid = await business();
  const uid = id("u");
  const now = Date.now();
  await db.doc(`businesses/${bid}/sales/sx`).set(saleData());
  for (let i = 0; i < 5; i++) await purchase(uid, `old${i}`, now - DAY * (i + 1));
  await purchase(uid, "fresh", now + 5 * DAY);

  const r = await retention.runRetention({ now, batchSize: 2 });
  assert.ok(r.notesRetired >= 5);
  for (let i = 0; i < 5; i++) {
    const d = (await db.doc(`users/${uid}/purchases/old${i}`).get()).data();
    assert.equal(d.note, undefined);
    assert.equal(d.noteExpiresAt, null);
    assert.ok(d.noteRetiredAt);
    assert.equal(d.total, 5);
    assert.equal(d.folio, 1);
  }
  assert.ok((await db.doc(`users/${uid}/purchases/fresh`).get()).data().note);
  assert.deepEqual((await db.doc(`businesses/${bid}/sales/sx`).get()).data().total, 222);

  const again = await retention.runRetention({ now, batchSize: 2 });
  assert.equal(again.notesRetired, 0);
});
