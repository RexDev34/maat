import { onCall } from "firebase-functions/v2/https";
import { CALLABLE_OPTIONS } from "../shared/constants";
import { paths } from "../shared/firestore";
import { verifyBusinessMember } from "../security/authorization";
import { enforceRateLimit } from "../security/rateLimits";
import { enforceAIEntitlementQuota } from "../security/entitlements";
import {
  requireNonEmptyString,
  validateRequestId,
} from "../security/validation";
import {
  loadConversationContextForCopilot,
  persistCopilotExchange,
  verifyConversationExists,
} from "./copilotHelpers";

export const summarizeConversation = onCall(CALLABLE_OPTIONS, async (request) => {
  const data = request.data || {};
  const businessId = requireNonEmptyString(data.businessId, "businessId", 128);
  const conversationId = requireNonEmptyString(data.conversationId, "conversationId", 128);
  const requestId = validateRequestId(data.requestId || `sum_${Date.now()}`);

  const member = await verifyBusinessMember(request, businessId);
  await enforceRateLimit({
    businessId,
    actorUid: member.uid,
    bucket: "admin_copilot",
  });
  await enforceAIEntitlementQuota(businessId, "COPILOT_REQUEST", member.businessData);

  const clientSummary =
    typeof data.generatedSummary === "string" && data.generatedSummary.trim().length > 0
      ? data.generatedSummary.trim().slice(0, 3000)
      : "";

  let summaryContent = clientSummary;
  if (clientSummary) {
    // Client already generated summary via Firebase AI Logic; skip loading 25 messages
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

  // Persist summary cache on conversation document in parallel with copilot exchange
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
});
