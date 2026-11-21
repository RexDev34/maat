import { onCall } from "firebase-functions/v2/https";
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
  await enforceAIEntitlementQuota(businessId, "COPILOT_REQUEST");

  let lastCustomerMessage = customPrompt;
  let customerName = "Cliente";

  if (conversationId) {
    const convCtx = await loadConversationContextForCopilot(businessId, conversationId);
    lastCustomerMessage = customPrompt || convCtx.lastCustomerMessage;
    customerName = convCtx.conversation.customerName;
  }

  const catalogCtx = await lookupRelevantCatalogContext(businessId, lastCustomerMessage);

  const analysisContent =
    typeof data.generatedAnalysis === "string" && data.generatedAnalysis.trim().length > 0
      ? data.generatedAnalysis.trim().slice(0, 3500)
      : [
          `Analisis de solicitud (${customerName}):`,
          `- Consulta analizada: "${lastCustomerMessage || "Consulta general del negocio"}"`,
          `- Productos coincidentes en inventario: ${
            catalogCtx.relevantProducts.length > 0
              ? catalogCtx.relevantProducts
                  .map(
                    (p) =>
                      `${p.name} ($${p.price.toFixed(2)} ${p.currency}, stock: ${p.availableQuantity})`
                  )
                  .join(" | ")
              : "Ninguno con coincidencia directa"
          }`,
          `- Servicios disponibles relacionados: ${
            catalogCtx.relevantServices.length > 0
              ? catalogCtx.relevantServices
                  .map((s) => `${s.name} ($${s.price.toFixed(2)} ${s.currency})`)
                  .join(" | ")
              : "Sin servicios especificos detectados"
          }`,
          `- Siguiente accion recomendada: ${
            catalogCtx.relevantProducts.some((p) => p.inStock)
              ? "Confirmar al cliente disponibilidad inmediata y precio verificado del catalogo."
              : "Informar con transparencia sobre existencias actuales y ofrecer alternativa o registro de pedido en mostrador."
          }`,
        ].join("\n");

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
    relevantProducts: catalogCtx.relevantProducts,
    relevantServices: catalogCtx.relevantServices,
    policies: catalogCtx.policies,
    session: persisted.session,
    copilotMessage: persisted.copilotMessage,
  };
});
