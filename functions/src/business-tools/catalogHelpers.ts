import { CallableRequest } from "firebase-functions/v2/https";
import {
  AIConfig,
  AIKnowledgeEntry,
  CustomerToolName,
  PublicProductSummary,
  PublicServiceSummary,
} from "../shared/types";
import { paths } from "../shared/firestore";
import { getServerCached } from "../shared/cache";
import { verifyConversationAccess } from "../security/ownership";
import { verifyBusinessMember } from "../security/authorization";
import { enforceRateLimit } from "../security/rateLimits";
import { permissionDeniedError } from "../shared/errors";
import { readAssistantIndex, indexedToDoc } from "./assistantIndex";

const BIZ_META_TTL_MS = 5 * 60_000;
const AI_CONFIG_TTL_MS = 2 * 60_000;
const AI_KNOWLEDGE_TTL_MS = 2 * 60_000;
const PRODUCTS_CACHE_TTL_MS = 60_000;
const SERVICES_CACHE_TTL_MS = 2 * 60_000;

export async function getCachedBusinessMeta(
  businessId: string,
  preloadedBusinessData?: Record<string, any>
): Promise<Record<string, any>> {
  if (preloadedBusinessData) return preloadedBusinessData;
  return getServerCached(
    `biz_meta:${businessId}`,
    async () => {
      const snap = await paths.business(businessId).get();
      return snap.exists ? snap.data() || {} : {};
    },
    BIZ_META_TTL_MS
  );
}

export async function getCachedAIConfig(businessId: string): Promise<AIConfig | null> {
  return getServerCached(
    `ai_config:${businessId}`,
    async () => {
      const snap = await paths.aiConfig(businessId).get();
      return snap.exists ? (snap.data() as AIConfig) : null;
    },
    AI_CONFIG_TTL_MS
  );
}

export async function verifyToolContext(
  request: CallableRequest<any>,
  businessId: string,
  conversationId: string | undefined,
  toolName: CustomerToolName
): Promise<{
  actorUid: string;
  currency: string;
  businessData: Record<string, any>;
}> {
  let actorUid = "";
  let preloadedBizData: Record<string, any> | undefined;

  if (conversationId) {
    const access = await verifyConversationAccess(request, businessId, conversationId, false);
    actorUid = access.actorUid;
  } else {
    const member = await verifyBusinessMember(request, businessId);
    actorUid = member.uid;
    preloadedBizData = member.businessData;
  }

  await enforceRateLimit({
    businessId,
    actorUid,
    bucket: "business_tool",
  });

  const [businessData, aiConfig] = await Promise.all([
    getCachedBusinessMeta(businessId, preloadedBizData),
    getCachedAIConfig(businessId),
  ]);

  const currency = String(businessData.settings?.currency || businessData.currency || "MXN");

  if (
    aiConfig &&
    Array.isArray(aiConfig.enabledTools) &&
    !aiConfig.enabledTools.includes(toolName)
  ) {
    permissionDeniedError(
      `La herramienta "${toolName}" se encuentra deshabilitada en la configuracion del negocio.`
    );
  }

  return {
    actorUid,
    currency,
    businessData,
  };
}

export function sanitizePublicProduct(
  rawProduct: Record<string, any>,
  productId: string,
  currency = "MXN"
): PublicProductSummary {
  const stock = typeof rawProduct.stock === "number" ? Math.max(0, rawProduct.stock) : 0;
  const price = typeof rawProduct.price === "number" ? rawProduct.price : 0;
  const rawAttributes =
    rawProduct.attributes && typeof rawProduct.attributes === "object"
      ? rawProduct.attributes
      : {};

  const safeAttributes: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(rawAttributes)) {
    const lowerKey = k.toLowerCase();
    if (
      lowerKey.includes("cost") ||
      lowerKey.includes("costo") ||
      lowerKey.includes("supplier") ||
      lowerKey.includes("proveedor") ||
      lowerKey.includes("margin") ||
      lowerKey.includes("margen")
    ) {
      continue;
    }
    if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") {
      safeAttributes[k] = v;
    }
  }

  return {
    productId,
    sku: String(rawProduct.sku || ""),
    name: String(rawProduct.name || ""),
    category: String(rawProduct.category || rawProduct.categoryId || "General"),
    price,
    currency,
    inStock: stock > 0 && rawProduct.isActive !== false,
    availableQuantity: rawProduct.isActive === false ? 0 : stock,
    attributes: safeAttributes,
    description: rawProduct.description ? String(rawProduct.description) : undefined,
    imageUrl:
      rawProduct.imageUrl ||
      (Array.isArray(rawProduct.imageUrls) && rawProduct.imageUrls.length > 0
        ? rawProduct.imageUrls[0]
        : undefined),
  };
}

