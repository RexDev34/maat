import test from "node:test";
import assert from "node:assert/strict";
import { clampCustomerModel } from "../lib/shared/constants.js";

test("gemini-2.5-pro se recorta a flash", () => {
  assert.equal(clampCustomerModel("gemini-2.5-pro"), "gemini-2.5-flash");
});

test("flash-lite se respeta", () => {
  assert.equal(clampCustomerModel("gemini-2.5-flash-lite"), "gemini-2.5-flash-lite");
});

test("sin valor o valor raro cae a flash", () => {
  assert.equal(clampCustomerModel(undefined), "gemini-2.5-flash");
  assert.equal(clampCustomerModel(null), "gemini-2.5-flash");
  assert.equal(clampCustomerModel(42), "gemini-2.5-flash");
  assert.equal(clampCustomerModel("gemini-2.0-flash"), "gemini-2.5-flash");
});
