import { FieldPath } from "firebase-admin/firestore";
import { logger } from "firebase-functions/v2";
import { db, FieldValue, paths } from "../shared/firestore";

/**
 * Indice compacto del catalogo para el asistente (AS-08).
 *
 * Almacenamiento (solo servidor, ver firestore.rules):
 *   assistantIndex/{bid}                -> { chunkCount, ready, seededAt }
 *   assistantIndex/{bid}/chunks/{n}     -> { products: { [id]: IndexedProduct }, services: { [id]: IndexedService } }
 *
 * Un item vive en el chunk fnv1a(id) % chunkCount. chunkCount se fija en el relleno
 * (seedBusinessIndex) = max(4, ceil(items / 800)). Los campos products/services de chunks tienen
 * fieldOverrides sin indices (firestore.indexes.json): Firestore topa 40,000 entradas de indice por
 * documento y sin la exencion cada producto aporta ~25-35. Para crecerlo: volver a correr
 * scripts/backfill-assistant-index.mjs --business <id> (recalcula chunkCount y reescribe todo).
 * Tamano medido: ~300-400 bytes por producto y ~200-300 por servicio; a 800 items por chunk quedan
 * ~300 KB por chunk, lejos de 1 MiB. Crecer = volver a correr el relleno del negocio.
 */

const ITEMS_PER_CHUNK = 800;
const MIN_CHUNKS = 4;
const DESCRIPTION_MAX = 300;
const SERVICE_DESCRIPTION_MAX = 600;
/** Valores por atributo de lista (p. ej. modelos compatibles de una funda). */
const ATTRIBUTE_LIST_MAX = 100;
const SENSITIVE_ATTR = ["cost", "costo", "supplier", "proveedor", "margin", "margen"];

export interface IndexedProduct {
  id: string;
  name: string;
  sku?: string | null;
  category?: string | null;
  price?: number | null;
  stock?: number | null;
  isActive: boolean;
  warrantyDays?: number | null;
  warranty?: string | null;
  attributes?: Record<string, unknown> | null;
  // Agregados sobre la interfaz base: los lee el motor (busqueda por texto, imagen, resumen publico).
  description?: string | null;
  categoryId?: string | null;
  imageUrl?: string | null;
}

export interface IndexedService {
  id: string;
  name: string;
  description?: string | null;
  category?: string | null;
  price?: number | null;
  priceMax?: number | null;
  priceType?: string | null;
  duration?: string | null;
  isPublic: boolean;
  isActive: boolean;
  // Agregados: los lee el motor (garantia, vigencia) y sanitizePublicService.
  durationMin?: number | null;
  estimatedDeliveryTime?: string | null;
  isPromo?: boolean;
  warranty?: string | null;
  warrantyDays?: number | null;
  expiresAt?: number | null; // epoch ms
}

export type IndexKind = "products" | "services";

function str(v: unknown, max?: number): string | undefined {
  if (typeof v !== "string") return undefined;
  const t = v.trim();
  if (!t) return undefined;
  return max ? t.slice(0, max) : t;
}

function num(v: unknown): number | undefined {
  return typeof v === "number" && Number.isFinite(v) ? v : undefined;
}

function compact<T extends Record<string, unknown>>(obj: T): T {
  for (const k of Object.keys(obj)) if (obj[k] === undefined) delete obj[k];
  return obj;
}

function safeAttributes(raw: unknown): Record<string, unknown> | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const lower = k.toLowerCase();
    if (SENSITIVE_ATTR.some((s) => lower.includes(s))) continue;
    if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") {
      out[k] = typeof v === "string" ? v.slice(0, 200) : v;
    } else if (Array.isArray(v)) {
      const items = v
        .filter((i) => typeof i === "string" || typeof i === "number")
        .slice(0, ATTRIBUTE_LIST_MAX)
        .map((i) => (typeof i === "string" ? i.slice(0, 100) : i));
      if (items.length) out[k] = items;
    }
  }
  return Object.keys(out).length ? out : undefined;
}

function toMillis(v: unknown): number | undefined {
  if (!v) return undefined;
  const raw = v as { toDate?: () => Date };
  const d = typeof raw === "object" && typeof raw.toDate === "function" ? raw.toDate() : new Date(v as string | number);
  const ms = d.getTime();
  return Number.isNaN(ms) ? undefined : ms;
}

