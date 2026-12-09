/**
 * Fase 2 clientes-QR: preview / alta / desvinculacion, antiduplicados, limite crmContacts y limites de frecuencia.
 *   pnpm --filter functions build && firebase emulators:exec --only firestore --project demo-maat \
 *     "node --test functions/test/clientQrClients.emulator.test.mjs"
 */
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ON_EMULATOR = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
const skip = ON_EMULATOR ? false : "requiere el emulador de Firestore (firebase emulators:exec)";

let db, plans, qrStore, clients;
if (ON_EMULATOR) {
  process.env.GCLOUD_PROJECT = "demo-maat";
  db = require("../lib/shared/firestore.js").db;
  plans = require("../lib/shared/plans/index.js");
  qrStore = require("../lib/client-qr/store.js");
  clients = require("../lib/client-qr/clients.js");
}

let seq = 0;
const id = (p) => `${p}_${Date.now()}_${++seq}`;

async function business({ crmLimit, used = 0, overLimit = false, name = "Taller Uno", tenantId } = {}) {
  const bid = id("biz");
  const limits = { ...plans.getEffectiveLimits("starter") };
  if (crmLimit !== undefined) limits.crmContacts = crmLimit;
  await db.doc(`businesses/${bid}`).set({
    name, ownerId: `owner_${bid}`, tenantId: tenantId || bid, isMainBranch: !tenantId,
    planId: "starter", plan: "STARTER", subscriptionStatus: "active", effectiveLimits: limits, overLimit,
  });
  await db.doc(`businesses/${tenantId || bid}/usage/current`).set({ crmContacts: used }, { merge: true });
  return bid;
}

async function user({ name = "Ana Perez", phone = "+52 55 1234 5678", email = "ana@mail.com", sharing } = {}) {
  const uid = id("u");
  await db.doc(`users/${uid}`).set({ displayName: name, phone, email, photoURL: "https://img/x.png", secret: "no-compartir" });
  if (sharing) await db.doc(`users/${uid}/clientSettings/sharing`).set(sharing);
  const qr = await qrStore.ensureUserClientQr(uid);
  return { uid, ...qr };
}

const actor = () => id("staff");
const customersOf = async (bid) => (await db.collection(`businesses/${bid}/customers`).get()).docs.map((d) => ({ id: d.id, ...d.data() }));

async function code(promise) {
  try { await promise; } catch (e) { return e; }
  assert.fail("se esperaba un error");
}

test("codigo invalido o inexistente: error generico 'Código no válido'", { skip }, async () => {
  const bid = await business();
  const e = await code(clients.previewClient({ businessId: bid, actorUid: actor(), token: "abcdefghijklmnopqrstuv" }));
  assert.equal(e.code, "not-found");
  assert.equal(e.message, "Código no válido");
  const e2 = await code(clients.previewClient({ businessId: bid, actorUid: actor(), shortCode: "ZZZZZZZZ" }));
  assert.equal(e2.message, "Código no válido");
  const e3 = await code(clients.previewClient({ businessId: bid, actorUid: actor(), token: "corto" }));
  assert.equal(e3.message, "Código no válido");
  const e4 = await code(clients.previewClient({ businessId: bid, actorUid: actor() }));
  assert.equal(e4.message, "Código no válido");
});

test("preview: solo nombre, foto y telefono enmascarado; acepta codigo corto escrito a mano", { skip }, async () => {
  const bid = await business();
  const u = await user();
  const manual = `${u.shortCode.slice(0, 4).toLowerCase()}-${u.shortCode.slice(4)}`;
  const p = await clients.previewClient({ businessId: bid, actorUid: actor(), shortCode: manual });
  assert.deepEqual(p, {
    displayName: "Ana Perez", photoURL: "https://img/x.png", phoneMasked: "*** *** 5678",
    alreadyClient: false, customerId: null,
  });
});

test("preview: respeta sharePhone=false y marca si ya es cliente", { skip }, async () => {
  const bid = await business();
  const u = await user({ sharing: { sharePhone: false, shareEmail: false } });
  const a = await clients.addClient({ businessId: bid, actorUid: actor(), token: u.token });
  const p = await clients.previewClient({ businessId: bid, actorUid: actor(), token: u.token });
  assert.equal(p.phoneMasked, "");
  assert.equal(p.alreadyClient, true);
  assert.equal(p.customerId, a.customerId);
});

