import test from "node:test";
import assert from "node:assert/strict";
import { callGemini } from "../lib/shared/gemini.js";

const BASE = {
  model: "gemini-3.5-flash-lite",
  contents: [{ role: "user", parts: [{ text: "hola" }] }],
  temperature: 0.7,
  maxOutputTokens: 220,
  timeoutMs: 2000,
};
const ENV = { GEMINI_API_KEY: "test-key" };

function okFetch(json, calls = []) {
  return async (url, init) => {
    calls.push({ url: String(url), init });
    return { ok: true, status: 200, json: async () => json, text: async () => JSON.stringify(json) };
  };
}

test("usa API key cuando existe", async () => {
  const calls = [];
  await callGemini(BASE, { fetchImpl: okFetch({ candidates: [] }, calls), env: ENV });
  assert.match(calls[0].url, /generativelanguage\.googleapis\.com/);
  assert.match(calls[0].url, /key=test-key/);
});

test("extrae texto y tokens", async () => {
  const json = {
    candidates: [{ finishReason: "STOP", content: { parts: [{ text: "Hola" }, { text: " mundo" }] } }],
    usageMetadata: { promptTokenCount: 12, candidatesTokenCount: 5 },
  };
  const r = await callGemini(BASE, { fetchImpl: okFetch(json), env: ENV });
  assert.equal(r.text, "Hola mundo");
  assert.equal(r.finishReason, "STOP");
  assert.equal(r.promptTokens, 12);
  assert.equal(r.completionTokens, 5);
  assert.deepEqual(r.raw, json);
});

test("systemText y tools viajan en el cuerpo", async () => {
  const calls = [];
  await callGemini(
    { ...BASE, systemText: "Eres amable", tools: [{ googleSearch: {} }] },
    { fetchImpl: okFetch({}, calls), env: ENV }
  );
  const body = JSON.parse(calls[0].init.body);
  assert.deepEqual(body.systemInstruction, { parts: [{ text: "Eres amable" }] });
  assert.deepEqual(body.tools, [{ google_search: {} }]);
  assert.equal(body.generationConfig.temperature, 0.7);
  assert.equal(body.generationConfig.maxOutputTokens, 220);
});

test("timeout lanza error", async () => {
  const hang = (url, init) =>
    new Promise((_, reject) => {
      init.signal.addEventListener("abort", () => reject(init.signal.reason));
    });
  const t0 = Date.now();
  await assert.rejects(callGemini({ ...BASE, timeoutMs: 50 }, { fetchImpl: hang, env: ENV }));
  assert.ok(Date.now() - t0 < 500);
});

test("timeout lanza error aunque fetch ignore la senal", async () => {
  const hang = () => new Promise(() => {});
  const t0 = Date.now();
  await assert.rejects(callGemini({ ...BASE, timeoutMs: 50 }, { fetchImpl: hang, env: ENV }));
  assert.ok(Date.now() - t0 < 500);
});

test("HTTP 429 lanza error con el codigo", async () => {
  const f = async () => ({ ok: false, status: 429, text: async () => "quota", json: async () => ({}) });
  await assert.rejects(callGemini(BASE, { fetchImpl: f, env: ENV }), /429/);
});

test("respuesta bloqueada (sin candidates) devuelve text vacio", async () => {
  const r = await callGemini(BASE, {
    fetchImpl: okFetch({ promptFeedback: { blockReason: "SAFETY" } }),
    env: ENV,
  });
  assert.equal(r.text, "");
  assert.equal(r.finishReason, null);
  assert.equal(r.promptTokens, 0);
  assert.equal(r.completionTokens, 0);
});
