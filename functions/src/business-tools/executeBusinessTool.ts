import { onCall } from "firebase-functions/v2/https";
import {
  CompatibilityCheckResult,
  CustomerToolName,
  PublicBusinessInfoSummary,
  PublicProductSummary,
} from "../shared/types";
import { ALL_CUSTOMER_TOOLS, CALLABLE_OPTIONS } from "../shared/constants";
import { paths } from "../shared/firestore";
import { invalidArgumentError } from "../shared/errors";
import { requireNonEmptyString } from "../security/validation";
import {
  fetchActiveKnowledge,
  fetchCachedActiveProducts,
  fetchCachedPublicServices,
  sanitizePublicProduct,
  sanitizePublicService,
  verifyToolContext,
} from "./catalogHelpers";

const ALLOWED_TOOL_SET = new Set<string>(ALL_CUSTOMER_TOOLS);

/**
 * Unified read-only business tool dispatcher for customer AI grounding.
 * Consolidates all 8 business tools into a single warm container so catalog,
 * service, and knowledge caches are shared in memory with fewer cold starts.
 */
export const executeBusinessTool = onCall(CALLABLE_OPTIONS, async (request) => {
  const data = request.data || {};
  const rawTool = requireNonEmptyString(data.tool, "tool", 64);

  if (!ALLOWED_TOOL_SET.has(rawTool)) {
    invalidArgumentError(`Herramienta de negocio no soportada: ${rawTool}`);
  }

  const tool = rawTool as CustomerToolName;
  const businessId = requireNonEmptyString(data.businessId, "businessId", 128);
  const conversationId =
    typeof data.conversationId === "string" ? data.conversationId : undefined;

  const { businessData, currency } = await verifyToolContext(
    request,
    businessId,
    conversationId,
    tool
  );

  switch (tool) {
    case "searchProducts": {
      const queryText = typeof data.query === "string" ? data.query.trim().toLowerCase() : "";
      const categoryFilter =
        typeof data.category === "string" ? data.category.trim().toLowerCase() : "";
      const onlyInStock = Boolean(data.onlyInStock);
      const maxResults = Math.min(Math.max(1, Number(data.maxResults) || 10), 20);

      const products = await fetchCachedActiveProducts(businessId, currency);
      const queryTokens = queryText.split(/\s+/).filter(Boolean);
      const scored: Array<{ product: PublicProductSummary; score: number }> = [];

      for (const item of products) {
        if (onlyInStock && !item.inStock) continue;
        if (categoryFilter && !item.category.toLowerCase().includes(categoryFilter)) continue;

        if (queryTokens.length === 0) {
          scored.push({ product: item, score: 1 });
          continue;
        }

        const attrText = Object.entries(item.attributes)
          .map(([k, v]) => `${k} ${v}`)
          .join(" ")
          .toLowerCase();
        const searchable = `${item.name} ${item.sku} ${item.category} ${
          item.description || ""
        } ${attrText}`.toLowerCase();

        let score = 0;
        let matched = 0;
        for (const token of queryTokens) {
          if (item.name.toLowerCase().includes(token)) {
            score += 4;
            matched++;
          } else if (item.sku.toLowerCase().includes(token)) {
            score += 5;
            matched++;
          } else if (attrText.includes(token)) {
            score += 3;
            matched++;
          } else if (searchable.includes(token)) {
            score += 1;
            matched++;
          }
        }

        if (matched > 0) {
          if (matched === queryTokens.length) score += 5;
          scored.push({ product: item, score });
        }
      }

      const results = scored
        .sort((a, b) => b.score - a.score)
        .slice(0, maxResults)
        .map((s) => s.product);

      return {
        businessId,
        query: queryText,
        totalFound: results.length,
        products: results,
      };
    }

    case "getProductDetails": {
      const productId = typeof data.productId === "string" ? data.productId.trim() : "";
      const sku = typeof data.sku === "string" ? data.sku.trim() : "";

      if (productId) {
        const docSnap = await paths.products(businessId).doc(productId).get();
        if (!docSnap.exists || docSnap.data()?.isActive === false) {
          return {
            found: false,
            product: null,
            message: "Producto no encontrado en el catalogo de este negocio.",
          };
        }
        return {
          found: true,
          product: sanitizePublicProduct(docSnap.data() || {}, docSnap.id, currency),
        };
      }

      if (sku) {
        const qSnap = await paths.products(businessId).where("sku", "==", sku).limit(1).get();
        if (qSnap.empty || qSnap.docs[0].data().isActive === false) {
          return {
            found: false,
            product: null,
            message: `No se encontro producto con SKU ${sku}.`,
          };
        }
        return {
          found: true,
          product: sanitizePublicProduct(qSnap.docs[0].data(), qSnap.docs[0].id, currency),
        };
      }

      return {
        found: false,
        product: null,
        message: "Debes proporcionar productId o sku para consultar detalles.",
      };
    }

    case "checkStock": {
      const productId = typeof data.productId === "string" ? data.productId.trim() : "";
      const queryText = typeof data.productName === "string" ? data.productName.trim() : "";

      if (productId) {
        const docSnap = await paths.products(businessId).doc(productId).get();
        const rawProduct = docSnap.exists ? docSnap.data() || {} : null;
        if (!docSnap.exists || rawProduct?.isActive === false) {
          return {
            found: false,
            inStock: false,
            availableQuantity: 0,
            message: "El producto solicitado no existe en el inventario del negocio.",
          };
        }

        const summary = sanitizePublicProduct(rawProduct || {}, docSnap.id, currency);
        return {
          found: true,
          productId: summary.productId,
          name: summary.name,
          sku: summary.sku,
          inStock: summary.inStock,
          availableQuantity: summary.availableQuantity,
          verifiedAt: new Date().toISOString(),
        };
      }

      if (queryText) {
        const products = await fetchCachedActiveProducts(businessId, currency);
        const lower = queryText.toLowerCase();
        const matches = products
          .filter(
            (s) =>
              s.name.toLowerCase().includes(lower) ||
              s.sku.toLowerCase().includes(lower)
          )
          .slice(0, 5)
          .map((s) => ({
            productId: s.productId,
            name: s.name,
            sku: s.sku,
            inStock: s.inStock,
            availableQuantity: s.availableQuantity,
          }));

        return {
          found: matches.length > 0,
          items: matches,
          verifiedAt: new Date().toISOString(),
        };
      }

      return {
        found: false,
        inStock: false,
        availableQuantity: 0,
        message: "Se requiere productId o productName para verificar existencias.",
      };
    }

    case "getProductPrice": {
      const productId = typeof data.productId === "string" ? data.productId.trim() : "";
      const queryText = typeof data.productName === "string" ? data.productName.trim() : "";

      if (productId) {
        const docSnap = await paths.products(businessId).doc(productId).get();
        if (!docSnap.exists || docSnap.data()?.isActive === false) {
          return {
            found: false,
            price: null,
            currency,
            message: "Producto no encontrado.",
          };
        }

        const summary = sanitizePublicProduct(docSnap.data() || {}, docSnap.id, currency);
        return {
          found: true,
          productId: summary.productId,
          name: summary.name,
          sku: summary.sku,
          price: summary.price,
          currency: summary.currency,
          inStock: summary.inStock,
          verifiedAt: new Date().toISOString(),
        };
      }

      if (queryText) {
        const products = await fetchCachedActiveProducts(businessId, currency);
        const lower = queryText.toLowerCase();
        const matches = products
          .filter(
            (s) =>
              s.name.toLowerCase().includes(lower) ||
              s.sku.toLowerCase().includes(lower)
          )
          .slice(0, 5)
          .map((s) => ({
            productId: s.productId,
            name: s.name,
            sku: s.sku,
            price: s.price,
            currency: s.currency,
            inStock: s.inStock,
          }));

        return {
          found: matches.length > 0,
          items: matches,
          verifiedAt: new Date().toISOString(),
        };
      }

      return {
        found: false,
        price: null,
        currency,
        message: "Debes especificar productId o productName para consultar el precio actual.",
      };
    }

    case "checkCompatibility": {
      const productOrPartQuery = requireNonEmptyString(
        data.productOrPartQuery || data.productQuery,
        "productOrPartQuery",
        200
      );
      const targetModel = requireNonEmptyString(data.targetModel, "targetModel", 200);

      const [products, knowledgeEntries] = await Promise.all([
        fetchCachedActiveProducts(businessId, currency),
        fetchActiveKnowledge(businessId),
      ]);

      const lowerPartTokens = productOrPartQuery.toLowerCase().split(/\s+/).filter(Boolean);
      const lowerModel = targetModel.toLowerCase();
      const modelTokens = lowerModel.split(/\s+/).filter(Boolean);

      const matchingProducts: PublicProductSummary[] = [];
      let explicitIncompatibleNote: string | null = null;

      for (const summary of products) {
        const attrEntries = Object.entries(summary.attributes);
        const attrText = attrEntries
          .map(([k, v]) => `${k}: ${v}`)
          .join(" | ")
          .toLowerCase();
        const fullText = `${summary.name} ${summary.category} ${
          summary.description || ""
        } ${attrText}`.toLowerCase();

        const matchesPart = lowerPartTokens.some((t) => fullText.includes(t));
        if (!matchesPart) continue;

        const incompatibleAttr = attrEntries.find(
          ([k, v]) =>
            (k.toLowerCase().includes("incompatible") ||
              k.toLowerCase().includes("no_compatible")) &&
            String(v).toLowerCase().includes(lowerModel)
        );

        if (incompatibleAttr) {
          explicitIncompatibleNote = `El producto ${summary.name} registra incompatibilidad explicita con ${targetModel}.`;
          continue;
        }

        if (modelTokens.length > 0 && modelTokens.every((t) => fullText.includes(t))) {
          matchingProducts.push(summary);
        }
      }

      if (matchingProducts.length > 0) {
        const res: CompatibilityCheckResult = {
          queriedProductOrPart: productOrPartQuery,
          targetModel,
          verified: true,
          status: "CONFIRMED_COMPATIBLE",
          matchingProducts,
          notes: `Compatibilidad confirmada en catalogo con ${matchingProducts.length} producto(s).`,
        };
        return res;
      }

      if (explicitIncompatibleNote) {
        const res: CompatibilityCheckResult = {
          queriedProductOrPart: productOrPartQuery,
          targetModel,
          verified: true,
          status: "CONFIRMED_INCOMPATIBLE",
          matchingProducts: [],
          notes: explicitIncompatibleNote,
        };
        return res;
      }

      const knowledgeMatch = knowledgeEntries.find(
        (k) =>
          (k.category === "compatibility_guide" || k.category === "general") &&
          k.content.toLowerCase().includes(lowerModel) &&
          lowerPartTokens.some((t) => k.content.toLowerCase().includes(t))
      );

      if (knowledgeMatch) {
        const res: CompatibilityCheckResult = {
          queriedProductOrPart: productOrPartQuery,
          targetModel,
          verified: true,
          status: "CONFIRMED_COMPATIBLE",
          matchingProducts: [],
          notes: `Confirmado en guia del negocio (${knowledgeMatch.title}): ${knowledgeMatch.content}`,
        };
        return res;
      }

      const res: CompatibilityCheckResult = {
        queriedProductOrPart: productOrPartQuery,
        targetModel,
        verified: false,
        status: "UNVERIFIED",
        matchingProducts: [],
        notes: `No existe compatibilidad verificada en el sistema entre "${productOrPartQuery}" y "${targetModel}". No se debe confirmar compatibilidad sin revision de un especialista.`,
      };
      return res;
    }

    case "searchServices": {
      const queryText = typeof data.query === "string" ? data.query.trim().toLowerCase() : "";
      const allServices = await fetchCachedPublicServices(businessId, currency);
      const tokens: string[] = queryText.split(/\s+/).filter(Boolean);

      const services =
        tokens.length === 0
          ? allServices
          : allServices.filter((s) => {
              const text = `${s.name} ${s.description}`.toLowerCase();
              return tokens.some((t: string) => text.includes(t));
            });

      return {
        businessId,
        query: queryText,
        totalFound: services.length,
        services,
      };
    }

    case "checkServiceAvailability": {
      const serviceId = typeof data.serviceId === "string" ? data.serviceId.trim() : "";
      const serviceName = typeof data.serviceName === "string" ? data.serviceName.trim() : "";

      if (serviceId) {
        const docSnap = await paths.services(businessId).doc(serviceId).get();
        const rawData = docSnap.exists ? docSnap.data() || {} : null;
        if (!docSnap.exists || rawData?.isPublic === false) {
          return {
            found: false,
            isAvailable: false,
            service: null,
            message: "El servicio consultado no se encuentra registrado en este negocio.",
          };
        }
        const service = sanitizePublicService(rawData || {}, docSnap.id, currency);
        return {
          found: true,
          isAvailable: service.isAvailable,
          service,
          verifiedAt: new Date().toISOString(),
        };
      }

      if (serviceName) {
        const services = await fetchCachedPublicServices(businessId, currency);
        const lower = serviceName.toLowerCase();
        const matches = services.filter(
          (s) =>
            s.name.toLowerCase().includes(lower) || s.description.toLowerCase().includes(lower)
        );

        return {
          found: matches.length > 0,
          isAvailable: matches.some((m) => m.isAvailable),
          services: matches,
          verifiedAt: new Date().toISOString(),
        };
      }

      return {
        found: false,
        isAvailable: false,
        message: "Debes proporcionar serviceId o serviceName para verificar disponibilidad.",
      };
    }

    case "getBusinessInfo": {
      const knowledgeEntries = await fetchActiveKnowledge(businessId);
      const location = businessData.location || {};
      const contact = businessData.contact || {};
      const hours = businessData.hours || {};

      const info: PublicBusinessInfoSummary = {
        businessId,
        name: String(businessData.name || "Negocio"),
        businessTypeId: businessData.businessTypeId
          ? String(businessData.businessTypeId)
          : undefined,
        address: String(location.address || businessData.address || "No especificada"),
        city: String(location.city || ""),
        state: String(location.state || ""),
        hours,
        phones: Array.isArray(contact.phones)
          ? contact.phones.map(String)
          : businessData.phone
          ? [String(businessData.phone)]
          : [],
        whatsapp: String(contact.whatsapp || businessData.whatsapp || ""),
        email: String(contact.email || businessData.email || ""),
        currency,
        policies: knowledgeEntries.map((k) => ({
          title: k.title,
          category: k.category,
          content: k.content,
        })),
      };
      return info;
    }

    default:
      return invalidArgumentError(`Herramienta de negocio no soportada: ${rawTool}`);
  }
});