export function sanitizePublicService(
  rawService: Record<string, any>,
  serviceId: string,
  currency = "MXN"
): PublicServiceSummary {
  let isExpired = false;
  if (rawService.expiresAt) {
    const expDate =
      typeof rawService.expiresAt.toDate === "function"
        ? rawService.expiresAt.toDate()
        : new Date(rawService.expiresAt);
    if (!Number.isNaN(expDate.getTime()) && expDate.getTime() < Date.now()) {
      isExpired = true;
    }
  }

  const isPublic = rawService.isPublic !== false;
  const isAvailable = isPublic && !isExpired && rawService.isActive !== false;

  return {
    serviceId,
    name: String(rawService.name || ""),
    description: String(rawService.description || ""),
    price: typeof rawService.price === "number" ? rawService.price : 0,
    currency,
    duration: rawService.duration
      ? String(rawService.duration)
      : rawService.durationMin
      ? `${rawService.durationMin} min`
      : undefined,
    estimatedDeliveryTime: rawService.estimatedDeliveryTime
      ? String(rawService.estimatedDeliveryTime)
      : undefined,
    isAvailable,
    isPromo: Boolean(rawService.isPromo),
  };
}

export async function fetchActiveKnowledge(businessId: string): Promise<AIKnowledgeEntry[]> {
  return getServerCached(
    `ai_knowledge:${businessId}`,
    async () => {
      const snap = await paths
        .aiKnowledge(businessId)
        .where("isActive", "==", true)
        .limit(100)
        .get();
      return snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<AIKnowledgeEntry, "id">),
      }));
    },
    AI_KNOWLEDGE_TTL_MS
  );
}

/**
 * Warm-instance cached product docs (60s TTL) shared across catalog helpers and chat.
 */
export async function getCachedActiveProductDocs(
  businessId: string
): Promise<Array<{ id: string; data: Record<string, any> }>> {
  return getServerCached<Array<{ id: string; data: Record<string, any> }>>(
    `biz_products:${businessId}`,
    async () => {
      // Indice compacto (AS-08): sin tope de 200 y sin leer producto por producto.
      const index = await readAssistantIndex(businessId).catch(() => null);
      if (index?.hasIndex) {
        return index.products.filter((p) => p.isActive !== false).map(indexedToDoc);
      }
      // Respaldo para negocios aun sin indice.
      const snap = await paths.products(businessId).limit(200).get();
      return snap.docs
        .filter((d) => d.data().isActive !== false)
        .map((d) => ({ id: d.id, data: d.data() }));
    },
    PRODUCTS_CACHE_TTL_MS
  );
}

/**
 * Warm-instance cached product list (60s TTL) for fuzzy search and compatibility tools.
 * Do NOT use for exact checkout validation or live-by-ID stock checks.
 */
export async function fetchCachedActiveProducts(
  businessId: string,
  currency = "MXN"
): Promise<PublicProductSummary[]> {
  const rawDocs = await getCachedActiveProductDocs(businessId);
  return rawDocs.map((d) => sanitizePublicProduct(d.data, d.id, currency));
}

/**
 * Warm-instance cached public service docs (2m TTL) shared across catalog helpers and chat.
 */
export async function getCachedPublicServiceDocs(
  businessId: string
): Promise<Array<{ id: string; data: Record<string, any> }>> {
  return getServerCached<Array<{ id: string; data: Record<string, any> }>>(
    `biz_services:${businessId}`,
    async () => {
      const index = await readAssistantIndex(businessId).catch(() => null);
      if (index?.hasIndex) {
        return index.services.filter((x) => x.isPublic !== false).map(indexedToDoc);
      }
      // Respaldo para negocios aun sin indice.
      const snap = await paths.services(businessId).limit(100).get();
      return snap.docs
        .filter((d) => d.data().isPublic !== false)
        .map((d) => ({ id: d.id, data: d.data() }));
    },
    SERVICES_CACHE_TTL_MS
  );
}

/**
 * Warm-instance cached public services list (2m TTL).
 */
export async function fetchCachedPublicServices(
  businessId: string,
  currency = "MXN"
): Promise<PublicServiceSummary[]> {
  const rawDocs = await getCachedPublicServiceDocs(businessId);
  return rawDocs
    .map((d) => sanitizePublicService(d.data, d.id, currency))
    .filter((s) => s.isAvailable);
}
