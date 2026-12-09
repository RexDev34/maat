/**
 * AS-07: commitAIReply cobra una consulta por ventana de 24 h de conversacion y fija el modelo.
 * Correr desde la raiz del repo:
 *   pnpm --filter functions build && firebase emulators:exec --only firestore --project demo-maat \
 *     "node --test functions/test/commitWindow.emulator.test.mjs"
 * Sin FIRESTORE_EMULATOR_HOST las pruebas se omiten. No usa red.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ON_EMULATOR = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
const skip = ON_EMULATOR ? false : "requiere el emulador de Firestore (firebase emulators:exec)";

let db, plans, commitAIReply;
if (ON_EMULATOR) {
  process.env.GCLOUD_PROJECT = "demo-maat";
  db = require("../lib/shared/firestore.js").db;
  plans = require("../lib/shared/plans/index.js");
  commitAIReply = require("../lib/chat/commitAIReply.js").commitAIReply;
}

let seq = 0;
const uid = (p) => `${p}_${Date.now()}_${++seq}`;
const CUSTOMER = "cust_1";

async function seed(bid, convId, conv = {}) {
  await db.doc(`businesses/${bid}`).set({
    name: "Maat Service",
    ownerId: `owner_${bid}`,
    tenantId: bid,
    isMainBranch: true,
    planId: "starter",
    plan: "STARTER",
    subscriptionStatus: "active",
    effectiveLimits: plans.getEffectiveLimits("starter"),
  });
  await db.doc(`businesses/${bid}/conversations/${convId}`).set({
    businessId: bid,
    customerId: CUSTOMER,
    customerName: "Victor",
    status: "open",
    controlMode: "AI_ACTIVE",
    controlVersion: 1,
    lastMessageSenderType: "CUSTOMER",
    unreadByCustomer: 0,
    ...conv,
  });
}

const aiQueriesOf = async (bid) =>
  (await db.doc(`businesses/${bid}/usage/current`).get()).get("aiQueries") ?? 0;

// Por defecto guarda el equipo del negocio (aqui, el dueno).
async function commit(bid, convId, n, extra = {}, actorUid = `owner_${bid}`) {
  const ver = (await db.doc(`businesses/${bid}/conversations/${convId}`).get()).get("controlVersion");
  return commitAIReply.run({
    data: {
      businessId: bid,
      conversationId: convId,
      content: `respuesta ${n}`,
      requestId: `req_${bid}_${n}`,
      expectedControlVersion: ver,
      ...extra,
    },
    auth: { uid: actorUid, token: {} },
    rawRequest: { headers: {} },
  });
}

test("dos commits en la misma conversacion cobran una sola vez y suman replies", { skip }, async () => {
  const bid = uid("biz");
  const convId = uid("conv");
  await seed(bid, convId);

  const a = await commit(bid, convId, 1);
  const b = await commit(bid, convId, 2);

  assert.equal(a.modeResult, "DELIVERED_TO_CUSTOMER");
  assert.equal(b.modeResult, "DELIVERED_TO_CUSTOMER");
  assert.equal(await aiQueriesOf(bid), 1);
  const conv = (await db.doc(`businesses/${bid}/conversations/${convId}`).get()).data();
  assert.equal(conv.aiWindow.replies, 2);
  assert.equal(typeof conv.aiWindow.startedAt, "number");
});

test("gemini-2.5-pro se guarda como flash-lite", { skip }, async () => {
  const bid = uid("biz");
  const convId = uid("conv");
  await seed(bid, convId);

  const pro = await commit(bid, convId, 1, { model: "gemini-2.5-pro" });
  const lite = await commit(bid, convId, 2, { model: "gemini-3.5-flash-lite" });

  assert.equal(pro.message.metadata.model, "gemini-3.5-flash-lite");
  assert.equal(lite.message.metadata.model, "gemini-3.5-flash-lite");
});

test("ventana con 40 respuestas: resource-exhausted y sin cobro", { skip }, async () => {
  const bid = uid("biz");
  const convId = uid("conv");
  await seed(bid, convId, { aiWindow: { startedAt: Date.now() - 1000, replies: 40 } });

  await assert.rejects(
    () => commit(bid, convId, 1),
    (err) => err.code === "resource-exhausted" && err.details?.code === "CONVERSATION_AI_CAP"
  );
  assert.equal(await aiQueriesOf(bid), 0);
});

test("sin cuota mensual: resource-exhausted con PLAN_LIMIT_REACHED", { skip }, async () => {
  const bid = uid("biz");
  const convId = uid("conv");
  await seed(bid, convId);
  await db.doc(`businesses/${bid}`).update({
    effectiveLimits: { ...plans.getEffectiveLimits("starter"), aiQueriesPerMonth: 0 },
  });

  await assert.rejects(
    () => commit(bid, convId, 1),
    (err) => err.code === "resource-exhausted" && err.details?.code === "PLAN_LIMIT_REACHED"
  );
  assert.equal(await aiQueriesOf(bid), 0);
});

test("estado obsoleto (nada nuevo guardado): se libera la ventana abierta y se reembolsa", { skip }, async () => {
  const bid = uid("biz");
  const convId = uid("conv");
  await seed(bid, convId);

  const res = await commit(bid, convId, 1, { expectedControlVersion: 99 });

  assert.equal(res.modeResult, "REJECTED_STALE_VERSION");
  assert.equal(await aiQueriesOf(bid), 0);
  const conv = (await db.doc(`businesses/${bid}/conversations/${convId}`).get()).data();
  assert.equal(conv.aiWindow, undefined);
});

test("sugerencia (AI_ASSISTED) suma aiWindow.replies y su reintento no vuelve a sumar", { skip }, async () => {
  const bid = uid("biz");
  const convId = uid("conv");
  await seed(bid, convId, { controlMode: "AI_ASSISTED" });

  const first = await commit(bid, convId, 1);
  assert.equal(first.modeResult, "SAVED_AS_SUGGESTION");
  let conv = (await db.doc(`businesses/${bid}/conversations/${convId}`).get()).data();
  assert.equal(conv.aiWindow.replies, 1);
  assert.equal(await aiQueriesOf(bid), 1);

  const retry = await commit(bid, convId, 1);
  assert.equal(retry.modeResult, "SAVED_AS_SUGGESTION");
  assert.equal(retry.pendingSuggestion.requestId, first.pendingSuggestion.requestId);
  conv = (await db.doc(`businesses/${bid}/conversations/${convId}`).get()).data();
  assert.equal(conv.aiWindow.replies, 1);
});

test("reintento idempotente de la respuesta 40 devuelve el mensaje guardado, sin resource-exhausted", { skip }, async () => {
  const bid = uid("biz");
  const convId = uid("conv");
  await seed(bid, convId, { aiWindow: { startedAt: Date.now() - 1000, replies: 39 } });

  const fortieth = await commit(bid, convId, 40);
  assert.equal(fortieth.modeResult, "DELIVERED_TO_CUSTOMER");
  assert.equal((await db.doc(`businesses/${bid}/conversations/${convId}`).get()).get("aiWindow.replies"), 40);

  const retry = await commit(bid, convId, 40);
  assert.equal(retry.committed, true);
  assert.equal(retry.modeResult, "DELIVERED_TO_CUSTOMER");
  assert.equal(retry.message.id, fortieth.message.id);
  assert.equal((await db.doc(`businesses/${bid}/conversations/${convId}`).get()).get("aiWindow.replies"), 40);
  assert.equal(await aiQueriesOf(bid), 0);
});

test("el cliente de la conversacion no puede publicar respuestas como el asistente", { skip }, async () => {
  const bid = uid("biz");
  const convId = uid("conv");
  await seed(bid, convId);

  await assert.rejects(() => commit(bid, convId, 1, {}, CUSTOMER), { code: "permission-denied" });

  assert.equal(await aiQueriesOf(bid), 0);
  const msgs = await db.collection(`businesses/${bid}/conversations/${convId}/messages`).get();
  assert.equal(msgs.size, 0);
});
