import {
  AdminCopilotMessage,
  AdminCopilotSession,
  AdminCopilotToolName,
  AIConversation,
  AIMessage,
  SupportedGeminiModel,
} from "../shared/types";
import { SUPPORTED_MODELS } from "../shared/constants";
import { paths } from "../shared/firestore";
import { recordAIUsageMetrics } from "../shared/usage";
import { notFoundError } from "../shared/errors";
import {
  fetchActiveKnowledge,
  sanitizePublicProduct,
  sanitizePublicService,
} from "../business-tools/catalogHelpers";

export async function loadConversationContextForCopilot(
  businessId: string,
  conversationId: string
): Promise<{
  conversation: AIConversation;
  messages: AIMessage[];
  transcriptText: string;
  lastCustomerMessage: string;
}> {
  const convRef = paths.conversation(businessId, conversationId);
  const [convSnap, msgsSnap] = await Promise.all([
    convRef.get(),
    paths
      .messages(businessId, conversationId)
      .orderBy("createdAt", "asc")
      .limitToLast(25)
      .get(),
  ]);

  if (!convSnap.exists) {
    notFoundError("La conversacion solicitada no existe.");
  }

  const conversation = {
    id: convSnap.id,
    ...(convSnap.data() as Omit<AIConversation, "id">),
  } as AIConversation;

  const messages: AIMessage[] = msgsSnap.docs.map((d) => ({
    id: d.id,
    ...(d.data() as Omit<AIMessage, "id">),
  }));

  const transcriptText = messages
    .map((m) => `[${m.senderType}] ${m.senderName || m.senderType}: ${m.content}`)
    .join("\n");

  const customerMsgs = messages.filter((m) => m.senderType === "CUSTOMER");
  const lastCustomerMessage =
    customerMsgs.length > 0 ? customerMsgs[customerMsgs.length - 1].content : "";

  return {
    conversation,
    messages,
    transcriptText,
    lastCustomerMessage,
  };
}

export async function persistCopilotExchange(params: {
  businessId: string;
  adminId: string;
  adminName: string;
  conversationId?: string | null;
  sessionId?: string | null;
  actionType: "summary" | "suggest_response" | "analyze_request" | "custom_prompt";
  adminPrompt: string;
  copilotContent: string;
  suggestedCustomerReply?: string | null;
  model?: SupportedGeminiModel;
  toolsUsed?: AdminCopilotToolName[];
  requestId: string;
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
}): Promise<{
  session: AdminCopilotSession;
  adminMessage: AdminCopilotMessage;
  copilotMessage: AdminCopilotMessage;
}> {
  const now = new Date();
  const resolvedSessionId =
    params.sessionId && params.sessionId.trim()
      ? params.sessionId.trim()
      : params.conversationId
      ? `copilot_${params.conversationId}_${params.adminId}`
      : `copilot_general_${params.adminId}`;

  const sessionRef = paths.adminSession(params.businessId, resolvedSessionId);
  const sessionSnap = await sessionRef.get();

  const session: AdminCopilotSession = {
    id: resolvedSessionId,
    businessId: params.businessId,
    adminId: params.adminId,
    adminName: params.adminName,
    conversationId: params.conversationId || null,
    title: sessionSnap.exists
      ? String(sessionSnap.data()?.title || "Copiloto de Soporte")
      : params.conversationId
      ? `Copiloto - Conversacion ${params.conversationId.slice(-6)}`
      : "Copiloto General",
    createdAt: sessionSnap.exists ? sessionSnap.data()?.createdAt || now : now,
    updatedAt: now,
  };

  await sessionRef.set(session, { merge: true });

  const adminMsgId = `cmsg_admin_${params.requestId}`;
  const copilotMsgId = `cmsg_ai_${params.requestId}`;
  const msgsColl = paths.adminSessionMessages(params.businessId, resolvedSessionId);

  const model =
    params.model && SUPPORTED_MODELS.includes(params.model)
      ? params.model
      : "gemini-2.5-flash";

  const adminMessage: AdminCopilotMessage = {
    id: adminMsgId,
    sessionId: resolvedSessionId,
    businessId: params.businessId,
    senderId: params.adminId,
    senderType: "ADMIN",
    actionType: params.actionType,
    content: params.adminPrompt,
    createdAt: now,
  };

  const copilotMessage: AdminCopilotMessage = {
    id: copilotMsgId,
    sessionId: resolvedSessionId,
    businessId: params.businessId,
    senderId: "gemini-admin-copilot",
    senderType: "COPILOT",
    actionType: params.actionType,
    content: params.copilotContent,
    suggestedCustomerReply: params.suggestedCustomerReply || null,
    metadata: {
      model,
      toolsUsed: params.toolsUsed || [],
      requestId: params.requestId,
      conversationId: params.conversationId || undefined,
      promptTokens: params.promptTokens,
      completionTokens: params.completionTokens,
      totalTokens: params.totalTokens,
    },
    createdAt: now,
  };

  await Promise.all([
    msgsColl.doc(adminMsgId).set(adminMessage),
    msgsColl.doc(copilotMsgId).set(copilotMessage),
    recordAIUsageMetrics({
      businessId: params.businessId,
      model,
      copilotRequestCount: 1,
      toolExecutionCount: params.toolsUsed ? params.toolsUsed.length : 0,
      promptTokens: params.promptTokens,
      completionTokens: params.completionTokens,
      totalTokens: params.totalTokens,
    }),
  ]);

  return { session, adminMessage, copilotMessage };
}

export async function lookupRelevantCatalogContext(
  businessId: string,
  textQuery: string
) {
  const [bizSnap, productsSnap, servicesSnap, knowledgeEntries] = await Promise.all([
    paths.business(businessId).get(),
    paths.products(businessId).limit(80).get(),
    paths.services(businessId).limit(50).get(),
    fetchActiveKnowledge(businessId),
  ]);

  const bizData = bizSnap.exists ? bizSnap.data() || {} : {};
  const currency = String(bizData.settings?.currency || "MXN");
  const tokens = textQuery
    .toLowerCase()
    .split(/\s+/)
    .filter((t) => t.length >= 2);

  const relevantProducts = productsSnap.docs
    .filter((d) => d.data().isActive !== false)
    .map((d) => sanitizePublicProduct(d.data(), d.id, currency))
    .filter((p) => {
      if (tokens.length === 0) return true;
      const text = `${p.name} ${p.sku} ${p.category} ${JSON.stringify(
        p.attributes
      )}`.toLowerCase();
      return tokens.some((t) => text.includes(t));
    })
    .slice(0, 6);

  const relevantServices = servicesSnap.docs
    .map((d) => sanitizePublicService(d.data(), d.id, currency))
    .filter((s) => s.isAvailable)
    .slice(0, 5);

  return {
    businessName: String(bizData.name || "Negocio"),
    currency,
    relevantProducts,
    relevantServices,
    policies: knowledgeEntries.slice(0, 6),
  };
}