export function toIndexedProduct(id: string, data: Record<string, unknown>): IndexedProduct | null {
  const name = str(data?.name);
  if (!id || !name) return null;
  const imageUrls = Array.isArray(data.imageUrls) ? data.imageUrls : [];
  return compact({
    id,
    name,
    sku: str(data.sku),
    category: str(data.category),
    categoryId: str(data.categoryId),
    price: num(data.price),
    stock: num(data.stock),
    isActive: data.isActive !== false,
    warrantyDays: num(data.warrantyDays),
    warranty: str(data.warranty),
    attributes: safeAttributes(data.attributes),
    description: str(data.description, DESCRIPTION_MAX),
    imageUrl: str(data.imageUrl) ?? str(imageUrls[0]),
  }) as IndexedProduct;
}

export function toIndexedService(id: string, data: Record<string, unknown>): IndexedService | null {
  const name = str(data?.name);
  if (!id || !name) return null;
  return compact({
    id,
    name,
    description: str(data.description, SERVICE_DESCRIPTION_MAX),
    category: str(data.category),
    price: num(data.price),
    priceMax: num(data.priceMax),
    priceType: str(data.priceType),
    duration: str(data.duration) ?? (typeof data.duration === "number" ? String(data.duration) : undefined),
    durationMin: num(data.durationMin),
    estimatedDeliveryTime: str(data.estimatedDeliveryTime),
    isPromo: data.isPromo === true ? true : undefined,
    warranty: str(data.warranty),
    warrantyDays: num(data.warrantyDays),
    expiresAt: toMillis(data.expiresAt),
    isPublic: data.isPublic !== false,
    isActive: data.isActive !== false,
  }) as IndexedService;
}

/** FNV-1a de 32 bits; estable entre procesos y versiones. */
export function chunkOf(id: string, chunkCount: number): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return chunkCount > 1 ? h % chunkCount : 0;
}

const metaRef = (bid: string) => db.collection("assistantIndex").doc(bid);
const chunksRef = (bid: string) => metaRef(bid).collection("chunks");

/** Lectura fresca (sin cache): los escritores deben ver ready/chunkCount actuales. */
async function readMeta(bid: string): Promise<{ ready: boolean; chunkCount: number }> {
  const snap = await metaRef(bid).get();
  const d = snap.exists ? snap.data() || {} : {};
  const chunkCount = typeof d.chunkCount === "number" && d.chunkCount >= 1 ? d.chunkCount : 1;
  return { ready: d.ready === true, chunkCount };
}

/** Compatibilidad con pruebas: ya no hay estado en memoria. */
export function resetAssistantIndexCache(): void {}

