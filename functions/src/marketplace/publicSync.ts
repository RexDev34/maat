import { onDocumentWritten } from "firebase-functions/v2/firestore";
import { limitsOf } from "../plans/tenant";
import { db, FieldValue } from "../shared/firestore";
import { getServerCached, invalidateServerCache } from "../shared/cache";
import {
  syncIndexEntry,
  toIndexedProduct,
  toIndexedService,
} from "../business-tools/assistantIndex";
import { logger } from "firebase-functions/v2";

const BIZ_META_TTL_MS = 5 * 60_000;

async function getCachedBusinessData(businessId: string): Promise<Record<string, any>> {
  try {
    return await getServerCached(
      `biz_meta:${businessId}`,
      async () => {
        const snap = await db.collection("businesses").doc(businessId).get();
        return snap.exists ? snap.data() || {} : {};
      },
      BIZ_META_TTL_MS
    );
  } catch {
    return {};
  }
}

function stableSerialize(value: unknown): string {
  if (value === null || value === undefined) return "null";
  if (typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableSerialize(item)).join(",")}]`;
  }
  const keys = Object.keys(value as Record<string, unknown>).sort();
  return `{${keys
    .map((k) => `${JSON.stringify(k)}:${stableSerialize((value as Record<string, unknown>)[k])}`)
    .join(",")}}`;
}

const SENSITIVE_ATTR_SUBSTRINGS = [
  "cost",
  "costo",
  "supplier",
  "proveedor",
  "margin",
  "margen",
  "wholesale",
  "mayoreo",
  "purchase",
  "compra",
  "internal",
  "interno",
];

function slugify(input: string, fallbackId: string): string {
  const base = (input || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
  return base.length >= 2 ? base : `negocio-${fallbackId.slice(0, 6).toLowerCase()}`;
}

function buildSearchTokens(parts: Array<string | undefined | null>): string[] {
  const set = new Set<string>();
  for (const part of parts) {
    if (!part) continue;
    const words = part
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length >= 2);
    for (const w of words) set.add(w);
  }
  return Array.from(set).slice(0, 40);
}

function toCentavos(value: any): number {
  const n = Number(value || 0);
  if (isNaN(n) || n <= 0) return 0;
  return Math.round(n * 100);
}

async function releaseOwnedSlug(slug: string, businessId: string): Promise<void> {
  if (!slug) return;
  const profileRef = db.collection("publicProfiles").doc(slug);
  await db.runTransaction(async (tx) => {
    const profileSnap = await tx.get(profileRef);
    // NEVER delete another tenant's public storefront
    if (!profileSnap.exists || profileSnap.data()?.businessId !== businessId) {
      return;
    }
    tx.delete(profileRef);
  });
}

async function deleteAllBusinessPublicProfiles(
  businessId: string,
  keepSlug?: string
): Promise<void> {
  const snap = await db
    .collection("publicProfiles")
    .where("businessId", "==", businessId)
    .get();
  if (snap.empty) return;
  const batch = db.batch();
  let deleted = 0;
  for (const docSnap of snap.docs) {
    if (keepSlug && docSnap.id === keepSlug) continue;
    batch.delete(docSnap.ref);
    deleted++;
  }
  if (deleted > 0) {
    await batch.commit();
  }
}

function sanitizePublicAttributes(rawAttributes: unknown): Record<string, any> {
  const safeAttributes: Record<string, any> = {};
  if (rawAttributes && typeof rawAttributes === "object") {
    for (const [k, v] of Object.entries(rawAttributes)) {
      const lowerKey = k.toLowerCase();
      if (SENSITIVE_ATTR_SUBSTRINGS.some((sub) => lowerKey.includes(sub))) continue;
      safeAttributes[k] = v;
    }
  }
  return safeAttributes;
}

function extractProductImages(data: Record<string, any>): string[] {
  const images: string[] = [];
  if (Array.isArray(data.imageUrls)) {
    for (const u of data.imageUrls) if (typeof u === "string" && u) images.push(u);
  } else if (typeof data.imageUrl === "string" && data.imageUrl) {
    images.push(data.imageUrl);
  }
  return images;
}

const ORDERED_DAYS = ["lun", "mar", "mie", "jue", "vie", "sab", "dom"] as const;
type DayKey = (typeof ORDERED_DAYS)[number];

const DAY_LABELS_ES: Record<DayKey, string> = {
  lun: "Lun",
  mar: "Mar",
  mie: "Mié",
  jue: "Jue",
  vie: "Vie",
  sab: "Sáb",
  dom: "Dom",
};

const WEEKDAY_TO_KEY: Record<string, DayKey> = {
  sun: "dom",
  mon: "lun",
  tue: "mar",
  wed: "mie",
  thu: "jue",
  fri: "vie",
  sat: "sab",
};

const DAY_ALIASES: Record<DayKey, string[]> = {
  lun: ["lun", "mon", "monday", "lunes"],
  mar: ["mar", "tue", "tuesday", "martes"],
  mie: ["mie", "wed", "wednesday", "miercoles", "miércoles"],
  jue: ["jue", "thu", "thursday", "jueves"],
  vie: ["vie", "fri", "friday", "viernes"],
  sab: ["sab", "sat", "saturday", "sabado", "sábado"],
  dom: ["dom", "sun", "sunday", "domingo"],
};

function parseMinutes(raw: unknown): number | null {
  if (typeof raw !== "string") return null;
  const match = raw.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (!Number.isInteger(h) || !Number.isInteger(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    return null;
  }
  return h * 60 + m;
}

function getDayEntry(
  rawHours: Record<string, any>,
  dayKey: DayKey
): Record<string, any> | undefined {
  if (rawHours[dayKey] && typeof rawHours[dayKey] === "object") return rawHours[dayKey];
  const lower = new Map<string, any>();
  for (const [k, v] of Object.entries(rawHours)) {
    if (v && typeof v === "object") lower.set(k.toLowerCase(), v);
  }
  for (const alias of DAY_ALIASES[dayKey]) {
    if (lower.has(alias)) return lower.get(alias);
  }
  return undefined;
}

function sanitizePublicHours(
  rawHours: unknown
): Record<DayKey, { open: string; close: string; closed: boolean }> | null {
  if (!rawHours || typeof rawHours !== "object" || Object.keys(rawHours as object).length === 0) {
    return null;
  }
  const map = rawHours as Record<string, any>;
  const out = {} as Record<DayKey, { open: string; close: string; closed: boolean }>;
  for (const key of ORDERED_DAYS) {
    const entry = getDayEntry(map, key);
    const openMin = parseMinutes(entry?.open);
    const closeMin = parseMinutes(entry?.close);
    const isClosed =
      !entry ||
      entry.closed === true ||
      entry.isOpen === false ||
      openMin === null ||
      closeMin === null;

    out[key] = isClosed
      ? { open: "", close: "", closed: true }
      : {
          open: String(entry.open).trim(),
          close: String(entry.close).trim(),
          closed: false,
        };
  }
  return out;
}

function computeIsOpenNow(
  hours: Record<DayKey, { open: string; close: string; closed: boolean }> | null,
  timeZone: string | null,
  fallbackOpen: boolean
): boolean {
  if (!hours) return fallbackOpen;

  const now = new Date();
  let dayKey: DayKey = (["dom", "lun", "mar", "mie", "jue", "vie", "sab"] as DayKey[])[
    now.getUTCDay()
  ];
  let nowMin = now.getUTCHours() * 60 + now.getUTCMinutes();

  if (timeZone) {
    try {
      const parts = new Intl.DateTimeFormat("en-US", {
        timeZone,
        weekday: "short",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      }).formatToParts(now);
      const wd = parts.find((p) => p.type === "weekday")?.value?.toLowerCase().slice(0, 3) || "";
      const hh = Number(parts.find((p) => p.type === "hour")?.value);
      const mm = Number(parts.find((p) => p.type === "minute")?.value);
      if (WEEKDAY_TO_KEY[wd] && Number.isFinite(hh) && Number.isFinite(mm)) {
        dayKey = WEEKDAY_TO_KEY[wd];
        nowMin = (hh % 24) * 60 + mm;
      }
    } catch {
      // Fallback to UTC if invalid timezone
    }
  }

  const prevIdx = (ORDERED_DAYS.indexOf(dayKey) + 6) % 7;
  const prevEntry = hours[ORDERED_DAYS[prevIdx]];
  if (prevEntry && !prevEntry.closed) {
    const pOpen = parseMinutes(prevEntry.open);
    const pClose = parseMinutes(prevEntry.close);
    if (pOpen !== null && pClose !== null && pClose < pOpen && nowMin < pClose) {
      return true;
    }
  }

  const today = hours[dayKey];
  if (!today || today.closed) return false;
  const openMin = parseMinutes(today.open);
  const closeMin = parseMinutes(today.close);
  if (openMin === null || closeMin === null) return false;
  if (openMin === closeMin) return true;
  if (openMin < closeMin) return nowMin >= openMin && nowMin < closeMin;
  return nowMin >= openMin;
}

function formatHoursSummary(
  hours: Record<DayKey, { open: string; close: string; closed: boolean }> | null
): string | null {
  if (!hours) return null;
  const parts: string[] = [];
  let i = 0;
  while (i < ORDERED_DAYS.length) {
    const startKey = ORDERED_DAYS[i];
    const startVal = hours[startKey];
    const sig = startVal.closed ? "CLOSED" : `${startVal.open}-${startVal.close}`;
    let j = i;
    while (j + 1 < ORDERED_DAYS.length) {
      const nextVal = hours[ORDERED_DAYS[j + 1]];
      const nextSig = nextVal.closed ? "CLOSED" : `${nextVal.open}-${nextVal.close}`;
      if (nextSig !== sig) break;
      j++;
    }
    const span =
      i === j
        ? DAY_LABELS_ES[startKey]
        : `${DAY_LABELS_ES[startKey]}-${DAY_LABELS_ES[ORDERED_DAYS[j]]}`;
    parts.push(`${span}: ${startVal.closed ? "Cerrado" : `${startVal.open}-${startVal.close}`}`);
    i = j + 1;
  }
  return parts.join(" · ");
}

function extractPublicBusinessFields(after: Record<string, any>, businessId: string) {
  const name = String(after.name || "Negocio MAAT").trim();
  const requestedSlug = after.slug
    ? slugify(String(after.slug), businessId)
    : slugify(name, businessId);
  const nicheId = String(after.nicheId || after.businessTypeId || "celulares");
  const businessTypeName = String(after.businessTypeName || after.nicheName || "Comercio Local");
  const city = String(after.city || "");
  const state = String(after.state || "");
  const country = String(after.country || "MX");
  const address = String(after.address || "");
  const description = String(after.description || "");
  const logo = after.logoUrl || after.logo || null;
  const banner = after.bannerUrl || after.banner || null;
  const phone = after.phone || null;
  const whatsapp = after.whatsapp || after.phone || null;
  const currency = String(after.currency || "MXN");
  const lat = typeof after.lat === "number" ? after.lat : after.location?.lat ?? null;
  const lng = typeof after.lng === "number" ? after.lng : after.location?.lng ?? null;
  const ratingAverage = typeof after.ratingAverage === "number" ? after.ratingAverage : 5.0;
  const ratingCount =
    typeof after.ratingCount === "number"
      ? after.ratingCount
      : typeof after.reviewCount === "number"
      ? after.reviewCount
      : 0;
  const timeZone =
    typeof after.timeZone === "string" && after.timeZone.trim()
      ? after.timeZone.trim()
      : null;
  const hours = sanitizePublicHours(after.hours);
  const isOpenNow = computeIsOpenNow(hours, timeZone, after.isOpenNow !== false);
  const businessHours = after.businessHours || formatHoursSummary(hours) || null;
  const chatEnabled = after.chatEnabled !== false;
  const aiEnabled = after.aiEnabled !== false;
  const tags = Array.isArray(after.tags) ? after.tags : [];
  // Plan (lo replica el servidor en cada sucursal): marca "Hecho con MAAT" y nivel de marketplace.
  const planLimits = limitsOf(after);
  const brandingWatermark = planLimits.brandingWatermark;
  const marketplaceLevel = planLimits.marketplace;

  return {
    name,
    requestedSlug,
    nicheId,
    businessTypeName,
    city,
    state,
    country,
    address,
    description,
    logo,
    banner,
    phone,
    whatsapp,
    currency,
    lat,
    lng,
    ratingAverage,
    ratingCount,
    timeZone,
    isOpenNow,
    hours,
    businessHours,
    chatEnabled,
    aiEnabled,
    tags,
    brandingWatermark,
    marketplaceLevel,
  };
}

function buildPublicProductProjection(data: Record<string, any>) {
  const safeAttributes = sanitizePublicAttributes(data.attributes);
  const images = extractProductImages(data);
  const priceCentavos = toCentavos(data.price);
  const stock = Number(data.stock || 0);
  return {
    name: String(data.name || ""),
    description: String(data.description || ""),
    brand: String(safeAttributes.marca || data.category || ""),
    category: String(data.category || ""),
    sku: String(data.sku || ""),
    attributes: safeAttributes,
    priceMin: priceCentavos,
    priceMax: data.priceMax ? toCentavos(data.priceMax) : null,
    pricePesos: Number(data.price || 0),
    available: stock > 0,
    images,
    rating: Number(data.rating || 4.9),
    ratingCount: Number(data.ratingCount || 0),
  };
}

function buildPublicServiceProjection(data: Record<string, any>) {
  return {
    name: String(data.name || ""),
    description: String(data.description || ""),
    priceType: String(data.priceType || "fixed"),
    price: toCentavos(data.price),
    priceMax: data.priceMax ? toCentavos(data.priceMax) : null,
    pricePesos: Number(data.price || 0),
    durationMin: Number(data.durationMin || 60),
    imageUrl: data.imageUrl || null,
    rating: Number(data.rating || 4.9),
    ratingCount: Number(data.ratingCount || 0),
  };
}

/**
 * Synchronizes businesses/{businessId} to canonical publicProfiles/{slug}
 * with strict transactional slug ownership checks.
 */
export const onBusinessWritten = onDocumentWritten(
  {
    document: "businesses/{businessId}",
    region: "us-central1",
  },
  async (event) => {
    const businessId = event.params.businessId;
    const before = event.data?.before?.data();
    const after = event.data?.after?.data();

    invalidateServerCache(`biz_meta:${businessId}`);
    invalidateServerCache(`biz_auth_meta:${businessId}`);
    invalidateServerCache("slug_to_biz:");

    const oldSlug = before?.slug
      ? slugify(String(before.slug), businessId)
      : before?.name
      ? slugify(String(before.name), businessId)
      : null;

    // Handle deletion or hiding from marketplace safely (only releasing profiles owned by businessId)
    if (!after || after.isPublic === false) {
      if (oldSlug) {
        await releaseOwnedSlug(oldSlug, businessId);
      }
      await deleteAllBusinessPublicProfiles(businessId);
      return;
    }

    const afterFields = extractPublicBusinessFields(after, businessId);

    // Diff-guard: skip publicProfiles write when only private billing/settings changed
    if (before && before.isPublic !== false) {
      const beforeFields = extractPublicBusinessFields(before, businessId);
      if (stableSerialize(beforeFields) === stableSerialize(afterFields)) {
        return;
      }
    }

    const {
      name,
      requestedSlug,
      nicheId,
      businessTypeName,
      city,
      state,
      country,
      address,
      description,
      logo,
      banner,
      phone,
      whatsapp,
      currency,
      lat,
      lng,
      ratingAverage,
      ratingCount,
      timeZone,
      isOpenNow,
      hours,
      businessHours,
      chatEnabled,
      aiEnabled,
      tags,
    } = afterFields;

    const nameTokens = buildSearchTokens([
      name,
      city,
      state,
      nicheId,
      businessTypeName,
      description,
      ...tags,
    ]);

    // Atomically claim requestedSlug or fall back to a unique suffixed slug if owned by another business
    const fallbackSlug = `${requestedSlug.slice(0, 56)}-${businessId.slice(0, 6).toLowerCase()}`;

    const resolvedSlug = await db.runTransaction(async (tx) => {
      const requestedRef = db.collection("publicProfiles").doc(requestedSlug);
      const requestedSnap = await tx.get(requestedRef);

      let finalSlug = requestedSlug;
      if (requestedSnap.exists && requestedSnap.data()?.businessId !== businessId) {
        finalSlug = fallbackSlug;
      }

      tx.set(
        db.collection("publicProfiles").doc(finalSlug),
        {
          businessId,
          slug: finalSlug,
          name,
          nicheId,
          businessTypeName,
          description,
          address,
          city,
          state,
          country,
          whatsapp,
          phone,
          timeZone,
          hours,
          businessHours,
          isOpenNow,
          logo,
          banner,
          currency,
          chatEnabled,
          aiEnabled,
          lat,
          lng,
          ratingAverage,
          ratingCount,
          nameTokens,
          brandingWatermark: afterFields.brandingWatermark,
          marketplaceLevel: afterFields.marketplaceLevel,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

      return finalSlug;
    });

    // Clean up any previous slug ONLY if it belonged to this businessId and changed
    if (oldSlug && oldSlug !== resolvedSlug) {
      await releaseOwnedSlug(oldSlug, businessId);
      await deleteAllBusinessPublicProfiles(businessId, resolvedSlug);
    }
  }
);

/**
 * Synchronizes businesses/{businessId}/products/{productId} to sanitized
 * publicCatalog/{businessId}/items/{productId} (NO cost, supplier, or margin exposed).
 */
export const onProductWritten = onDocumentWritten(
  {
    document: "businesses/{businessId}/products/{productId}",
    region: "us-central1",
  },
  async (event) => {
    const { businessId, productId } = event.params;
    const before = event.data?.before?.data();
    const after = event.data?.after?.data();

    invalidateServerCache(`biz_products:${businessId}`);

    // Indice del asistente (AS-08). Un fallo aqui nunca debe romper la sincronizacion publica.
    try {
      const entry = after ? toIndexedProduct(productId, after) : null;
      const prev = before ? toIndexedProduct(productId, before) : null;
      if (stableSerialize(entry) !== stableSerialize(prev)) {
        await syncIndexEntry(businessId, "products", productId, entry);
      }
    } catch (err) {
      logger.error("assistantIndex: fallo al sincronizar producto", { businessId, productId, err: String(err) });
    }

    const publicRef = db
      .collection("publicCatalog")
      .doc(businessId)
      .collection("items")
      .doc(productId);

    if (!after || after.isActive === false) {
      await publicRef.delete().catch(() => {});
      return;
    }

    const projection = buildPublicProductProjection(after);

    // Diff-guard: skip publicCatalog write + business read when e.g. POS decrements stock (10 -> 9)
    // or edits private cost/supplier/minStockAlert without changing public fields.
    if (before && before.isActive !== false) {
      const beforeProjection = buildPublicProductProjection(before);
      if (stableSerialize(beforeProjection) === stableSerialize(projection)) {
        return;
      }
    }

    const b = await getCachedBusinessData(businessId);
    const businessName = String(b.name || "");
    const businessSlug = b.slug
      ? slugify(String(b.slug), businessId)
      : businessName
      ? slugify(businessName, businessId)
      : "";
    const currency = String(b.currency || "MXN");

    await publicRef.set(
      {
        id: productId,
        ...projection,
        currency,
        businessId,
        businessName,
        businessSlug,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
  }
);

/**
 * Synchronizes businesses/{businessId}/services/{serviceId} to
 * publicCatalog/{businessId}/services/{serviceId}.
 */
export const onServiceWritten = onDocumentWritten(
  {
    document: "businesses/{businessId}/services/{serviceId}",
    region: "us-central1",
  },
  async (event) => {
    const { businessId, serviceId } = event.params;
    const before = event.data?.before?.data();
    const after = event.data?.after?.data();

    invalidateServerCache(`biz_services:${businessId}`);

    // Indice del asistente (AS-08). Un fallo aqui nunca debe romper la sincronizacion publica.
    try {
      const entry = after ? toIndexedService(serviceId, after) : null;
      const prev = before ? toIndexedService(serviceId, before) : null;
      if (stableSerialize(entry) !== stableSerialize(prev)) {
        await syncIndexEntry(businessId, "services", serviceId, entry);
      }
    } catch (err) {
      logger.error("assistantIndex: fallo al sincronizar servicio", { businessId, serviceId, err: String(err) });
    }

    const publicRef = db
      .collection("publicCatalog")
      .doc(businessId)
      .collection("services")
      .doc(serviceId);

    if (!after || after.isPublic === false) {
      await publicRef.delete().catch(() => {});
      return;
    }

    const projection = buildPublicServiceProjection(after);
    if (before && before.isPublic !== false) {
      const beforeProjection = buildPublicServiceProjection(before);
      if (stableSerialize(beforeProjection) === stableSerialize(projection)) {
        return;
      }
    }

    const b = await getCachedBusinessData(businessId);
    const businessName = String(b.name || "");
    const businessSlug = b.slug
      ? slugify(String(b.slug), businessId)
      : businessName
      ? slugify(businessName, businessId)
      : "";
    const currency = String(b.currency || "MXN");

    await publicRef.set(
      {
        id: serviceId,
        ...projection,
        currency,
        businessId,
        businessName,
        businessSlug,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
  }
);
