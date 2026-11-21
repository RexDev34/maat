import { SupportedGeminiModel } from "./types";
import { db, FieldValue, getCurrentMonthPeriodKey, paths } from "./firestore";

export function estimateCostUsd(
  model: SupportedGeminiModel,
  promptTokens = 0,
  completionTokens = 0
): number {
  const safePrompt = Math.max(0, promptTokens);
  const safeCompletion = Math.max(0, completionTokens);
  if (safePrompt === 0 && safeCompletion === 0) return 0;

  const rates: Record<SupportedGeminiModel, { inputPer1M: number; outputPer1M: number }> = {
    "gemini-2.5-flash": { inputPer1M: 0.15, outputPer1M: 0.6 },
    "gemini-2.5-pro": { inputPer1M: 1.25, outputPer1M: 10.0 },
    "gemini-2.5-flash-lite": { inputPer1M: 0.075, outputPer1M: 0.3 },
    "gemini-2.0-flash": { inputPer1M: 0.1, outputPer1M: 0.4 },
  };

  const rate = rates[model] || rates["gemini-2.5-flash"];
  const cost =
    (safePrompt / 1_000_000) * rate.inputPer1M +
    (safeCompletion / 1_000_000) * rate.outputPer1M;

  return Math.round(cost * 1_000_000) / 1_000_000;
}

export async function recordAIUsageMetrics(params: {
  businessId: string;
  model?: SupportedGeminiModel;
  newConversation?: boolean;
  customerMessageCount?: number;
  aiReplyCount?: number;
  adminReplyCount?: number;
  copilotRequestCount?: number;
  toolExecutionCount?: number;
  humanTakeoverCount?: number;
  unansweredCount?: number;
  latencyMs?: number;
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
}): Promise<void> {
  const period = getCurrentMonthPeriodKey();
  const usageRef = paths.aiUsage(params.businessId, period);
  const modelKey = params.model || "gemini-2.5-flash";

  const promptTokens = typeof params.promptTokens === "number" ? Math.max(0, params.promptTokens) : 0;
  const completionTokens =
    typeof params.completionTokens === "number" ? Math.max(0, params.completionTokens) : 0;
  const totalTokens =
    typeof params.totalTokens === "number"
      ? Math.max(0, params.totalTokens)
      : promptTokens + completionTokens;
  const costDelta = estimateCostUsd(modelKey, promptTokens, completionTokens);

  await db.runTransaction(async (tx) => {
    const snap = await tx.get(usageRef);
    const existing = snap.exists ? snap.data() || {} : {};
    const byModel = existing.byModel || {};
    const existingModel = byModel[modelKey] || {
      requests: 0,
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      estimatedCostUsd: 0,
    };

    const modelRequestsDelta = (params.aiReplyCount || 0) + (params.copilotRequestCount || 0);
    if (modelRequestsDelta > 0 || totalTokens > 0) {
      byModel[modelKey] = {
        requests: (existingModel.requests || 0) + modelRequestsDelta,
        promptTokens: (existingModel.promptTokens || 0) + promptTokens,
        completionTokens: (existingModel.completionTokens || 0) + completionTokens,
        totalTokens: (existingModel.totalTokens || 0) + totalTokens,
        estimatedCostUsd:
          Math.round(((existingModel.estimatedCostUsd || 0) + costDelta) * 1_000_000) / 1_000_000,
      };
    }

    tx.set(
      usageRef,
      {
        id: period,
        businessId: params.businessId,
        period,
        totalConversations: (existing.totalConversations || 0) + (params.newConversation ? 1 : 0),
        activeConversations: existing.activeConversations || 0,
        aiManagedConversations: existing.aiManagedConversations || 0,
        humanManagedConversations: existing.humanManagedConversations || 0,
        aiAssistedConversations: existing.aiAssistedConversations || 0,
        humanTakeoverCount:
          (existing.humanTakeoverCount || 0) + (params.humanTakeoverCount || 0),
        totalCustomerMessages:
          (existing.totalCustomerMessages || 0) + (params.customerMessageCount || 0),
        totalAiReplies: (existing.totalAiReplies || 0) + (params.aiReplyCount || 0),
        totalAdminReplies: (existing.totalAdminReplies || 0) + (params.adminReplyCount || 0),
        totalCopilotRequests:
          (existing.totalCopilotRequests || 0) + (params.copilotRequestCount || 0),
        toolExecutionCount:
          (existing.toolExecutionCount || 0) + (params.toolExecutionCount || 0),
        unansweredQuestionsCount:
          (existing.unansweredQuestionsCount || 0) + (params.unansweredCount || 0),
        totalResponseTimeMs:
          (existing.totalResponseTimeMs || 0) + (params.latencyMs ? Math.max(0, params.latencyMs) : 0),
        responseCountForAvg:
          (existing.responseCountForAvg || 0) + (params.latencyMs ? 1 : 0),
        promptTokens: (existing.promptTokens || 0) + promptTokens,
        completionTokens: (existing.completionTokens || 0) + completionTokens,
        totalTokens: (existing.totalTokens || 0) + totalTokens,
        estimatedCostUsd:
          Math.round(((existing.estimatedCostUsd || 0) + costDelta) * 1_000_000) / 1_000_000,
        byModel,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
  });
}
