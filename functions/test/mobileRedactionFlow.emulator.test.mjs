/**
 * AS-06: chatSendCustomerMessage completo contra el emulador de Firestore, con Gemini simulado.
 * Correr desde la raiz del repo:
 *   pnpm --filter functions build && firebase emulators:exec --only firestore --project demo-maat \
 *     "node --test functions/test/mobileRedactionFlow.emulator.test.mjs"
 * Sin FIRESTORE_EMULATOR_HOST las pruebas se omiten. `fetch` se reemplaza: solo responde a
 * generativelanguage.googleapis.com con datos fijos y bloquea cualquier otra red externa, asi que
 * nunca se llama a Gemini real ni a un proyecto real.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ON_EMULATOR = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
const skip = ON_EMULATOR ? false : "requiere el emulador de Firestore (firebase emulators:exec)";

// ------------------------------------------------------------------ Gemini simulado
const geminiCalls = [];
const geminiReplies = {
  // modelo -> () => { status, body }
};
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  const u = String(url);
  if (/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])/.test(u)) return realFetch(url, init);
  if (!u.startsWith("https://generativelanguage.googleapis.com/")) {
    throw new Error(`red externa bloqueada en pruebas: ${u}`);
  }
  const model = (u.match(/models\/([^:]+):/) || [])[1];
  geminiCalls.push(model);
  const handler = geminiReplies[model];
  const { status, body } = handler ? handler() : { status: 500, body: { error: "sin respuesta simulada" } };
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
};
const geminiText = (text, extra = {}) => ({
  status: 200,
  body: {
    candidates: [{ content: { parts: [{ text }] }, finishReason: "STOP" }],
    usageMetadata: { promptTokenCount: 111, candidatesTokenCount: 22 },
    ...extra,
  },
});

let db, plans, chatSendCustomerMessage, chatStartConversation, engine;
if (ON_EMULATOR) {
  process.env.GCLOUD_PROJECT = "demo-maat";
  process.env.GEMINI_API_KEY = "clave-de-prueba-sin-red";
  db = require("../lib/shared/firestore.js").db;
  plans = require("../lib/shared/plans/index.js");
  ({ chatSendCustomerMessage, chatStartConversation } = require("../lib/chat/mobileAliases.js"));
  engine = require("../lib/chat/mobileReplyEngine.js");
}

let seq = 0;
const uid = (p) => `${p}_${Date.now()}_${++seq}`;
const token = () => `tok_${uid("visitor")}_abcdefghijklmnop`;

const BIZ = {
  name: "Maat Service",
  city: "Tijuana",
  businessHours: "Lunes a viernes de 10 a 7",
  currency: "MXN",
};
const HOURS_QUERY = "¿a qué hora abren?";
const REDACTED = "¡Claro! Abrimos de lunes a viernes, aquí te esperamos.";
const IMAGE = { base64: "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHR", mimeType: "image/jpeg" };

async function seedBusiness(bid, { planId = "starter", limitPatch = {}, aiConfig } = {}) {
  await db.doc(`businesses/${bid}`).set({
    ...BIZ,
    ownerId: `owner_${bid}`,
    tenantId: bid,
    isMainBranch: true,
    planId,
    plan: planId.toUpperCase(),
    subscriptionStatus: planId === "free" ? "free" : "active",
    effectiveLimits: { ...plans.getEffectiveLimits(planId), ...limitPatch },
  });
  if (aiConfig) await db.doc(`businesses/${bid}/aiConfig/assistant`).set(aiConfig);
}

async function aiQueriesOf(bid) {
  const snap = await db.doc(`businesses/${bid}/usage/current`).get();
  return snap.exists ? snap.get("aiQueries") ?? 0 : 0;
}

async function send(bid, convId, tok, extra = {}) {
  return chatSendCustomerMessage.run({
    data: { businessId: bid, conversationId: convId, token: tok, text: HOURS_QUERY, name: "Victor", ...extra },
    auth: undefined,
    rawRequest: { headers: {} },
  });
}

async function aiMessages(bid, convId) {
  const snap = await db.collection(`businesses/${bid}/conversations/${convId}/messages`).where("senderType", "==", "AI").get();
  return snap.docs.map((d) => d.data()).sort((a, b) => a.at - b.at);
}

function templateFor(query) {
  return engine.generateStructuredReply({
    business: BIZ,
    userQuery: query,
    customerName: "Victor",
    priorMessages: [],
    products: [],
    services: [],
  }).replyText;
}

const LEGACY_AI_MESSAGE_KEYS = [
  "at", "authorName", "businessId", "content", "conversationId", "createdAt", "from", "id",
  "senderId", "senderName", "senderType", "text",
].sort();

test("interruptor apagado: respuesta = plantilla, sin replySource, sin aiWindow, sin cobro ni Gemini", { skip }, async () => {
  const bid = uid("biz");
  await seedBusiness(bid, { aiConfig: { businessId: bid, enabled: true, language: "es" } });
  const convId = uid("conv");
  geminiCalls.length = 0;

  const res = await send(bid, convId, token());

  assert.equal(res.reply.text, templateFor(HOURS_QUERY));
  const [msg] = await aiMessages(bid, convId);
  assert.deepEqual(Object.keys(msg).filter((k) => k !== "metadata").sort(), LEGACY_AI_MESSAGE_KEYS);
  const conv = (await db.doc(`businesses/${bid}/conversations/${convId}`).get()).data();
  assert.equal(conv.aiWindow, undefined);
  assert.equal(conv.controlMode, "AI_ACTIVE");
  assert.equal(await aiQueriesOf(bid), 0);
  assert.deepEqual(geminiCalls, []);
});

test("encendido y redactor ok: conversacion nueva abre ventana (startedAt sobrevive al merge) y la 2a no cobra", { skip }, async () => {
  const bid = uid("biz");
  await seedBusiness(bid, { aiConfig: { businessId: bid, assistantRedaction: true, language: "es" } });
  const convId = uid("conv");
  const tok = token();
  geminiReplies["gemini-3.5-flash-lite"] = () => geminiText(REDACTED);
  geminiCalls.length = 0;

  const first = await send(bid, convId, tok);
  assert.equal(first.reply.text, REDACTED);
  let conv = (await db.doc(`businesses/${bid}/conversations/${convId}`).get()).data();
  assert.equal(typeof conv.aiWindow.startedAt, "number");
  assert.equal(conv.aiWindow.replies, 1);
  assert.equal(conv.customerName, "Victor");
  assert.equal(conv.visitorToken, tok);
  assert.equal(await aiQueriesOf(bid), 1);
  const startedAt = conv.aiWindow.startedAt;

  const second = await send(bid, convId, tok, { text: "¿y los sábados?" });
  assert.equal(second.reply.text, REDACTED);
  conv = (await db.doc(`businesses/${bid}/conversations/${convId}`).get()).data();
  assert.deepEqual(conv.aiWindow, { startedAt, replies: 2, attempts: 2 });
  assert.equal(await aiQueriesOf(bid), 1);
  assert.deepEqual(geminiCalls, ["gemini-3.5-flash-lite", "gemini-3.5-flash-lite"]);

  const msgs = await aiMessages(bid, convId);
  assert.deepEqual(msgs.map((m) => m.replySource), ["ai", "ai"]);
  assert.equal(conv.recentTurns.at(-1).text, REDACTED);
  assert.equal(conv.lastMessage, REDACTED);
});

test("encendido y Gemini falla (500) en ventana nueva: plantilla, ventana devuelta, sin cobro", { skip }, async () => {
  const bid = uid("biz");
  await seedBusiness(bid, { aiConfig: { businessId: bid, assistantRedaction: true } });
  const convId = uid("conv");
  geminiReplies["gemini-3.5-flash-lite"] = () => ({ status: 500, body: { error: { message: "boom" } } });

  const res = await send(bid, convId, token());

  assert.equal(res.reply.text, templateFor(HOURS_QUERY));
  const [msg] = await aiMessages(bid, convId);
  assert.equal(msg.replySource, "template");
  const conv = (await db.doc(`businesses/${bid}/conversations/${convId}`).get()).data();
  assert.equal(conv.aiWindow, undefined);
  assert.equal(await aiQueriesOf(bid), 0);
});

test("encendido y sin cuota: plantilla sin llamar a Gemini", { skip }, async () => {
  const bid = uid("biz");
  await seedBusiness(bid, { planId: "free", limitPatch: { aiQueriesPerMonth: 0 }, aiConfig: { businessId: bid, assistantRedaction: true } });
  const convId = uid("conv");
  geminiCalls.length = 0;

  const res = await send(bid, convId, token());

  assert.equal(res.reply.text, templateFor(HOURS_QUERY));
  assert.deepEqual(geminiCalls, []);
  const conv = (await db.doc(`businesses/${bid}/conversations/${convId}`).get()).data();
  assert.equal(conv.aiWindow, undefined);
  assert.equal((await aiMessages(bid, convId))[0].replySource, "template");
});

test("foto con interruptor encendido y sin cuota: texto fijo, pasa a una persona, sin analizar", { skip }, async () => {
  const bid = uid("biz");
  await seedBusiness(bid, { planId: "free", limitPatch: { aiQueriesPerMonth: 0 }, aiConfig: { businessId: bid, assistantRedaction: true } });
  const convId = uid("conv");
  geminiCalls.length = 0;

  const res = await send(bid, convId, token(), { text: "", images: [IMAGE] });

  assert.equal(res.reply.text, "Recibí tu foto, alguien del equipo te cotiza en un momento.");
  assert.deepEqual(geminiCalls, []);
  const conv = (await db.doc(`businesses/${bid}/conversations/${convId}`).get()).data();
  assert.equal(conv.controlMode, "HUMAN_ACTIVE");
  assert.equal(conv.handoffReason, "Foto recibida sin consultas de IA disponibles.");
  assert.equal(conv.aiWindow, undefined);
});

test("foto con cuota: analisis ok suma 1 respuesta; analisis fallido devuelve la ventana", { skip }, async () => {
  const bid = uid("biz");
  await seedBusiness(bid, { aiConfig: { businessId: bid, assistantRedaction: true } });

  // ok
  const okConv = uid("conv");
  geminiReplies["gemini-3.5-flash-lite"] = () =>
    geminiText(JSON.stringify({ partName: "Pantalla OLED", summary: "Pantalla de celular", confidence: "high" }));
  await send(bid, okConv, token(), { text: "", images: [IMAGE] });
  let conv = (await db.doc(`businesses/${bid}/conversations/${okConv}`).get()).data();
  assert.equal(conv.aiWindow.replies, 1);
  assert.equal((await aiMessages(bid, okConv))[0].replySource, "ai");
  assert.equal(await aiQueriesOf(bid), 1);

  // falla
  const failConv = uid("conv");
  geminiReplies["gemini-3.5-flash-lite"] = () => ({ status: 503, body: { error: "unavailable" } });
  const res = await send(bid, failConv, token(), { text: "", images: [IMAGE] });
  assert.match(res.reply.text, /recibí tu imagen correctamente/);
  conv = (await db.doc(`businesses/${bid}/conversations/${failConv}`).get()).data();
  assert.equal(conv.aiWindow, undefined);
  assert.equal((await aiMessages(bid, failConv))[0].replySource, "template");
  assert.equal(await aiQueriesOf(bid), 1);
});


test("segunda caida del redactor dentro de 24 h: no reembolsa; la ventana queda abierta y cobrada", { skip }, async () => {
  const bid = uid("biz");
  await seedBusiness(bid, { aiConfig: { businessId: bid, assistantRedaction: true } });
  const convId = uid("conv");
  const tok = token();
  geminiReplies["gemini-3.5-flash-lite"] = () => ({ status: 500, body: { error: { message: "boom" } } });
  geminiCalls.length = 0;

  // 1a caida: ventana abierta por este mensaje -> se devuelve y se marca aiRefundAt.
  await send(bid, convId, tok);
  let conv = (await db.doc(`businesses/${bid}/conversations/${convId}`).get()).data();
  assert.equal(conv.aiWindow, undefined);
  assert.ok(conv.aiRefundAt, "aiRefundAt escrito al reembolsar");
  assert.equal(await aiQueriesOf(bid), 0);

  // 2a caida en menos de 24 h: abre (cobra) y NO reembolsa.
  await send(bid, convId, tok, { text: "¿y los sábados?" });
  conv = (await db.doc(`businesses/${bid}/conversations/${convId}`).get()).data();
  assert.equal(await aiQueriesOf(bid), 1);
  assert.equal(typeof conv.aiWindow.startedAt, "number");
  assert.equal(conv.aiWindow.replies, 0);
  assert.equal(conv.aiWindow.attempts, 1);

  // 3a: usa la ventana abierta, sin cobrar otra vez, y cuenta el intento.
  await send(bid, convId, tok, { text: "¿y los domingos?" });
  conv = (await db.doc(`businesses/${bid}/conversations/${convId}`).get()).data();
  assert.equal(await aiQueriesOf(bid), 1);
  assert.equal(conv.aiWindow.attempts, 2);
  assert.equal(geminiCalls.length, 3);
});

test("ventana con 60 intentos: plantilla sin llamar a Gemini y sin cobro", { skip }, async () => {
  const bid = uid("biz");
  await seedBusiness(bid, { aiConfig: { businessId: bid, assistantRedaction: true } });
  const convId = uid("conv");
  const tok = token();
  // Primer mensaje crea la conversacion (redactor ok) y despues se fija el contador en 60.
  geminiReplies["gemini-3.5-flash-lite"] = () => geminiText(REDACTED);
  await send(bid, convId, tok);
  await db.doc(`businesses/${bid}/conversations/${convId}`).update({ "aiWindow.attempts": 60 });
  geminiCalls.length = 0;

  const res = await send(bid, convId, tok, { text: "¿y los sábados?" });

  assert.notEqual(res.reply.text, REDACTED);
  assert.equal((await aiMessages(bid, convId)).at(-1).replySource, "template");
  assert.deepEqual(geminiCalls, []);
  assert.equal(await aiQueriesOf(bid), 1);
  const conv = (await db.doc(`businesses/${bid}/conversations/${convId}`).get()).data();
  assert.equal(conv.aiWindow.attempts, 60);
});

test("chatStartConversation con primer mensaje guarda 2 recentTurns (cliente y asistente)", { skip }, async () => {
  const bid = uid("biz");
  await seedBusiness(bid, { aiConfig: { businessId: bid, enabled: true, language: "es" } });
  const convId = uid("conv");

  const res = await chatStartConversation.run({
    data: { businessId: bid, conversationId: convId, token: token(), message: HOURS_QUERY, name: "Victor" },
    auth: undefined,
    rawRequest: { headers: {} },
  });

  const conv = (await db.doc(`businesses/${bid}/conversations/${convId}`).get()).data();
  assert.equal(conv.recentTurns.length, 2);
  assert.deepEqual(conv.recentTurns.map((t) => t.role), ["customer", "assistant"]);
  assert.equal(conv.recentTurns[0].text, HOURS_QUERY);
  assert.equal(conv.recentTurns[1].text, res.reply.text);
  assert.equal(conv.recentTurns[1].at, res.reply.at);
});

test("caida del redactor por control (numero inventado) registra los tokens sin contar respuesta", { skip }, async () => {
  const bid = uid("biz");
  await seedBusiness(bid, { aiConfig: { businessId: bid, assistantRedaction: true } });
  const convId = uid("conv");
  geminiReplies["gemini-3.5-flash-lite"] = () => geminiText("Abrimos a las 10 y la consulta cuesta $777.");

  const res = await send(bid, convId, token());

  assert.equal(res.reply.text, templateFor(HOURS_QUERY));
  const { getCurrentMonthPeriodKey } = require("../lib/shared/firestore.js");
  const usage = (await db.doc(`businesses/${bid}/aiUsage/${getCurrentMonthPeriodKey()}`).get()).data();
  assert.equal(usage.promptTokens, 111);
  assert.equal(usage.completionTokens, 22);
  assert.equal(usage.totalAiReplies, undefined);
});

// ------------------------------------------------------------------ chat de la tienda web (con sesion)
async function sendWeb(bid, convId, userId, extra = {}) {
  return chatSendCustomerMessage.run({
    data: { businessId: bid, conversationId: convId, text: HOURS_QUERY, name: "Victor", channel: "web", ...extra },
    auth: { uid: userId, token: { name: "Victor" } },
    rawRequest: { headers: {} },
  });
}

const convOf = async (bid, convId) => (await db.doc(`businesses/${bid}/conversations/${convId}`).get()).data();

test("web con sesion: conversacion a nombre de la cuenta, canal web y respuesta automatica", { skip }, async () => {
  const bid = uid("biz");
  await seedBusiness(bid);
  const convId = uid("conv");
  const userId = uid("cliente");

  const res = await sendWeb(bid, convId, userId);

  assert.equal(res.reply.text, templateFor(HOURS_QUERY));
  const conv = await convOf(bid, convId);
  assert.equal(conv.customerId, userId);
  assert.equal(conv.channel, "web");
});

test("web con asistente desactivado: sin respuesta automatica, queda pendiente para el equipo", { skip }, async () => {
  const bid = uid("biz");
  await seedBusiness(bid, { aiConfig: { businessId: bid, enabled: false } });
  const convId = uid("conv");

  const res = await sendWeb(bid, convId, uid("cliente"));

  assert.equal(res.reply, null);
  assert.equal((await aiMessages(bid, convId)).length, 0);
  assert.equal((await convOf(bid, convId)).unreadByAdmin, 1);
});

test("limite diario de mensajes por cliente: el mensaje 41 se rechaza y no se guarda", { skip }, async () => {
  const bid = uid("biz");
  await seedBusiness(bid);
  const convId = uid("conv");
  const userId = uid("cliente");
  await sendWeb(bid, convId, userId);
  const counters = await db.collection("rateLimits").where("actorUid", "==", userId).where("bucket", "==", "daily_message").get();
  assert.equal(counters.size, 1);
  assert.equal(counters.docs[0].get("count"), 1);
  await counters.docs[0].ref.update({ count: 40 });

  await assert.rejects(sendWeb(bid, convId, userId, { messageId: "msg_extra" }), { code: "resource-exhausted" });
  assert.equal((await db.doc(`businesses/${bid}/conversations/${convId}/messages/msg_extra`).get()).exists, false);
});

test("un cliente abre a lo mas 2 consultas de IA al dia; la tercera conversacion usa plantilla", { skip }, async () => {
  const bid = uid("biz");
  await seedBusiness(bid, { aiConfig: { businessId: bid, assistantRedaction: true, language: "es" } });
  const userId = uid("cliente");
  geminiReplies["gemini-3.5-flash-lite"] = () => geminiText(REDACTED);

  const replies = [];
  for (let i = 0; i < 3; i++) replies.push((await sendWeb(bid, uid("conv"), userId)).reply.text);

  assert.deepEqual(replies, [REDACTED, REDACTED, templateFor(HOURS_QUERY)]);
  assert.equal(await aiQueriesOf(bid), 2);
});
