import { onCall } from "firebase-functions/v2/https";
import { AIKnowledgeEntry, PublicProductSummary, PublicServiceSummary } from "../shared/types";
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

export const analyzeCustomerRequest = onCall(CALLABLE_OPTIONS, async (request) => {
  const data = request.data || {};
  const businessId = requireNonEmptyString(data.businessId, "businessId", 128);
  const conversationId =
    typeof data.conversationId === "string" && data.conversationId.trim()
      ? data.conversationId.trim()
      : null;
  const customPrompt =
    typeof data.prompt === "string" && data.prompt.trim()
      ? data.prompt.trim().slice(0, 2000)
      : "";
  const requestId = validateRequestId(data.requestId || `ana_${Date.now()}`);

  const member = await verifyBusinessMember(request, businessId);
  await enforceRateLimit({
    businessId,
    actorUid: member.uid,
    bucket: "admin_copilot",
  });
  await enforceAIEntitlementQuota(businessId, "COPILOT_REQUEST", member.businessData);

  const hasClientAnalysis =
    typeof data.generatedAnalysis === "string" && data.generatedAnalysis.trim().length > 0;

  let analysisContent = "";
  let relevantProducts: PublicProductSummary[] = [];
  let relevantServices: PublicServiceSummary[] = [];
  let policies: AIKnowledgeEntry[] = [];

  if (hasClientAnalysis) {
    if (conversationId) {
      await verifyConversationExists(businessId, conversationId);
    }
    analysisContent = data.generatedAnalysis.trim().slice(0, 3500);
  } else {
    let lastCustomerMessage = customPrompt;
    let customerName = "Cliente";

    if (conversationId) {
      const convCtx = await loadConversationContextForCopilot(businessId, conversationId);
      lastCustomerMessage = customPrompt || convCtx.lastCustomerMessage;
      customerName = convCtx.conversation.customerName;
    }

    const catalogCtx = await lookupRelevantCatalogContext(
      businessId,
      lastCustomerMessage,
      member.businessData
    );
    relevantProducts = catalogCtx.relevantProducts;
    relevantServices = catalogCtx.relevantServices;
    policies = catalogCtx.policies;

    analysisContent = [
      `Analisis de solicitud (${customerName}):`,
      `- Consulta analizada: "${lastCustomerMessage || "Consulta general del negocio"}"`,
      `- Productos coincidentes en inventario: ${
        relevantProducts.length > 0
          ? relevantProducts
              .map(
                (p) =>
                  `${p.name} ($${p.price.toFixed(2)} ${p.currency}, stock: ${p.availableQuantity})`
              )
              .join(" | ")
          : "Ninguno con coincidencia directa"
      }`,
      `- Servicios disponibles relacionados: ${
        relevantServices.length > 0
          ? relevantServices
              .map((s) => `${s.name} ($${s.price.toFixed(2)} ${s.currency})`)
              .join(" | ")
          : "Sin servicios especificos detectados"
      }`,
      `- Siguiente accion recomendada: ${
        relevantProducts.some((p) => p.inStock)
          ? "Confirmar al cliente disponibilidad inmediata y precio verificado del catalogo."
          : "Informar con transparencia sobre existencias actuales y ofrecer alternativa o registro de pedido en mostrador."
      }`,
    ].join("\n");
  }

  const persisted = await persistCopilotExchange({
    businessId,
    adminId: member.uid,
    adminName: member.name || "Admin",
    conversationId,
    sessionId: data.sessionId,
    actionType: customPrompt ? "custom_prompt" : "analyze_request",
    adminPrompt: customPrompt || "Analizar intencion del cliente y siguientes pasos.",
    copilotContent: analysisContent,
    suggestedCustomerReply:
      typeof data.suggestedCustomerReply === "string"
        ? data.suggestedCustomerReply
        : null,
    model: data.model,
    toolsUsed: ["analyzeCustomerIntent", "searchProductsForAdmin"],
    requestId,
    promptTokens: data.promptTokens,
    completionTokens: data.completionTokens,
    totalTokens: data.totalTokens,
  });

  return {
    analysis: analysisContent,
    relevantProducts,
    relevantServices,
    policies,
    session: persisted.session,
    copilotMessage: persisted.copilotMessage,
  };
});
