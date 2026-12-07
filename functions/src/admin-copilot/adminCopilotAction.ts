import { onCall } from "firebase-functions/v2/https";
import { AIKnowledgeEntry, PublicProductSummary, PublicServiceSummary } from "../shared/types";
import { CALLABLE_OPTIONS } from "../shared/constants";
import { paths } from "../shared/firestore";
import { invalidArgumentError } from "../shared/errors";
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

type CopilotDispatchAction = "summarize" | "suggest_response" | "analyze";

/**
 * Unified Admin Copilot action dispatcher.
 * Consolidates summarizeConversation, suggestResponse, and analyzeCustomerRequest
 * into one warm container with shared catalog cache and consistent auth/quota checks.
 */
export const adminCopilotAction = onCall(CALLABLE_OPTIONS, async (request) => {
  const data = request.data || {};
  const rawAction = requireNonEmptyString(data.action, "action", 32) as CopilotDispatchAction;

  if (
    rawAction !== "summarize" &&
    rawAction !== "suggest_response" &&
    rawAction !== "analyze"
  ) {
    invalidArgumentError(`Accion de copilot no soportada: ${rawAction}`);
  }

  const businessId = requireNonEmptyString(data.businessId, "businessId", 128);
  const member = await verifyBusinessMember(request, businessId);
  await enforceRateLimit({
    businessId,
    actorUid: member.uid,
    bucket: "admin_copilot",
  });
  await enforceAIEntitlementQuota(businessId, "COPILOT_REQUEST", member.businessData);

  if (rawAction === "summarize") {
    const conversationId = requireNonEmptyString(data.conversationId, "conversationId", 128);
    const requestId = validateRequestId(data.requestId || `sum_${Date.now()}`);

    const clientSummary =
      typeof data.generatedSummary === "string" && data.generatedSummary.trim().length > 0
        ? data.generatedSummary.trim().slice(0, 3000)
        : "";

    let summaryContent = clientSummary;
    if (clientSummary) {
      await verifyConversationExists(businessId, conversationId);
    } else {
      const { conversation, messages, lastCustomerMessage } =
        await loadConversationContextForCopilot(businessId, conversationId);
      const customerCount = messages.filter((m) => m.senderType === "CUSTOMER").length;
      const aiCount = messages.filter((m) => m.senderType === "AI").length;
      const adminCount = messages.filter((m) => m.senderType === "ADMIN").length;

      summaryContent = [
        `Resumen de conversacion con ${conversation.customerName}:`,
        `- Estado actual: ${conversation.status.toUpperCase()} | Modo: ${conversation.controlMode} (v${conversation.controlVersion})`,
        `- Mensajes intercambiados: ${customerCount} del cliente, ${aiCount} de IA, ${adminCount} de administrador.`,
        conversation.handoffReason
          ? `- Motivo de escalamiento humano: ${conversation.handoffReason}`
          : null,
        lastCustomerMessage
          ? `- Ultima consulta del cliente: "${lastCustomerMessage.slice(0, 220)}"`
          : "- Sin mensajes recientes del cliente.",
      ]
        .filter(Boolean)
        .join("\n");
    }

    const [, persisted] = await Promise.all([
      paths.conversation(businessId, conversationId).update({
        summary: summaryContent.slice(0, 1000),
        updatedAt: new Date(),
      }),
      persistCopilotExchange({
        businessId,
        adminId: member.uid,
        adminName: member.name || "Admin",
        conversationId,
        sessionId: data.sessionId,
        actionType: "summary",
        adminPrompt: "Generar resumen ejecutivo de la conversacion.",
        copilotContent: summaryContent,
        model: data.model,
        toolsUsed: ["summarizeConversationContext"],
        requestId,
        promptTokens: data.promptTokens,
        completionTokens: data.completionTokens,
        totalTokens: data.totalTokens,
      }),
    ]);

    return {
      summary: summaryContent,
      session: persisted.session,
      copilotMessage: persisted.copilotMessage,
    };
  }

  if (rawAction === "suggest_response") {
    const conversationId = requireNonEmptyString(data.conversationId, "conversationId", 128);
    const requestId = validateRequestId(data.requestId || `sug_${Date.now()}`);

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
  }

  // rawAction === "analyze"
  const conversationId =
    typeof data.conversationId === "string" && data.conversationId.trim()
      ? data.conversationId.trim()
      : null;
  const customPrompt =
    typeof data.prompt === "string" && data.prompt.trim()
      ? data.prompt.trim().slice(0, 2000)
      : "";
  const requestId = validateRequestId(data.requestId || `ana_${Date.now()}`);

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
