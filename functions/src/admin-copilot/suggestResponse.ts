import { onCall } from "firebase-functions/v2/https";
import { PublicProductSummary } from "../shared/types";
import { CALLABLE_OPTIONS } from "../shared/constants";
import { verifyBusinessMember } from "../security/authorization";
import { enforceRateLimit } from "../security/rateLimits";
import { enforceAIEntitlementQuota } from "../security/entitlements";
import {
  requireNonEmptyString,
  validateRequestId,
} from "../security/validation";
import {
  loadConversationContextForCopilot,
  lookupRelevantCatalogContext,
  persistCopilotExchange,
  verifyConversationExists,
} from "./copilotHelpers";

export const suggestResponse = onCall(CALLABLE_OPTIONS, async (request) => {
  const data = request.data || {};
  const businessId = requireNonEmptyString(data.businessId, "businessId", 128);
  const conversationId = requireNonEmptyString(data.conversationId, "conversationId", 128);
  const requestId = validateRequestId(data.requestId || `sug_${Date.now()}`);

  const member = await verifyBusinessMember(request, businessId);
  await enforceRateLimit({
    businessId,
    actorUid: member.uid,
    bucket: "admin_copilot",
  });
  await enforceAIEntitlementQuota(businessId, "COPILOT_REQUEST", member.businessData);

  const hasClientSuggestion =
    typeof data.generatedSuggestion === "string" && data.generatedSuggestion.trim().length > 0;

  let suggestedReply = "";
  let copilotExplanation = "";
  let relevantProducts: PublicProductSummary[] = [];

  if (hasClientSuggestion) {
    await verifyConversationExists(businessId, conversationId);
    suggestedReply = data.generatedSuggestion.trim().slice(0, 2500);
    copilotExplanation = [
      "Sugerencia preparada para revision del administrador (no enviada automaticamente al cliente):",
      suggestedReply,
    ].join("\n\n");
  } else {
    const { conversation, lastCustomerMessage } =
      await loadConversationContextForCopilot(businessId, conversationId);

    const catalogCtx = await lookupRelevantCatalogContext(
      businessId,
      lastCustomerMessage || data.adminInstruction || "",
      member.businessData
    );
    relevantProducts = catalogCtx.relevantProducts;

    if (relevantProducts.length > 0) {
      const productLines = relevantProducts
        .slice(0, 3)
        .map(
          (p) =>
            `${p.name} ($${p.price.toFixed(2)} ${p.currency}, ${
              p.inStock ? `${p.availableQuantity} disponibles` : "agotado por el momento"
            })`
        )
        .join("; ");
      suggestedReply = `Hola ${conversation.customerName}, gracias por comunicarte con ${catalogCtx.businessName}. Respecto a tu consulta, contamos con las siguientes opciones en nuestro catalogo: ${productLines}. Deseas que te comparta mas detalles de alguna de estas opciones?`;
    } else {
      suggestedReply = `Hola ${conversation.customerName}, te atiende ${
        member.name || "el equipo de soporte"
      } de ${
        catalogCtx.businessName
      }. Estoy revisando tu solicitud personalmente para brindarte la informacion exacta. Podrias confirmarme si buscas algun modelo o especificacion adicional?`;
    }

    copilotExplanation = [
      "Sugerencia preparada para revision del administrador (no enviada automaticamente al cliente):",
      suggestedReply,
      relevantProducts.length > 0
        ? `\nProductos relacionados verificados en Firestore (${relevantProducts.length}): ${relevantProducts
            .map((p) => `${p.name} [${p.sku}]`)
            .join(", ")}`
        : "\nNo se detectaron coincidencias directas en inventario para la ultima frase; se sugiere respuesta de seguimiento personalizado.",
    ].join("\n");
  }

  const persisted = await persistCopilotExchange({
    businessId,
    adminId: member.uid,
    adminName: member.name || "Admin",
    conversationId,
    sessionId: data.sessionId,
    actionType: "suggest_response",
    adminPrompt:
      typeof data.adminInstruction === "string" && data.adminInstruction.trim()
        ? data.adminInstruction.trim()
        : "Sugerir respuesta profesional para el cliente.",
    copilotContent: copilotExplanation,
    suggestedCustomerReply: suggestedReply,
    model: data.model,
    toolsUsed: ["searchProductsForAdmin", "getBusinessPoliciesAndInfo"],
    requestId,
    promptTokens: data.promptTokens,
    completionTokens: data.completionTokens,
    totalTokens: data.totalTokens,
  });

  return {
    suggestedReply,
    explanation: copilotExplanation,
    relevantProducts,
    session: persisted.session,
    copilotMessage: persisted.copilotMessage,
  };
});
