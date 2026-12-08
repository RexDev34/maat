import { FieldPath } from "firebase-admin/firestore";
import { db, FieldValue, paths } from "../shared/firestore";

/**
 * Indice compacto del catalogo para el asistente (AS-08).
 *
 * Almacenamiento (solo servidor, ver firestore.rules):
 *   assistantIndex/{bid}                -> { chunkCount, ready, seededAt }
 *   assistantIndex/{bid}/chunks/{n}     -> { products: { [id]: IndexedProduct }, services: { [id]: IndexedService } }
 *
 * Un item vive en el chunk fnv1a(id) % chunkCount. chunkCount se fija en el relleno
 * (seedBusinessIndex) segun el tamano real del catalogo (~500 KB por chunk, tope duro de
 * Firestore 1 MiB). Para crecerlo: volver a correr scripts/backfill-assistant-index.mjs
 * --business <id>, que recalcula chunkCount, reescribe los chunks y borra los sobrantes.
 * Estimacion medida: ~300-400 bytes por producto y ~200-300 por servicio, es decir ~1,300 productos
 * por chunk de 500 KB; con un solo chunk el limite de 1 MiB se alcanza cerca de 2,700.
 */

const CHUNK_TARGET_BYTES = 500_000;
const DESCRIPTION_MAX = 300;
const SERVICE_DESCRIPTION_MAX = 600;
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
        .slice(0, 20)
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

const readyCache = new Map<string, number>(); // bid -> chunkCount (solo positivos)

async function readMeta(bid: string): Promise<{ ready: boolean; chunkCount: number }> {
  const hit = readyCache.get(bid);
  if (hit) return { ready: true, chunkCount: hit };
  const snap = await metaRef(bid).get();
  const d = snap.exists ? snap.data() || {} : {};
  const chunkCount = typeof d.chunkCount === "number" && d.chunkCount >= 1 ? d.chunkCount : 1;
  if (d.ready === true) readyCache.set(bid, chunkCount);
  return { ready: d.ready === true, chunkCount };
}

/** Solo para pruebas: olvida el estado en memoria. */
export function resetAssistantIndexCache(): void {
  readyCache.clear();
}

export async function upsertIndexEntry(
  businessId: string,
  kind: IndexKind,
  id: string,
  entry: IndexedProduct | IndexedService | null
): Promise<void> {
  const { chunkCount } = await readMeta(businessId);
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
}

/**
 * Relleno de un negocio: lee productos y servicios por paginas de 500, calcula chunkCount y
 * reescribe los chunks completos. Con dryRun solo cuenta.
 */
export async function seedBusinessIndex(
  businessId: string,
  opts: { dryRun?: boolean; pageSize?: number } = {}
): Promise<SeedResult> {
  const pageSize = opts.pageSize ?? 500;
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

  const bytes = Buffer.byteLength(JSON.stringify({ products, services }));
  const chunkCount = Math.max(1, Math.ceil(bytes / CHUNK_TARGET_BYTES));
  const result = { products: products.length, services: services.length, chunkCount };
  if (opts.dryRun) return result;

  const chunks: Array<{ products: Record<string, IndexedProduct>; services: Record<string, IndexedService> }> =
    Array.from({ length: chunkCount }, () => ({ products: {}, services: {} }));
  for (const p of products) chunks[chunkOf(p.id, chunkCount)].products[p.id] = p;
  for (const s of services) chunks[chunkOf(s.id, chunkCount)].services[s.id] = s;

  // Primero los chunks, al final la bandera ready: un lector nunca ve un indice a medias.
  await Promise.all(chunks.map((c, n) => chunksRef(businessId).doc(String(n)).set(c)));
  const existing = await chunksRef(businessId).listDocuments();
  await Promise.all(
    existing.filter((r) => Number(r.id) >= chunkCount || Number.isNaN(Number(r.id))).map((r) => r.delete())
  );
  await metaRef(businessId).set({ chunkCount, ready: true, seededAt: FieldValue.serverTimestamp() });
  readyCache.set(businessId, chunkCount);
  return result;
}

/**
 * Punto de entrada de los disparadores: si el negocio aun no tiene indice listo lo rellena
 * completo (ya incluye el cambio que disparo el trigger); si no, actualiza solo ese item.
 */
export async function syncIndexEntry(
  businessId: string,
  kind: IndexKind,
  id: string,
  entry: IndexedProduct | IndexedService | null
): Promise<void> {
  const { ready } = await readMeta(businessId);
  if (!ready) {
    await seedBusinessIndex(businessId);
    return;
  }
  await upsertIndexEntry(businessId, kind, id, entry);
}

export async function readAssistantIndex(
  businessId: string
): Promise<{ products: IndexedProduct[]; services: IndexedService[]; hasIndex: boolean }> {
  const [meta, chunks] = await Promise.all([metaRef(businessId).get(), chunksRef(businessId).get()]);
  if (!meta.exists || meta.data()?.ready !== true || chunks.empty) {
    return { products: [], services: [], hasIndex: false };
  }
  const products: IndexedProduct[] = [];
  const services: IndexedService[] = [];
  for (const c of chunks.docs) {
    const d = c.data();
    if (d.products) products.push(...(Object.values(d.products) as IndexedProduct[]));
    if (d.services) services.push(...(Object.values(d.services) as IndexedService[]));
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
