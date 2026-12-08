/**
 * Indice del asistente contra el emulador de Firestore (AS-08).
 *   pnpm --filter functions build && firebase emulators:exec --only firestore --project demo-maat \
 *     "node --test functions/test/assistantIndex.emulator.test.mjs"
 * Sin FIRESTORE_EMULATOR_HOST se omite (nunca toca un proyecto real).
 */
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ON_EMULATOR = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
const skip = ON_EMULATOR ? false : "requiere el emulador de Firestore (firebase emulators:exec)";

let db, helpers, idx, cache;
if (ON_EMULATOR) {
  process.env.GCLOUD_PROJECT = "demo-maat";
  ({ db } = require("../lib/shared/firestore.js"));
  helpers = require("../lib/business-tools/catalogHelpers.js");
  idx = require("../lib/business-tools/assistantIndex.js");
  cache = require("../lib/shared/cache.js");
}

let seq = 0;
const bizId = () => `idx_${Date.now()}_${++seq}`;

async function seedProducts(bid, n) {
  for (let start = 0; start < n; start += 400) {
    const batch = db.batch();
    for (let i = start; i < Math.min(n, start + 400); i++) {
      batch.set(db.doc(`businesses/${bid}/products/p${String(i).padStart(4, "0")}`), {
        name: `Producto ${i}`,
        sku: `SKU${i}`,
        price: 100 + i,
        stock: 5,
        isActive: true,
        cost: 50,
      });
    }
    await batch.commit();
  }
}

test("sin indice: respaldo con tope de 200", { skip }, async () => {
  cache.clearServerCache();
  const bid = bizId();
  await seedProducts(bid, 250);
  const docs = await helpers.getCachedActiveProductDocs(bid);
  assert.equal(docs.length, 200);
  assert.ok(!docs.some((d) => d.id === "p0239"));
});

test("con indice: el producto 240 aparece y no se filtran costos", { skip }, async () => {
  cache.clearServerCache();
  idx.resetAssistantIndexCache();
  const bid = bizId();
  await seedProducts(bid, 250);
  await db.doc(`businesses/${bid}/products/p0001`).update({ isActive: false });
  await db.doc(`businesses/${bid}/services/s1`).set({ name: "Instalacion", priceType: "fixed", price: 300, isPublic: true });
  await db.doc(`businesses/${bid}/services/s2`).set({ name: "Oculto", isPublic: false });

  const r = await idx.seedBusinessIndex(bid);
  assert.equal(r.products, 250);

  const docs = await helpers.getCachedActiveProductDocs(bid);
  assert.equal(docs.length, 249); // p0001 inactivo
  const p240 = docs.find((d) => d.id === "p0239");
  assert.ok(p240, "debe ver el producto 240");
  assert.equal(p240.data.name, "Producto 239");
  assert.ok(!("cost" in p240.data));

  const services = await helpers.getCachedPublicServiceDocs(bid);
  assert.deepEqual(services.map((s) => s.id), ["s1"]);
  assert.equal(services[0].data.priceType, "fixed");
});

test("upsert y borrado de un item sin pisar a los demas", { skip }, async () => {
  cache.clearServerCache();
  idx.resetAssistantIndexCache();
  const bid = bizId();
  await seedProducts(bid, 5);
  await idx.seedBusinessIndex(bid);
  await Promise.all([
    idx.upsertIndexEntry(bid, "products", "nuevoA", idx.toIndexedProduct("nuevoA", { name: "A", price: 1 })),
    idx.upsertIndexEntry(bid, "products", "nuevoB", idx.toIndexedProduct("nuevoB", { name: "B", price: 2 })),
    idx.upsertIndexEntry(bid, "products", "id.con.puntos", idx.toIndexedProduct("id.con.puntos", { name: "C" })),
  ]);
  let all = await idx.readAssistantIndex(bid);
  assert.equal(all.products.length, 8);
  await idx.upsertIndexEntry(bid, "products", "nuevoA", null);
  all = await idx.readAssistantIndex(bid);
  assert.equal(all.products.length, 7);
  assert.ok(!all.products.some((p) => p.id === "nuevoA"));
});

test("trigger sin indice listo no crea chunks ni lee el catalogo", { skip }, async () => {
  idx.resetAssistantIndexCache();
  const bid = bizId();
  await seedProducts(bid, 3);
  await idx.syncIndexEntry(bid, "products", "p0000", idx.toIndexedProduct("p0000", { name: "Producto 0" }));
  assert.equal((await db.collection(`assistantIndex/${bid}/chunks`).get()).size, 0);
  const all = await idx.readAssistantIndex(bid);
  assert.equal(all.hasIndex, false);
});

