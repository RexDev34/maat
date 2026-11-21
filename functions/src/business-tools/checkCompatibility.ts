import { onCall } from "firebase-functions/v2/https";
import { CompatibilityCheckResult, PublicProductSummary } from "../shared/types";
import { CALLABLE_OPTIONS } from "../shared/constants";
import { paths } from "../shared/firestore";
import { requireNonEmptyString } from "../security/validation";
import {
  fetchActiveKnowledge,
  sanitizePublicProduct,
  verifyToolContext,
} from "./catalogHelpers";

export const checkCompatibility = onCall(
  CALLABLE_OPTIONS,
  async (request): Promise<CompatibilityCheckResult> => {
    const data = request.data || {};
    const businessId = requireNonEmptyString(data.businessId, "businessId", 128);
    const productOrPartQuery = requireNonEmptyString(
      data.productOrPartQuery || data.productQuery,
      "productOrPartQuery",
      200
    );
    const targetModel = requireNonEmptyString(data.targetModel, "targetModel", 200);
    const conversationId =
      typeof data.conversationId === "string" ? data.conversationId : undefined;

    const { currency } = await verifyToolContext(
      request,
      businessId,
      conversationId,
      "checkCompatibility"
    );

    const [productsSnap, knowledgeEntries] = await Promise.all([
      paths.products(businessId).limit(200).get(),
      fetchActiveKnowledge(businessId),
    ]);

    const lowerPartTokens = productOrPartQuery.toLowerCase().split(/\s+/).filter(Boolean);
    const lowerModel = targetModel.toLowerCase();
    const modelTokens = lowerModel.split(/\s+/).filter(Boolean);

    const matchingProducts: PublicProductSummary[] = [];
    let explicitIncompatibleNote: string | null = null;

    for (const docSnap of productsSnap.docs) {
      const raw = docSnap.data();
      if (raw.isActive === false) continue;

      const summary = sanitizePublicProduct(raw, docSnap.id, currency);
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
      return {
        queriedProductOrPart: productOrPartQuery,
        targetModel,
        verified: true,
        status: "CONFIRMED_COMPATIBLE",
        matchingProducts,
        notes: `Compatibilidad confirmada en catalogo con ${matchingProducts.length} producto(s).`,
      };
    }

    if (explicitIncompatibleNote) {
      return {
        queriedProductOrPart: productOrPartQuery,
        targetModel,
        verified: true,
        status: "CONFIRMED_INCOMPATIBLE",
        matchingProducts: [],
        notes: explicitIncompatibleNote,
      };
    }

    const knowledgeMatch = knowledgeEntries.find(
      (k) =>
        (k.category === "compatibility_guide" || k.category === "general") &&
        k.content.toLowerCase().includes(lowerModel) &&
        lowerPartTokens.some((t) => k.content.toLowerCase().includes(t))
    );

    if (knowledgeMatch) {
      return {
        queriedProductOrPart: productOrPartQuery,
        targetModel,
        verified: true,
        status: "CONFIRMED_COMPATIBLE",
        matchingProducts: [],
        notes: `Confirmado en guia del negocio (${knowledgeMatch.title}): ${knowledgeMatch.content}`,
      };
    }

    return {
      queriedProductOrPart: productOrPartQuery,
      targetModel,
      verified: false,
      status: "UNVERIFIED",
      matchingProducts: [],
      notes: `No existe compatibilidad verificada en el sistema entre "${productOrPartQuery}" y "${targetModel}". No se debe confirmar compatibilidad sin revision de un especialista.`,
    };
  }
);
