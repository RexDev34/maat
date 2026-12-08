/**
 * claimAIWindow contra el emulador de Firestore (Review Focus 1: un solo cobro por ventana).
 * Correr desde la raiz del repo:
 *   pnpm --filter functions build && firebase emulators:exec --only firestore --project demo-maat \
 *     "node --test functions/test/aiWindow.emulator.test.mjs"
 * Sin FIRESTORE_EMULATOR_HOST las pruebas se omiten (nunca toca un proyecto real).
 */
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ON_EMULATOR = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
const skip = ON_EMULATOR ? false : "requiere el emulador de Firestore (firebase emulators:exec)";

let db, FieldValue, aiWindow, plans;
if (ON_EMULATOR) {
  process.env.GCLOUD_PROJECT = "demo-maat";
  ({ db, FieldValue } = require("../lib/shared/firestore.js"));
  aiWindow = require("../lib/chat/aiWindow.js");
  plans = require("../lib/shared/plans/index.js");
}

let seq = 0;
const uid = (p) => `${p}_${Date.now()}_${++seq}`;

async function seedTenant(id, planId, limitPatch = {}) {
  await db.doc(`businesses/${id}`).set({
    name: id,
    ownerId: `owner_${id}`,
    tenantId: id,
    isMainBranch: true,
    planId,
    plan: planId.toUpperCase(),
    subscriptionStatus: planId === "free" ? "free" : "active",
    effectiveLimits: { ...plans.getEffectiveLimits(planId), ...limitPatch },
  });
}

async function aiQueriesOf(id) {
  const snap = await db.doc(`businesses/${id}/usage/current`).get();
  return snap.exists ? snap.get("aiQueries") ?? 0 : 0;
}

const convRefOf = (bid, cid) => db.doc(`businesses/${bid}/conversations/${cid}`);

test("dos claims en paralelo sobre una conversacion sin ventana cobran exactamente 1", { skip }, async () => {
  const bid = uid("biz");
  await seedTenant(bid, "starter");
  const convRef = convRefOf(bid, uid("conv"));
  await convRef.set({ status: "open", controlMode: "AI_ACTIVE" });
  const convSnap = await convRef.get();
  const nowMs = Date.now();

  const results = await Promise.all([
    aiWindow.claimAIWindow({ businessId: bid, convRef, convSnap, nowMs }),
    aiWindow.claimAIWindow({ businessId: bid, convRef, convSnap, nowMs }),
  ]);

  assert.equal(await aiQueriesOf(bid), 1);
  assert.deepEqual(results.map((r) => r.granted), [true, true]);
  assert.equal(results.filter((r) => r.opened).length, 1);
  assert.deepEqual((await convRef.get()).get("aiWindow"), { startedAt: nowMs, replies: 0 });
});

test("cinco claims en paralelo, cada uno con su propia lectura, cobran exactamente 1", { skip }, async () => {
  const bid = uid("biz");
  await seedTenant(bid, "starter");
  const convRef = convRefOf(bid, uid("conv"));
  await convRef.set({ status: "open" });
  const nowMs = Date.now();

  const results = await Promise.all(
    Array.from({ length: 5 }, async () => {
      const convSnap = await convRef.get();
      return aiWindow.claimAIWindow({ businessId: bid, convRef, convSnap, nowMs });
    })
  );

  assert.equal(await aiQueriesOf(bid), 1);
  assert.equal(results.filter((r) => r.opened).length, 1);
  assert.ok(results.every((r) => r.granted));
});

test("conversacion sin doc todavia: dos claims en paralelo cobran exactamente 1", { skip }, async () => {
  const bid = uid("biz");
  await seedTenant(bid, "starter");
  const convRef = convRefOf(bid, uid("conv"));
  const convSnap = await convRef.get();
  assert.equal(convSnap.exists, false);
  const nowMs = Date.now();

  const results = await Promise.all([
    aiWindow.claimAIWindow({ businessId: bid, convRef, convSnap, nowMs }),
    aiWindow.claimAIWindow({ businessId: bid, convRef, convSnap, nowMs }),
  ]);

  assert.equal(await aiQueriesOf(bid), 1);
  assert.equal(results.filter((r) => r.opened).length, 1);
  assert.ok(results.every((r) => r.granted));
  assert.deepEqual((await convRef.get()).get("aiWindow"), { startedAt: nowMs, replies: 0 });
});