test("alta: crea cliente vinculado con solo los datos compartidos", { skip }, async () => {
  const bid = await business();
  const u = await user();
  const r = await clients.addClient({ businessId: bid, actorUid: actor(), token: u.token });
  assert.equal(r.status, "created");
  assert.equal(r.customerName, "Ana Perez");
  const [c] = await customersOf(bid);
  assert.equal(c.id, r.customerId);
  assert.equal(c.name, "Ana Perez");
  assert.equal(c.phone, "+52 55 1234 5678");
  assert.equal(c.email, undefined); // correo apagado por defecto
  assert.equal(c.linkedUserId, u.uid);
  assert.equal(c.source, "qr");
  assert.ok(c.linkedAt && c.createdAt && c.updatedAt);
  assert.equal(JSON.stringify(c).includes("no-compartir"), false);
});

test("alta: con shareEmail=true incluye el correo", { skip }, async () => {
  const bid = await business();
  const u = await user({ sharing: { sharePhone: false, shareEmail: true } });
  await clients.addClient({ businessId: bid, actorUid: actor(), token: u.token });
  const [c] = await customersOf(bid);
  assert.equal(c.email, "ana@mail.com");
  assert.equal(c.phone, undefined);
});

test("alta: escanear dos veces o en paralelo no duplica", { skip }, async () => {
  const bid = await business();
  const u = await user();
  const first = await clients.addClient({ businessId: bid, actorUid: actor(), token: u.token });
  const again = await clients.addClient({ businessId: bid, actorUid: actor(), token: u.token });
  assert.equal(again.status, "existing");
  assert.equal(again.customerId, first.customerId);

  const u2 = await user({ phone: "5598765432", email: "b@mail.com" });
  const results = await Promise.all(
    Array.from({ length: 4 }, () => clients.addClient({ businessId: bid, actorUid: actor(), token: u2.token }))
  );
  assert.equal(new Set(results.map((r) => r.customerId)).size, 1);
  assert.equal((await customersOf(bid)).length, 2);
});

test("alta: vincula al cliente manual con el mismo telefono y solo completa campos vacios", { skip }, async () => {
  const bid = await business();
  const u = await user({ sharing: { sharePhone: true, shareEmail: true } });
  await db.doc(`businesses/${bid}/customers/manual1`).set({
    name: "Ana (mostrador)", phone: "5512345678", notes: "paga en efectivo", balance: 120,
  });
  const r = await clients.addClient({ businessId: bid, actorUid: actor(), token: u.token });
  assert.equal(r.status, "linked");
  assert.equal(r.customerId, "manual1");
  const all = await customersOf(bid);
  assert.equal(all.length, 1);
  const c = all[0];
  assert.equal(c.linkedUserId, u.uid);
  assert.equal(c.name, "Ana (mostrador)");   // no se pisa
  assert.equal(c.phone, "5512345678");       // no se pisa
  assert.equal(c.email, "ana@mail.com");     // vacio -> se completa
  assert.equal(c.notes, "paga en efectivo");
  assert.equal(c.balance, 120);
  assert.equal(c.source, undefined);
});

test("alta: vincula por correo cuando el telefono no coincide", { skip }, async () => {
  const bid = await business();
  const u = await user({ sharing: { shareEmail: true } });
  await db.doc(`businesses/${bid}/customers/m2`).set({ name: "Ana", email: "Ana@mail.com" });
  const r = await clients.addClient({ businessId: bid, actorUid: actor(), token: u.token });
  assert.equal(r.status, "linked");
  assert.equal(r.customerId, "m2");
});

test("alta: no secuestra un cliente ya vinculado a otra cuenta", { skip }, async () => {
  const bid = await business();
  const u = await user();
  await db.doc(`businesses/${bid}/customers/ajeno`).set({ name: "Otro", phone: "5512345678", linkedUserId: "otra_cuenta" });
  const r = await clients.addClient({ businessId: bid, actorUid: actor(), token: u.token });
  assert.equal(r.status, "created");
  assert.notEqual(r.customerId, "ajeno");
  assert.equal((await db.doc(`businesses/${bid}/customers/ajeno`).get()).data().linkedUserId, "otra_cuenta");
});

test("limite crmContacts: bloquea el alta nueva pero no la vinculacion de un cliente existente", { skip }, async () => {
  const bid = await business({ crmLimit: 2, used: 2 });
  const nuevo = await user();
  const e = await code(clients.addClient({ businessId: bid, actorUid: actor(), token: nuevo.token }));
  assert.equal(e.code, "resource-exhausted");
  assert.equal(e.details.code, "PLAN_LIMIT_REACHED");
  assert.equal(e.details.limitKey, "crmContacts");
  assert.equal((await customersOf(bid)).length, 0);

  const conocido = await user({ phone: "5500000001", email: "c@mail.com" });
  await db.doc(`businesses/${bid}/customers/m3`).set({ name: "Cliente", phone: "5500000001" });
  const r = await clients.addClient({ businessId: bid, actorUid: actor(), token: conocido.token });
  assert.equal(r.status, "linked");
});

