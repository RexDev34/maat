import test from "node:test";
import assert from "node:assert/strict";
import {
  appendTurns,
  readRecentTurns,
  MAX_RECENT_TURNS,
  MAX_TURN_CHARS,
} from "../lib/chat/conversationMemory.js";

test("appendTurns conserva solo los ultimos 6", () => {
  const turns = Array.from({ length: 8 }, (_, i) => ({
    role: "customer",
    text: `t${i + 1}`,
    at: i + 1,
  }));
  const out = appendTurns([], ...turns);
  assert.equal(MAX_RECENT_TURNS, 6);
  assert.equal(out.length, 6);
  assert.equal(out[0].text, "t3");
  assert.equal(out[5].text, "t8");
});

test("appendTurns recorta a 300 caracteres", () => {
  const out = appendTurns([], { role: "assistant", text: "x".repeat(500), at: 1 });
  assert.equal(MAX_TURN_CHARS, 300);
  assert.equal(out[0].text.length, 300);
});

test("appendTurns respeta lo existente y agrega al final", () => {
  const existing = [{ role: "customer", text: "hola", at: 1 }];
  const out = appendTurns(existing, { role: "assistant", text: "buenas", at: 2 });
  assert.deepEqual(out.map((t) => t.text), ["hola", "buenas"]);
});

test("readRecentTurns tolera basura", () => {
  assert.deepEqual(readRecentTurns(undefined), []);
  assert.deepEqual(readRecentTurns({ recentTurns: "x" }), []);
  assert.deepEqual(readRecentTurns({}), []);
  const out = readRecentTurns({
    recentTurns: [
      null,
      "x",
      { role: "robot", text: "a", at: 1 },
      { role: "customer", text: 5, at: 1 },
      { role: "customer", text: "ok", at: "no" },
      { role: "customer", text: "valido", at: 3 },
    ],
  });
  assert.equal(out.length, 1);
  assert.equal(out[0].text, "valido");
});

test("turno staff se conserva", () => {
  const out = appendTurns([], { role: "staff", text: "Ya lo revise", at: 1 });
  assert.equal(out[0].role, "staff");
  assert.equal(readRecentTurns({ recentTurns: out })[0].role, "staff");
});

test("appendTurns ignora turnos con texto vacio", () => {
  const out = appendTurns([], { role: "customer", text: "   ", at: 1 });
  assert.equal(out.length, 0);
});
