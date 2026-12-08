/**
 * AS-06: eleccion entre respuesta redactada y plantilla en el chat de la app (sin Firestore).
 * Correr desde la raiz del repo:
 *   pnpm --filter functions build && node --test functions/test/mobileRedactionFlow.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import {
  chooseReply,
  allowsNewWindow,
  redactionDocFields,
} from "../lib/chat/chooseReply.js";

const TEMPLATE = "¡Sí, claro, Victor! Contamos con Pantalla Samsung S26 Ultra S948 OLED - $1,250 MXN.";

function makeEngine(overrides = {}) {
  return {
    replyText: TEMPLATE,
    businessName: "Maat Service",
    assistantName: "Asistente Maat Service",
    intent: "products",
    facts: { intent: "products", currency: "MXN" },
    ...overrides,
  };
}

const INPUT = {
  businessName: "Maat Service",
  assistantName: "Asistente Maat Service",
  city: "Tijuana",
  language: "es",
  customInstructions: null,
  recentTurns: [],
  customerMessage: "¿cuánto cuesta la pantalla del s26 ultra?",
  facts: { intent: "products", currency: "MXN" },
  templateText: TEMPLATE,
};

function spies({ granted = true, opened = false, redacted } = {}) {
  const calls = { window: 0, redact: 0 };
  return {
    calls,
    window: async () => {
      calls.window++;
      return { granted, opened };
    },
    redact: async (input) => {
      calls.redact++;
      return (
        redacted ?? {
          text: "¡Claro, Victor! La pantalla del S26 Ultra cuesta $1,250 MXN y sí la tenemos.",
          source: "ai",
          promptTokens: 120,
          completionTokens: 30,
        }
      );
    },
  };
}

test("interruptor apagado → plantilla y no se llama a window", async () => {
  for (const aiConfig of [null, { assistantRedaction: false }, {}]) {
    const s = spies();
    const r = await chooseReply({ aiConfig, engine: makeEngine(), window: s.window, redact: s.redact, input: INPUT });
    assert.equal(r.text, TEMPLATE);
    assert.equal(r.source, "template");
    assert.equal(r.releaseWindow, false);
    assert.deepEqual(s.calls, { window: 0, redact: 0 });
  }
});

test("intent abuse → plantilla y no se llama a window", async () => {
  const s = spies();
  const r = await chooseReply({
    aiConfig: { assistantRedaction: true },
    engine: makeEngine({ intent: "abuse", replyText: "Te pido respeto." }),
    window: s.window,
    redact: s.redact,
    input: INPUT,
  });
  assert.equal(r.text, "Te pido respeto.");
  assert.equal(r.source, "template");
  assert.equal(r.releaseWindow, false);
  assert.deepEqual(s.calls, { window: 0, redact: 0 });
});

test("engine.escalateToHuman true → plantilla y no se llama a window", async () => {
  const s = spies();
  const r = await chooseReply({
    aiConfig: { assistantRedaction: true },
    engine: makeEngine({ intent: "open", escalateToHuman: true, handoffReason: "x" }),
    window: s.window,
    redact: s.redact,
    input: INPUT,
  });
  assert.equal(r.text, TEMPLATE);
  assert.equal(r.source, "template");
  assert.equal(r.releaseWindow, false);
  assert.deepEqual(s.calls, { window: 0, redact: 0 });
});

test("sin cuota (granted false) → plantilla", async () => {
  const s = spies({ granted: false });
  const r = await chooseReply({ aiConfig: { assistantRedaction: true }, engine: makeEngine(), window: s.window, redact: s.redact, input: INPUT });
  assert.equal(r.text, TEMPLATE);
  assert.equal(r.source, "template");
  assert.equal(r.releaseWindow, false);
  assert.deepEqual(s.calls, { window: 1, redact: 0 });
});

test("window lanza error → plantilla sin redactar (el mensaje no falla)", async () => {
  const s = spies();
  const r = await chooseReply({
    aiConfig: { assistantRedaction: true },
    engine: makeEngine(),
    window: async () => {
      throw new Error("firestore unavailable");
    },
    redact: s.redact,
    input: INPUT,
  });
  assert.equal(r.source, "template");
  assert.equal(r.text, TEMPLATE);
  assert.equal(r.releaseWindow, false);
  assert.equal(s.calls.redact, 0);
});

test("redactor falla en ventana recién abierta → plantilla y releaseWindow true", async () => {
  const s = spies({
    granted: true,
    opened: true,
    redacted: { text: TEMPLATE, source: "template", reason: "model_error", promptTokens: 0, completionTokens: 0 },
  });
  const r = await chooseReply({ aiConfig: { assistantRedaction: true }, engine: makeEngine(), window: s.window, redact: s.redact, input: INPUT });
  assert.equal(r.text, TEMPLATE);
  assert.equal(r.source, "template");
  assert.equal(r.releaseWindow, true);
  assert.deepEqual(s.calls, { window: 1, redact: 1 });
});

test("redactor falla en ventana ya usada → plantilla sin liberar", async () => {
  const s = spies({
    granted: true,
    opened: false,
    redacted: { text: TEMPLATE, source: "template", reason: "blocked", promptTokens: 5, completionTokens: 0 },
  });
  const r = await chooseReply({ aiConfig: { assistantRedaction: true }, engine: makeEngine(), window: s.window, redact: s.redact, input: INPUT });
  assert.equal(r.source, "template");
  assert.equal(r.releaseWindow, false);
});

test("redactor ok → texto ai con uso para metricas", async () => {
  const s = spies({ granted: true, opened: true });
  let received;
  const r = await chooseReply({
    aiConfig: { assistantRedaction: true },
    engine: makeEngine(),
    window: s.window,
    redact: async (input) => {
      received = input;
      return s.redact(input);
    },
    input: INPUT,
  });
  assert.equal(r.source, "ai");
  assert.equal(r.text, "¡Claro, Victor! La pantalla del S26 Ultra cuesta $1,250 MXN y sí la tenemos.");
  assert.equal(r.releaseWindow, false);
  assert.equal(r.usage.promptTokens, 120);
  assert.equal(r.usage.completionTokens, 30);
  assert.ok(r.usage.latencyMs >= 0);
  assert.deepEqual(received, INPUT);
});

test("allowsNewWindow: el folio solo se redacta con ventana activa", () => {
  assert.equal(allowsNewWindow("folio"), false);
  assert.equal(allowsNewWindow("products"), true);
  assert.equal(allowsNewWindow("business_info"), true);
});

test("redactionDocFields con interruptor apagado no agrega nada (documentos identicos a hoy)", () => {
  for (const source of ["ai", "template"]) {
    for (const countReply of [true, false]) {
      for (const convExists of [true, false]) {
        assert.deepEqual(redactionDocFields({ redactionOn: false, source, countReply, convExists }), {
          message: {},
          conversation: {},
        });
      }
    }
  }
});

test("redactionDocFields encendido: replySource siempre; replies + 1 solo si cuenta", () => {
  const tpl = redactionDocFields({ redactionOn: true, source: "template", countReply: false, convExists: true });
  assert.deepEqual(tpl, { message: { replySource: "template" }, conversation: {} });

  const existing = redactionDocFields({ redactionOn: true, source: "ai", countReply: true, convExists: true });
  assert.deepEqual(existing.message, { replySource: "ai" });
  assert.deepEqual(Object.keys(existing.conversation), ["aiWindow.replies"]);
  assert.equal(existing.conversation.aiWindow, undefined);

  const fresh = redactionDocFields({ redactionOn: true, source: "ai", countReply: true, convExists: false });
  assert.deepEqual(Object.keys(fresh.conversation), ["aiWindow"]);
  assert.deepEqual(Object.keys(fresh.conversation.aiWindow), ["replies"]);
});

test("switch apagado de punta a punta: texto = plantilla del motor y sin campos nuevos", async () => {
  const engine = makeEngine();
  const s = spies();
  const choice = await chooseReply({ aiConfig: { assistantRedaction: false }, engine, window: s.window, redact: s.redact, input: INPUT });
  const fields = redactionDocFields({ redactionOn: false, source: choice.source, countReply: false, convExists: true });
  assert.equal(choice.text, engine.replyText);
  assert.equal("replySource" in fields.message, false);
  assert.equal(Object.keys(fields.conversation).some((k) => k.startsWith("aiWindow")), false);
  assert.deepEqual(s.calls, { window: 0, redact: 0 });
});

test("foto sin consultas de IA: texto fijo y pasa a una persona", async () => {
  const { buildPhotoWithoutQuotaReply } = await import("../lib/chat/imagePartAnalyzer.js");
  const r = buildPhotoWithoutQuotaReply("Maat Service");
  assert.equal(r.replyText, "Recibí tu foto, alguien del equipo te cotiza en un momento.");
  assert.equal(r.escalateToHuman, true);
  assert.equal(r.handoffReason, "Foto recibida sin consultas de IA disponibles.");
  assert.equal(r.businessName, "Maat Service");
  assert.equal(r.assistantName, "Asistente Maat Service");
  assert.equal(r.intent, "open");
});

test("updateAIConfig acepta assistantRedaction solo como booleano", async () => {
  const { validateAndSanitizeAIConfig } = await import("../lib/security/validation.js");
  assert.equal(validateAndSanitizeAIConfig({ assistantRedaction: true }, "b1").assistantRedaction, true);
  assert.equal(validateAndSanitizeAIConfig({ assistantRedaction: false }, "b1").assistantRedaction, false);
  assert.equal("assistantRedaction" in validateAndSanitizeAIConfig({}, "b1"), false);
  assert.throws(() => validateAndSanitizeAIConfig({ assistantRedaction: "si" }, "b1"));
});

// ------------------------------------------------------------------ I1: intentos de Gemini
test("attempted: true siempre que se llama al redactor (ok o caida); false si no se llama", async () => {
  const ok = spies({ granted: true, opened: false });
  const r1 = await chooseReply({ aiConfig: { assistantRedaction: true }, engine: makeEngine(), window: ok.window, redact: ok.redact, input: INPUT });
  assert.equal(r1.attempted, true);

  const fail = spies({
    granted: true,
    opened: true,
    redacted: { text: TEMPLATE, source: "template", reason: "model_error", promptTokens: 0, completionTokens: 0 },
  });
  const r2 = await chooseReply({ aiConfig: { assistantRedaction: true }, engine: makeEngine(), window: fail.window, redact: fail.redact, input: INPUT });
  assert.equal(r2.attempted, true);

  const denied = spies({ granted: false });
  const r3 = await chooseReply({ aiConfig: { assistantRedaction: true }, engine: makeEngine(), window: denied.window, redact: denied.redact, input: INPUT });
  assert.equal(r3.attempted, false);

  const off = spies();
  const r4 = await chooseReply({ aiConfig: null, engine: makeEngine(), window: off.window, redact: off.redact, input: INPUT });
  assert.equal(r4.attempted, false);
});

test("redactionDocFields: countAttempt suma aiWindow.attempts en el mismo write", () => {
  const existing = redactionDocFields({ redactionOn: true, source: "template", countReply: false, countAttempt: true, convExists: true });
  assert.deepEqual(Object.keys(existing.conversation), ["aiWindow.attempts"]);

  const both = redactionDocFields({ redactionOn: true, source: "ai", countReply: true, countAttempt: true, convExists: true });
  assert.deepEqual(Object.keys(both.conversation).sort(), ["aiWindow.attempts", "aiWindow.replies"]);

  const fresh = redactionDocFields({ redactionOn: true, source: "ai", countReply: true, countAttempt: true, convExists: false });
  assert.deepEqual(Object.keys(fresh.conversation), ["aiWindow"]);
  assert.deepEqual(Object.keys(fresh.conversation.aiWindow).sort(), ["attempts", "replies"]);

  const off = redactionDocFields({ redactionOn: false, source: "template", countReply: false, countAttempt: true, convExists: true });
  assert.deepEqual(off, { message: {}, conversation: {} });
});

// ------------------------------------------------------------------ M2: tokens de la caida
test("caida del redactor con tokens: usage con aiReplyCount 0; sin tokens: sin usage", async () => {
  const withTokens = spies({
    granted: true,
    opened: false,
    redacted: { text: TEMPLATE, source: "template", reason: "unknown_number", promptTokens: 140, completionTokens: 25 },
  });
  const r1 = await chooseReply({ aiConfig: { assistantRedaction: true }, engine: makeEngine(), window: withTokens.window, redact: withTokens.redact, input: INPUT });
  assert.equal(r1.source, "template");
  assert.equal(r1.usage.promptTokens, 140);
  assert.equal(r1.usage.completionTokens, 25);
  assert.equal(r1.usage.aiReplyCount, 0);
  assert.ok(r1.usage.latencyMs >= 0);

  const noTokens = spies({
    granted: true,
    opened: false,
    redacted: { text: TEMPLATE, source: "template", reason: "model_error", promptTokens: 0, completionTokens: 0 },
  });
  const r2 = await chooseReply({ aiConfig: { assistantRedaction: true }, engine: makeEngine(), window: noTokens.window, redact: noTokens.redact, input: INPUT });
  assert.equal(r2.usage, undefined);

  const ok = spies({ granted: true });
  const r3 = await chooseReply({ aiConfig: { assistantRedaction: true }, engine: makeEngine(), window: ok.window, redact: ok.redact, input: INPUT });
  assert.equal(r3.usage.aiReplyCount, 1);
});