test("limite crmContacts: -1 es ilimitado y hay cupo cuando used < limit", { skip }, async () => {
  const a = await business({ crmLimit: -1, used: 9999 });
  const b = await business({ crmLimit: 3, used: 2 });
  const u1 = await user({ phone: "5511111111", email: "1@m.com" });
  const u2 = await user({ phone: "5522222222", email: "2@m.com" });
  assert.equal((await clients.addClient({ businessId: a, actorUid: actor(), token: u1.token })).status, "created");
  assert.equal((await clients.addClient({ businessId: b, actorUid: actor(), token: u2.token })).status, "created");
});

test("sucursal en exceso (overLimit): no se agregan clientes", { skip }, async () => {
  const bid = await business({ overLimit: true });
  const u = await user();
  const e = await code(clients.addClient({ businessId: bid, actorUid: actor(), token: u.token }));
  assert.equal(e.code, "failed-precondition");
});

test("el limite se cuenta en el tenant, no en la sucursal", { skip }, async () => {
  const root = await business({ crmLimit: 1, used: 1 });
  const branch = await business({ crmLimit: 1, used: 1, tenantId: root });
  const u = await user();
  const e = await code(clients.addClient({ businessId: branch, actorUid: actor(), token: u.token }));
  assert.equal(e.details.code, "PLAN_LIMIT_REACHED");
});

test("alta: avisa al cliente con una notificacion en su cuenta", { skip }, async () => {
  const bid = await business({ name: "Refaccionaria Sol" });
  const u = await user();
  await clients.addClient({ businessId: bid, actorUid: actor(), token: u.token });
  await clients.addClient({ businessId: bid, actorUid: actor(), token: u.token }); // repetido: no avisa otra vez
  const n = await db.collection(`users/${u.uid}/notifications`).get();
  assert.equal(n.size, 1);
  assert.equal(n.docs[0].data().title, "Refaccionaria Sol te agregó como cliente");
  assert.equal(n.docs[0].data().isRead, false);
});

test("limite de frecuencia: 30 consultas por minuto por usuario del negocio", { skip }, async () => {
  const bid = await business();
  const u = await user();
  const who = actor();
  for (let i = 0; i < 30; i++) await clients.previewClient({ businessId: bid, actorUid: who, token: u.token });
  const e = await code(clients.previewClient({ businessId: bid, actorUid: who, token: u.token }));
  assert.equal(e.code, "resource-exhausted");
  // otro usuario del mismo negocio no se afecta
  await clients.previewClient({ businessId: bid, actorUid: actor(), token: u.token });
});

test("bloqueo temporal tras 5 codigos cortos invalidos seguidos; un acierto reinicia la cuenta", { skip }, async () => {
  const bid = await business();
  const u = await user();
  const who = actor();
  const t0 = Date.now();
  for (let i = 0; i < 4; i++) await code(clients.previewClient({ businessId: bid, actorUid: who, shortCode: "ZZZZZZZZ", now: t0 }));
  await clients.previewClient({ businessId: bid, actorUid: who, shortCode: u.shortCode, now: t0 }); // reinicia
  for (let i = 0; i < 4; i++) await code(clients.previewClient({ businessId: bid, actorUid: who, shortCode: "ZZZZZZZZ", now: t0 }));
  await clients.previewClient({ businessId: bid, actorUid: who, shortCode: u.shortCode, now: t0 }); // sigue sin bloqueo

  for (let i = 0; i < 5; i++) await code(clients.previewClient({ businessId: bid, actorUid: who, shortCode: "ZZZZZZZZ", now: t0 }));
  const locked = await code(clients.previewClient({ businessId: bid, actorUid: who, shortCode: u.shortCode, now: t0 + 60_000 }));
  assert.equal(locked.code, "resource-exhausted");
  // el token (no adivinable) no se bloquea y pasado el castigo vuelve a funcionar
  await clients.previewClient({ businessId: bid, actorUid: who, token: u.token, now: t0 + 60_000 });
  await clients.previewClient({ businessId: bid, actorUid: who, shortCode: u.shortCode, now: t0 + 16 * 60_000 });
});

