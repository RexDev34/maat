import test from "node:test";
import assert from "node:assert/strict";
import { clampCustomerModel } from "../lib/shared/constants.js";

test("solo gemini-3.8-flash se respeta", () => {
  assert.equal(clampCustomerModel("gemini-2.5-pro"), "gemini-3.5-flash-lite");
  assert.equal(clampCustomerModel("gemini-3.8-flash"), "gemini-3.8-flash");
});

test("flash-lite (actual y alias retirado) cae a gemini-3.5-flash-lite", () => {
  assert.equal(clampCustomerModel("gemini-3.5-flash-lite"), "gemini-3.5-flash-lite");
  assert.equal(clampCustomerModel("gemini-2.5-flash-lite"), "gemini-3.5-flash-lite");
});

test("sin valor o valor raro cae al mas barato", () => {
  assert.equal(clampCustomerModel(undefined), "gemini-3.5-flash-lite");
  assert.equal(clampCustomerModel(null), "gemini-3.5-flash-lite");
  assert.equal(clampCustomerModel(42), "gemini-3.5-flash-lite");
  assert.equal(clampCustomerModel("gemini-2.0-flash"), "gemini-3.5-flash-lite");
});
