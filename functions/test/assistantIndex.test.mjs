import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
process.env.GCLOUD_PROJECT = process.env.GCLOUD_PROJECT || "demo-maat";
const { toIndexedProduct, toIndexedService, chunkOf, indexedToDoc } = require("../lib/business-tools/assistantIndex.js");

test("toIndexedProduct descarta campos fuera de la interfaz", () => {
  const p = toIndexedProduct("p1", {
    name: "Pantalla iPhone 12",
    sku: "PI12",
    price: 1250,
    stock: 3,
    cost: 800,
    supplierId: "prov1",
    minStockAlert: 2,
    createdBy: "u1",
    attributes: { color: "negro", costoProveedor: 10, tags: ["a", "b"], nested: { x: 1 } },
  });
  assert.equal(p.id, "p1");
  assert.equal(p.name, "Pantalla iPhone 12");
  assert.equal(p.price, 1250);
  assert.equal(p.isActive, true);
  for (const k of ["cost", "supplierId", "minStockAlert", "createdBy"]) assert.ok(!(k in p), k);
  assert.deepEqual(p.attributes, { color: "negro", tags: ["a", "b"] });
  assert.ok(!Object.values(p).includes(undefined));
});

test("toIndexedProduct regresa null sin nombre", () => {
  assert.equal(toIndexedProduct("p1", { price: 10 }), null);
  assert.equal(toIndexedProduct("p1", { name: "   " }), null);
});

test("toIndexedProduct marca inactivo solo con isActive false", () => {
  assert.equal(toIndexedProduct("p", { name: "x", isActive: false }).isActive, false);
  assert.equal(toIndexedProduct("p", { name: "x" }).isActive, true);
});

test("toIndexedService conserva priceType y banderas", () => {
  const s = toIndexedService("s1", {
    name: "Cambio de pantalla",
    priceType: "range",
    price: 500,
    priceMax: 900,
    isPublic: false,
    secretNote: "x",
  });
  assert.equal(s.priceType, "range");
  assert.equal(s.priceMax, 900);
  assert.equal(s.isPublic, false);
  assert.equal(s.isActive, true);
  assert.ok(!("secretNote" in s));
  assert.equal(toIndexedService("s1", {}), null);
});

test("toIndexedService convierte expiresAt a ms", () => {
  const d = new Date("2030-01-01T00:00:00Z");
  assert.equal(toIndexedService("s", { name: "a", expiresAt: { toDate: () => d } }).expiresAt, d.getTime());
});

test("chunkOf es estable y respeta chunkCount", () => {
  assert.equal(chunkOf("abc", 1), 0);
  assert.equal(chunkOf("abc", 4), chunkOf("abc", 4));
  for (const id of ["a", "b", "producto_99"]) assert.ok(chunkOf(id, 3) < 3);
});

test("indexedToDoc quita id y nulos", () => {
  const d = indexedToDoc({ id: "p1", name: "x", sku: null, isActive: true });
  assert.deepEqual(d, { id: "p1", data: { name: "x", isActive: true } });
});

test("chunkOf reparte entre todos los chunks", () => {
  const seen = new Set(Array.from({ length: 200 }, (_, i) => chunkOf(`p${i}`, 4)));
  assert.equal(seen.size, 4);
});

test("isInHomeChunk acepta solo el chunk de origen", () => {
  const { isInHomeChunk } = require("../lib/business-tools/assistantIndex.js");
  const home = chunkOf("p7", 4);
  assert.equal(isInHomeChunk("p7", String(home), 4), true);
  assert.equal(isInHomeChunk("p7", String((home + 1) % 4), 4), false);
});

test("toIndexedProduct conserva hasta 100 valores por atributo de lista", () => {
  const many = Array.from({ length: 150 }, (_, i) => `v${i}`);
  const p = toIndexedProduct("p1", { name: "Funda", attributes: { modelos: many, pocos: many.slice(0, 30) } });
  assert.equal(p.attributes.modelos.length, 100);
  assert.equal(p.attributes.modelos[99], "v99");
  assert.equal(p.attributes.pocos.length, 30);
});