test("businessLinks: se crea al vincular y se limpia al desvincular la ultima sucursal", { skip }, async () => {
  const root = await business({ name: "Cadena Sol" });
  const branch = await business({ tenantId: root, name: "Sol Norte" });
  const uid = id("u");
  await db.doc(`businesses/${root}/customers/c1`).set({ name: "A", linkedUserId: uid });
  await db.doc(`businesses/${branch}/customers/c2`).set({ name: "A", linkedUserId: uid });
  await clients.syncBusinessLink({ businessId: root, customerId: "c1", before: undefined, after: { linkedUserId: uid } });
  await clients.syncBusinessLink({ businessId: branch, customerId: "c2", before: undefined, after: { linkedUserId: uid } });
  const link = (await db.doc(`users/${uid}/businessLinks/${root}`).get()).data();
  assert.equal(link.tenantId, root);
  assert.equal(link.businessName, "Cadena Sol");
  assert.deepEqual(link.branches, { [root]: "c1", [branch]: "c2" });

  await clients.syncBusinessLink({ businessId: root, customerId: "c1", before: { linkedUserId: uid }, after: { linkedUserId: null } });
  assert.deepEqual((await db.doc(`users/${uid}/businessLinks/${root}`).get()).data().branches, { [branch]: "c2" });
  await clients.syncBusinessLink({ businessId: branch, customerId: "c2", before: { linkedUserId: uid }, after: { linkedUserId: null } });
  assert.equal((await db.doc(`users/${uid}/businessLinks/${root}`).get()).exists, false);
  // reproceso idempotente
  await clients.syncBusinessLink({ businessId: branch, customerId: "c2", before: { linkedUserId: uid }, after: { linkedUserId: null } });
});

test("desvincular: suelta al cliente en todas las sucursales y borra solo sus compras de ese negocio", { skip }, async () => {
  const root = await business({ name: "Cadena Sol" });
  const branch = await business({ tenantId: root });
  const other = await business({ name: "Otro negocio" });
  const uid = id("u");
  await db.doc(`businesses/${root}/customers/c1`).set({ name: "A", linkedUserId: uid, source: "qr", balance: 50, purchaseCount: 3 });
  await db.doc(`businesses/${branch}/customers/c2`).set({ name: "A", linkedUserId: uid });
  await db.doc(`businesses/${root}/sales/s1`).set({ total: 10, customerId: "c1" });
  await db.doc(`users/${uid}/businessLinks/${root}`).set({ tenantId: root, branches: { [root]: "c1", [branch]: "c2" } });
  await db.doc(`users/${uid}/purchases/${root}_s1`).set({ tenantId: root, total: 10 });
  await db.doc(`users/${uid}/purchases/${other}_s9`).set({ tenantId: other, total: 5 });

  const r = await clients.unlinkBusiness({ uid, tenantId: root });
  assert.equal(r.unlinkedCustomers, 2);
  for (const [b, c] of [[root, "c1"], [branch, "c2"]]) {
    const d = (await db.doc(`businesses/${b}/customers/${c}`).get()).data();
    assert.equal(d.linkedUserId, null);
    assert.equal(d.name, "A");
  }
  const c1 = (await db.doc(`businesses/${root}/customers/c1`).get()).data();
  assert.equal(c1.balance, 50);
  assert.equal(c1.purchaseCount, 3);
  assert.equal((await db.doc(`businesses/${root}/sales/s1`).get()).exists, true);
  assert.equal((await db.doc(`users/${uid}/businessLinks/${root}`).get()).exists, false);
  assert.equal((await db.doc(`users/${uid}/purchases/${root}_s1`).get()).exists, false);
  assert.equal((await db.doc(`users/${uid}/purchases/${other}_s9`).get()).exists, true);

  const again = await clients.unlinkBusiness({ uid, tenantId: root }); // idempotente
  assert.equal(again.unlinkedCustomers, 0);
});

test("desvincular: no toca clientes vinculados a otra cuenta", { skip }, async () => {
  const root = await business();
  const uid = id("u");
  await db.doc(`businesses/${root}/customers/c1`).set({ name: "A", linkedUserId: "otra" });
  await db.doc(`users/${uid}/businessLinks/${root}`).set({ tenantId: root, branches: { [root]: "c1" } });
  const r = await clients.unlinkBusiness({ uid, tenantId: root });
  assert.equal(r.unlinkedCustomers, 0);
  assert.equal((await db.doc(`businesses/${root}/customers/c1`).get()).data().linkedUserId, "otra");
});