export function stableSerialize(value: unknown): string {
  if (value === null || value === undefined) return "null";
  if (typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableSerialize).join(",")}]`;
  const o = value as Record<string, unknown>;
  return `{${Object.keys(o).sort().map((k) => `${JSON.stringify(k)}:${stableSerialize(o[k])}`).join(",")}}`;
}

/** Un item solo vale en su chunk de origen (descarta restos de un chunkCount anterior). */
export function isInHomeChunk(id: string, chunkDocId: string, chunkCount: number): boolean {
  return chunkOf(id, chunkCount) === Number(chunkDocId);
}

/** Marca el indice como no confiable: los lectores usan la consulta de respaldo hasta el relleno. */
export async function markIndexNotReady(businessId: string): Promise<void> {
  await metaRef(businessId).set({ ready: false, staleAt: FieldValue.serverTimestamp() }, { merge: true });
}

export async function upsertIndexEntry(
  businessId: string,
  kind: IndexKind,
  id: string,
  entry: IndexedProduct | IndexedService | null,
  knownChunkCount?: number
): Promise<void> {
  const chunkCount = knownChunkCount ?? (await readMeta(businessId)).chunkCount;
  const ref = chunksRef(businessId).doc(String(chunkOf(id, chunkCount)));
  // update con FieldPath: reemplaza solo ese item, no pisa a los demas del chunk y acepta
  // cualquier id (incluso con puntos). Si el chunk aun no existe se crea y se reintenta.
  const path = new FieldPath(kind, id);
  const value = entry ?? FieldValue.delete();
  try {
    await ref.update(path, value);
  } catch (err: any) {
    if (err?.code !== 5 && !/NOT_FOUND/.test(String(err))) throw err;
    await ref.set({}, { merge: true });
    await ref.update(path, value);
  }
}

export interface SeedResult {
  products: number;
  services: number;
  chunkCount: number;
  reconciled?: number;
}

async function readCatalog(businessId: string, pageSize: number) {
  const products: IndexedProduct[] = [];
  const services: IndexedService[] = [];
  const readAll = async (
    col: FirebaseFirestore.CollectionReference,
    sink: (id: string, data: Record<string, unknown>) => void
  ) => {
    let last: FirebaseFirestore.QueryDocumentSnapshot | undefined;
    for (;;) {
      let q = col.orderBy(FieldPath.documentId()).limit(pageSize);
      if (last) q = q.startAfter(last);
      const snap = await q.get();
      for (const d of snap.docs) sink(d.id, d.data());
      if (snap.size < pageSize) break;
      last = snap.docs[snap.docs.length - 1];
    }
  };
  await readAll(paths.products(businessId), (id, data) => {
    const e = toIndexedProduct(id, data);
    if (e) products.push(e);
  });
  await readAll(paths.services(businessId), (id, data) => {
    const e = toIndexedService(id, data);
    if (e) services.push(e);
  });
  return { products, services };
}

/**
 * Relleno de un negocio: lee productos y servicios por paginas de 500, calcula chunkCount
 * (max(4, ceil(items / 800))) y reescribe todo. Con dryRun solo cuenta.
 * Orden: ready=false -> borra chunks -> escribe chunks -> ready=true -> reconciliacion.
 * La reconciliacion relee el catalogo y corrige lo que cambio durante el relleno, por lo que
 * es seguro correrlo con trafico en vivo. `hooks.afterRead` es una costura para pruebas.
 */
export async function seedBusinessIndex(
  businessId: string,
  opts: { dryRun?: boolean; pageSize?: number; hooks?: { afterRead?: () => Promise<void>; afterReconcileRead?: () => Promise<void> } } = {}
): Promise<SeedResult> {
  const pageSize = opts.pageSize ?? 500;
  if (!opts.dryRun) await markIndexNotReady(businessId);
  const { products, services } = await readCatalog(businessId, pageSize);

  const chunkCount = Math.max(MIN_CHUNKS, Math.ceil((products.length + services.length) / ITEMS_PER_CHUNK));
  const result: SeedResult = { products: products.length, services: services.length, chunkCount };
  if (opts.dryRun) return result;
  await opts.hooks?.afterRead?.();

  const chunks: Array<{ products: Record<string, IndexedProduct>; services: Record<string, IndexedService> }> =
    Array.from({ length: chunkCount }, () => ({ products: {}, services: {} }));
  for (const p of products) chunks[chunkOf(p.id, chunkCount)].products[p.id] = p;
  for (const s of services) chunks[chunkOf(s.id, chunkCount)].services[s.id] = s;

  const existing = await chunksRef(businessId).listDocuments();
  await Promise.all(existing.map((r) => r.delete()));
  await Promise.all(chunks.map((c, n) => chunksRef(businessId).doc(String(n)).set(c, { merge: true })));
  await metaRef(businessId).set({ chunkCount, ready: true, seededAt: FieldValue.serverTimestamp() }, { merge: true });

  try {
    result.reconciled = await reconcileIndex(businessId, chunkCount, pageSize, opts.hooks?.afterReconcileRead);
  } catch (err) {
    // ready=true ya se escribio: si la reconciliacion falla, el indice puede tener datos viejos.
    await markIndexNotReady(businessId);
    throw err;
  }
  if (result.reconciled) logger.info("assistantIndex: reconciliado", { businessId, reconciled: result.reconciled });
  return result;
}

/**
 * Relee el catalogo y detecta candidatos (entradas que difieren del indice o sobran en el). La
 * comparacion en bloque solo propone candidatos: cada uno se decide en una transaccion que lee el
 * documento fuente y su chunk de origen, asi nunca pisa una escritura mas nueva de un trigger.
 */
async function reconcileIndex(
  businessId: string,
  chunkCount: number,
  pageSize: number,
  afterRead?: () => Promise<void>
): Promise<number> {
  const [{ products, services }, chunks] = await Promise.all([
    readCatalog(businessId, pageSize),
    chunksRef(businessId).get(),
  ]);
  const have = { products: new Map<string, unknown>(), services: new Map<string, unknown>() };
  for (const c of chunks.docs) {
    for (const kind of ["products", "services"] as const) {
      for (const [id, e] of Object.entries(c.data()[kind] || {})) {
        if (isInHomeChunk(id, c.id, chunkCount)) have[kind].set(id, e);
      }
    }
  }
  const candidates: Array<[IndexKind, string]> = [];
  for (const [kind, list] of [["products", products], ["services", services]] as const) {
    const seen = new Set<string>();
    for (const e of list as Array<IndexedProduct | IndexedService>) {
      seen.add(e.id);
      if (stableSerialize(have[kind].get(e.id)) !== stableSerialize(e)) candidates.push([kind, e.id]);
    }
    for (const id of have[kind].keys()) if (!seen.has(id)) candidates.push([kind, id]);
  }
  await afterRead?.();

  let n = 0;
  for (const [kind, id] of candidates) {
    const srcRef = (kind === "products" ? paths.products(businessId) : paths.services(businessId)).doc(id);
    const chunkRef = chunksRef(businessId).doc(String(chunkOf(id, chunkCount)));
    const changed = await db.runTransaction(async (tx) => {
      const [src, chunk] = await Promise.all([tx.get(srcRef), tx.get(chunkRef)]);
      const fresh = src.exists
        ? kind === "products"
          ? toIndexedProduct(id, src.data() || {})
          : toIndexedService(id, src.data() || {})
        : null;
      const current = chunk.exists ? (chunk.data()?.[kind] || {})[id] : undefined;
      if (stableSerialize(current ?? null) === stableSerialize(fresh)) return false;
      if (!chunk.exists) {
        if (!fresh) return false;
        tx.set(chunkRef, { [kind]: { [id]: fresh } }, { merge: true });
      } else {
        tx.update(chunkRef, new FieldPath(kind, id), fresh ?? FieldValue.delete());
      }
      return true;
    });
    if (changed) n++;
  }
  return n;
}

/**
 * Punto de entrada de los disparadores. Si el indice no esta listo no hace nada (respaldo +
 * script de relleno). Si la escritura falla marca ready=false para que nadie lea datos viejos
 * y relanza el error. Nunca lee el catalogo completo.
 */
export async function syncIndexEntry(
  businessId: string,
  kind: IndexKind,
  id: string,
  entry: IndexedProduct | IndexedService | null
): Promise<void> {
  const { ready, chunkCount } = await readMeta(businessId);
  if (!ready) return;
  try {
    await upsertIndexEntry(businessId, kind, id, entry, chunkCount);
  } catch (err) {
    logger.error("assistantIndex: fallo de escritura, indice marcado no listo", {
      businessId,
      kind,
      id,
      err: String(err),
    });
    await markIndexNotReady(businessId).catch((e) =>
      logger.error("assistantIndex: no se pudo marcar ready=false", { businessId, err: String(e) })
    );
    throw err;
  }
}

export async function readAssistantIndex(
  businessId: string
): Promise<{ products: IndexedProduct[]; services: IndexedService[]; hasIndex: boolean }> {
  const [meta, chunks] = await Promise.all([metaRef(businessId).get(), chunksRef(businessId).get()]);
  const m = meta.exists ? meta.data() || {} : {};
  if (m.ready !== true || chunks.empty) return { products: [], services: [], hasIndex: false };
  const chunkCount = typeof m.chunkCount === "number" && m.chunkCount >= 1 ? m.chunkCount : 1;
  const products: IndexedProduct[] = [];
  const services: IndexedService[] = [];
  for (const c of chunks.docs) {
    const d = c.data();
    // Solo se acepta un item en su chunk de origen: descarta restos de un chunkCount anterior.
    for (const [id, e] of Object.entries(d.products || {})) {
      if (isInHomeChunk(id, c.id, chunkCount)) products.push(e as IndexedProduct);
    }
    for (const [id, e] of Object.entries(d.services || {})) {
      if (isInHomeChunk(id, c.id, chunkCount)) services.push(e as IndexedService);
    }
  }
  return { products, services, hasIndex: true };
}

/** Forma que esperan los helpers de catalogo: {id, data} sin nulos ni el id duplicado. */
export function indexedToDoc(e: IndexedProduct | IndexedService): { id: string; data: Record<string, any> } {
  const { id, ...rest } = e;
  const data: Record<string, any> = {};
  for (const [k, v] of Object.entries(rest)) if (v !== null && v !== undefined) data[k] = v;
  return { id, data };
}
