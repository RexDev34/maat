import test from "node:test";
import assert from "node:assert/strict";
import {
  AI_WINDOW_MS,
  AI_WINDOW_MAX_REPLIES,
  decideAIWindow,
  bumpWindowReplies,
} from "../lib/chat/aiWindow.js";

const NOW = Date.UTC(2026, 11, 7, 18, 0, 0);
const HOUR = 60 * 60 * 1000;

test("constantes de la ventana", () => {
  assert.equal(AI_WINDOW_MS, 24 * 60 * 60 * 1000);
  assert.equal(AI_WINDOW_MAX_REPLIES, 40);
});

test("sin estado → open", () => {
  assert.equal(decideAIWindow(undefined, NOW), "open");
  assert.equal(decideAIWindow(null, NOW), "open");
});

test("estado de hace 23 h → use", () => {
  assert.equal(decideAIWindow({ startedAt: NOW - 23 * HOUR, replies: 5 }, NOW), "use");
});

test("estado de hace 25 h → open", () => {
  assert.equal(decideAIWindow({ startedAt: NOW - 25 * HOUR, replies: 5 }, NOW), "open");
});

test("exactamente 24 h → open", () => {
  assert.equal(decideAIWindow({ startedAt: NOW - AI_WINDOW_MS, replies: 0 }, NOW), "open");
});

test("40 respuestas dentro de la ventana → capped", () => {
  assert.equal(decideAIWindow({ startedAt: NOW - HOUR, replies: 40 }, NOW), "capped");
});

test("39 respuestas dentro de la ventana → use", () => {
  assert.equal(decideAIWindow({ startedAt: NOW - HOUR, replies: 39 }, NOW), "use");
});

test("ventana topada pero vencida → open", () => {
  assert.equal(decideAIWindow({ startedAt: NOW - 25 * HOUR, replies: 40 }, NOW), "open");
});

test("estado corrupto → open", () => {
  assert.equal(decideAIWindow("ventana", NOW), "open");
  assert.equal(decideAIWindow({ startedAt: "ayer", replies: 2 }, NOW), "open");
  assert.equal(decideAIWindow({ startedAt: NOW - HOUR, replies: -1 }, NOW), "open");
  assert.equal(decideAIWindow({ startedAt: NOW - HOUR, replies: Number.NaN }, NOW), "open");
  assert.equal(decideAIWindow({ startedAt: Number.POSITIVE_INFINITY, replies: 1 }, NOW), "open");
  assert.equal(decideAIWindow({ replies: 1 }, NOW), "open");
  assert.equal(decideAIWindow([], NOW), "open");
});

test("bumpWindowReplies suma 1 y conserva startedAt", () => {
  const started = NOW - 2 * HOUR;
  assert.deepEqual(bumpWindowReplies({ startedAt: started, replies: 7 }), { startedAt: started, replies: 8 });
});

test("bumpWindowReplies no muta el estado de entrada", () => {
  const state = { startedAt: NOW, replies: 0 };
  bumpWindowReplies(state);
  assert.deepEqual(state, { startedAt: NOW, replies: 0 });
});

// ------------------------------------------------------------------ claimAIWindow: motivo de rechazo
import { claimAIWindow } from "../lib/chat/aiWindow.js";

test("claimAIWindow: dos precondiciones perdidas seguidas → contention (sin cobrar)", async () => {
  const snap = { exists: true, updateTime: "t0", get: () => undefined };
  let updates = 0;
  const convRef = {
    update: async () => {
      updates++;
      throw Object.assign(new Error("precondicion"), { code: 9 });
    },
    get: async () => snap,
  };
  const r = await claimAIWindow({ businessId: "biz_x", convRef, convSnap: snap, nowMs: NOW });
  assert.deepEqual(r, { granted: false, opened: false, reason: "contention" });
  assert.equal(updates, 2);
});

test("claimAIWindow: ventana topada → capped sin escribir", async () => {
  const snap = { exists: true, updateTime: "t0", get: () => ({ startedAt: NOW - HOUR, replies: 40 }) };
  const convRef = {
    update: async () => assert.fail("no debe escribir"),
    get: async () => snap,
  };
  const r = await claimAIWindow({ businessId: "biz_x", convRef, convSnap: snap, nowMs: NOW });
  assert.deepEqual(r, { granted: false, opened: false, reason: "capped" });
});

// ------------------------------------------------------------------ I1: intentos y reembolso
import { MAX_WINDOW_ATTEMPTS, canRefundWindow, shouldReleaseWindow } from "../lib/chat/aiWindow.js";

test("MAX_WINDOW_ATTEMPTS es 60", () => {
  assert.equal(MAX_WINDOW_ATTEMPTS, 60);
});

test("60 intentos dentro de la ventana → capped aunque haya pocas respuestas", () => {
  assert.equal(decideAIWindow({ startedAt: NOW - HOUR, replies: 2, attempts: 60 }, NOW), "capped");
  assert.equal(decideAIWindow({ startedAt: NOW - HOUR, replies: 2, attempts: 59 }, NOW), "use");
  assert.equal(decideAIWindow({ startedAt: NOW - 25 * HOUR, replies: 2, attempts: 60 }, NOW), "open");
  // intentos corruptos cuentan como 0
  assert.equal(decideAIWindow({ startedAt: NOW - HOUR, replies: 2, attempts: "x" }, NOW), "use");
});

test("canRefundWindow: sin reembolso previo o de hace 24 h o mas → true; reciente → false", () => {
  assert.equal(canRefundWindow(undefined, NOW), true);
  assert.equal(canRefundWindow(null, NOW), true);
  assert.equal(canRefundWindow({ toMillis: () => NOW - HOUR }, NOW), false);
  assert.equal(canRefundWindow({ toMillis: () => NOW - 25 * HOUR }, NOW), true);
  assert.equal(canRefundWindow({ toMillis: () => NOW - AI_WINDOW_MS }, NOW), true);
  assert.equal(canRefundWindow(new Date(NOW - HOUR), NOW), false);
  assert.equal(canRefundWindow(NOW - HOUR, NOW), false);
  assert.equal(canRefundWindow("ayer", NOW), true);
});

test("shouldReleaseWindow: solo la ventana abierta, sin respuestas y sin reembolso en 24 h", () => {
  const opened = NOW - 1000;
  const win = { startedAt: opened, replies: 0, attempts: 1 };
  assert.equal(shouldReleaseWindow(win, undefined, opened, NOW), true);
  assert.equal(shouldReleaseWindow(win, { toMillis: () => NOW - HOUR }, opened, NOW), false);
  assert.equal(shouldReleaseWindow(win, { toMillis: () => NOW - 25 * HOUR }, opened, NOW), true);
  assert.equal(shouldReleaseWindow({ ...win, replies: 1 }, undefined, opened, NOW), false);
  assert.equal(shouldReleaseWindow({ ...win, startedAt: opened - 1 }, undefined, opened, NOW), false);
  assert.equal(shouldReleaseWindow(undefined, undefined, opened, NOW), false);
});