test("sin cuota: granted false y sin aiWindow despues", { skip }, async () => {
  const bid = uid("biz");
  await seedTenant(bid, "free", { aiQueriesPerMonth: 0 });
  const convRef = convRefOf(bid, uid("conv"));
  await convRef.set({ status: "open" });
  const convSnap = await convRef.get();

  const result = await aiWindow.claimAIWindow({ businessId: bid, convRef, convSnap, nowMs: Date.now() });

  assert.deepEqual(result, { granted: false, opened: false, reason: "no_quota" });
  const after = await convRef.get();
  assert.equal(after.get("aiWindow"), undefined);
  assert.equal(after.get("status"), "open");
  assert.equal(await aiQueriesOf(bid), 0);
});

test("ventana vigente: se usa sin cobrar; topada: se niega sin cobrar", { skip }, async () => {
  const bid = uid("biz");
  await seedTenant(bid, "starter");
  const nowMs = Date.now();
  const convRef = convRefOf(bid, uid("conv"));
  await convRef.set({ aiWindow: { startedAt: nowMs - 60_000, replies: 3 } });
  const used = await aiWindow.claimAIWindow({ businessId: bid, convRef, convSnap: await convRef.get(), nowMs });
  assert.deepEqual(used, { granted: true, opened: false });

  await convRef.set({ aiWindow: { startedAt: nowMs - 60_000, replies: 40 } });
  const capped = await aiWindow.claimAIWindow({ businessId: bid, convRef, convSnap: await convRef.get(), nowMs });
  assert.deepEqual(capped, { granted: false, opened: false, reason: "capped" });
  assert.equal(await aiQueriesOf(bid), 0);
});

test("snapshot viejo por un cambio ajeno: relee, abre y cobra 1", { skip }, async () => {
  const bid = uid("biz");
  await seedTenant(bid, "starter");
  const convRef = convRefOf(bid, uid("conv"));
  await convRef.set({ status: "open" });
  const stale = await convRef.get();
  await convRef.update({ lastMessageText: "hola" });
  const nowMs = Date.now();

  const result = await aiWindow.claimAIWindow({ businessId: bid, convRef, convSnap: stale, nowMs });

  assert.deepEqual(result, { granted: true, opened: true });
  assert.equal(await aiQueriesOf(bid), 1);
  const after = await convRef.get();
  assert.equal(after.get("lastMessageText"), "hola");
  assert.deepEqual(after.get("aiWindow"), { startedAt: nowMs, replies: 0 });
});

test("releaseOpenedWindow reembolsa la consulta y borra la ventana", { skip }, async () => {
  const bid = uid("biz");
  await seedTenant(bid, "starter");
  const convRef = convRefOf(bid, uid("conv"));
  await convRef.set({ status: "open" });
  const nowMs = Date.now();
  const opened = await aiWindow.claimAIWindow({ businessId: bid, convRef, convSnap: await convRef.get(), nowMs });
  assert.equal(opened.opened, true);
  assert.equal(await aiQueriesOf(bid), 1);

  const released = await aiWindow.releaseOpenedWindow(bid, convRef, nowMs);

  assert.equal(released, true);
  assert.equal(await aiQueriesOf(bid), 0);
  const after = await convRef.get();
  assert.equal(after.get("aiWindow"), undefined);
  assert.equal(after.get("status"), "open");
});

test("releaseOpenedWindow no reembolsa si otra solicitud ya uso la ventana (replies > 0)", { skip }, async () => {
  const bid = uid("biz");
  await seedTenant(bid, "starter");
  const convRef = convRefOf(bid, uid("conv"));
  await convRef.set({ status: "open" });
  const nowMs = Date.now();
  await aiWindow.claimAIWindow({ businessId: bid, convRef, convSnap: await convRef.get(), nowMs });
  await convRef.update({ "aiWindow.replies": FieldValue.increment(1) });

  const released = await aiWindow.releaseOpenedWindow(bid, convRef, nowMs);

  assert.equal(released, false);
  assert.equal(await aiQueriesOf(bid), 1);
  assert.deepEqual((await convRef.get()).get("aiWindow"), { startedAt: nowMs, replies: 1 });
});

test("releaseOpenedWindow no toca una ventana distinta (startedAt no coincide) ni una ausente", { skip }, async () => {
  const bid = uid("biz");
  await seedTenant(bid, "starter");
  const nowMs = Date.now();
  const convRef = convRefOf(bid, uid("conv"));
  await convRef.set({ aiWindow: { startedAt: nowMs - 5_000, replies: 0 } });

  assert.equal(await aiWindow.releaseOpenedWindow(bid, convRef, nowMs), false);
  assert.deepEqual((await convRef.get()).get("aiWindow"), { startedAt: nowMs - 5_000, replies: 0 });

  const empty = convRefOf(bid, uid("conv"));
  await empty.set({ status: "open" });
  assert.equal(await aiWindow.releaseOpenedWindow(bid, empty, nowMs), false);
  assert.equal((await empty.get()).exists, true);
  assert.equal(await aiQueriesOf(bid), 0);
});