test("fallo de upsert marca ready=false y el helper vuelve al respaldo", { skip }, async () => {
  cache.clearServerCache();
  idx.resetAssistantIndexCache();
  const bid = bizId();
  await seedProducts(bid, 250);
  await idx.seedBusinessIndex(bid);
  assert.equal((await helpers.getCachedActiveProductDocs(bid)).length, 250);

  // id vacio = ruta de campo invalida: la escritura falla
  await assert.rejects(() =>
    idx.syncIndexEntry(bid, "products", "", { id: "", name: "x", isActive: true })
  );
  assert.equal((await db.doc(`assistantIndex/${bid}`).get()).data().ready, false);

  cache.clearServerCache();
  const docs = await helpers.getCachedActiveProductDocs(bid);
  assert.equal(docs.length, 200); // respaldo con tope
});

test("backfill con 4 chunks: producto 240 visible y un resto en chunk ajeno se ignora", { skip }, async () => {
  cache.clearServerCache();
  idx.resetAssistantIndexCache();
  const bid = bizId();
  await seedProducts(bid, 250);
  const r = await idx.seedBusinessIndex(bid);
  assert.equal(r.chunkCount, 4);
  const home = idx.chunkOf("fantasma", 4);
  const wrong = (home + 1) % 4;
  await db.doc(`assistantIndex/${bid}/chunks/${wrong}`).update({
    "products.fantasma": { id: "fantasma", name: "Fantasma", isActive: true },
  });
  const docs = await helpers.getCachedActiveProductDocs(bid);
  assert.equal(docs.length, 250);
  assert.ok(docs.find((d) => d.id === "p0239"));
  assert.ok(!docs.find((d) => d.id === "fantasma"));
});

test("edicion durante el relleno queda reconciliada", { skip }, async () => {
  cache.clearServerCache();
  const bid = bizId();
  await seedProducts(bid, 10);
  const r = await idx.seedBusinessIndex(bid, {
    hooks: {
      afterRead: async () => {
        await db.doc(`businesses/${bid}/products/p0003`).update({ price: 9999 });
        await db.doc(`businesses/${bid}/products/p0004`).delete();
      },
    },
  });
  assert.ok(r.reconciled >= 2);
  const all = await idx.readAssistantIndex(bid);
  assert.equal(all.products.find((p) => p.id === "p0003").price, 9999);
  assert.ok(!all.products.some((p) => p.id === "p0004"));
});

test("la reconciliacion no pisa escrituras mas nuevas del trigger", { skip }, async () => {
  cache.clearServerCache();
  const bid = bizId();
  await seedProducts(bid, 10);
  const trig = async (id, data) => {
    await db.doc(`businesses/${bid}/products/${id}`).update(data);
    const d = (await db.doc(`businesses/${bid}/products/${id}`).get()).data();
    await idx.syncIndexEntry(bid, "products", id, idx.toIndexedProduct(id, d));
  };
  const r = await idx.seedBusinessIndex(bid, {
    hooks: {
      afterRead: async () => {
        await db.doc(`businesses/${bid}/products/p0003`).update({ price: 111 }); // P: v0 (trigger omitido, ready=false)
        await db.doc(`businesses/${bid}/products/p0004`).update({ price: 111 }); // Q
      },
      afterReconcileRead: async () => {
        await trig("p0003", { price: 222 }); // P: v1 por el trigger
        await db.doc(`businesses/${bid}/products/p0004`).delete(); // Q borrado por el trigger
        await idx.syncIndexEntry(bid, "products", "p0004", null);
      },
    },
  });
  assert.ok(r.reconciled >= 0);
  const all = await idx.readAssistantIndex(bid);
  assert.equal(all.products.find((p) => p.id === "p0003").price, 222);
  assert.ok(!all.products.some((p) => p.id === "p0004"));
});

test("el trigger usa meta fresca: chunkCount cambiado se respeta de inmediato", { skip }, async () => {
  const bid = bizId();
  await seedProducts(bid, 5);
  await idx.seedBusinessIndex(bid); // chunkCount 4
  await db.doc(`assistantIndex/${bid}`).update({ chunkCount: 7 });
  await idx.syncIndexEntry(bid, "products", "nuevoZ", idx.toIndexedProduct("nuevoZ", { name: "Z" }));
  const home = idx.chunkOf("nuevoZ", 7);
  const snap = await db.doc(`assistantIndex/${bid}/chunks/${home}`).get();
  assert.ok(snap.data().products.nuevoZ);
});

test("dry-run no escribe", { skip }, async () => {
  const bid = bizId();
  await seedProducts(bid, 3);
  const r = await idx.seedBusinessIndex(bid, { dryRun: true });
  assert.equal(r.products, 3);
  assert.equal((await db.doc(`assistantIndex/${bid}`).get()).exists, false);
});

test("si la reconciliacion falla despues de ready=true, el indice vuelve a ready=false y el error sube", { skip }, async () => {
  cache.clearServerCache();
  const bid = bizId();
  await seedProducts(bid, 5);
  await assert.rejects(
    () =>
      idx.seedBusinessIndex(bid, {
        hooks: {
          afterReconcileRead: async () => {
            throw new Error("reconciliacion rota");
          },
        },
      }),
    /reconciliacion rota/
  );
  const meta = (await db.doc(`assistantIndex/${bid}`).get()).data();
  assert.equal(meta.ready, false);
  assert.equal((await idx.readAssistantIndex(bid)).hasIndex, false);
});
