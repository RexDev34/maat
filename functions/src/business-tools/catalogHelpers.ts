import { CallableRequest } from "firebase-functions/v2/https";
import {
  AIConfig,
  AIKnowledgeEntry,
  CustomerToolName,
  PublicProductSummary,
  PublicServiceSummary,
} from "../shared/types";
import { paths } from "../shared/firestore";
import { verifyConversationAccess } from "../security/ownership";
import { verifyBusinessMember } from "../security/authorization";
import { enforceRateLimit } from "../security/rateLimits";
import { permissionDeniedError } from "../shared/errors";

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
  if (conversationId) {
    const access = await verifyConversationAccess(request, businessId, conversationId, false);
    actorUid = access.actorUid;
  } else {
    const member = await verifyBusinessMember(request, businessId);
    actorUid = member.uid;
  }

  await enforceRateLimit({
    businessId,
    actorUid,
    bucket: "business_tool",
  });

  const [bizSnap, aiConfigSnap] = await Promise.all([
    paths.business(businessId).get(),
    paths.aiConfig(businessId).get(),
  ]);

  const businessData = bizSnap.exists ? bizSnap.data() || {} : {};
  const currency = String(businessData.settings?.currency || "MXN");

  if (aiConfigSnap.exists) {
    const aiConfig = aiConfigSnap.data() as AIConfig;
    if (
      Array.isArray(aiConfig.enabledTools) &&
      !aiConfig.enabledTools.includes(toolName)
    ) {
      permissionDeniedError(
        `La herramienta "${toolName}" se encuentra deshabilitada en la configuracion del negocio.`
      );
    }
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
  const snap = await paths.aiKnowledge(businessId).where("isActive", "==", true).limit(100).get();
  return snap.docs.map((d) => ({
    id: d.id,
    ...(d.data() as Omit<AIKnowledgeEntry, "id">),
  }));
}
