import { SupportedGeminiModel } from "./types";
import { FieldValue, getCurrentMonthPeriodKey, paths } from "./firestore";

export function estimateCostUsd(
  model: SupportedGeminiModel,
  promptTokens = 0,
  completionTokens = 0
): number {
  const safePrompt = Math.max(0, promptTokens);
  const safeCompletion = Math.max(0, completionTokens);
  if (safePrompt === 0 && safeCompletion === 0) return 0;

  const rates: Record<SupportedGeminiModel, { inputPer1M: number; outputPer1M: number }> = {
    "gemini-3.8-flash": { inputPer1M: 0.15, outputPer1M: 0.6 },
    "gemini-3.5-flash-lite": { inputPer1M: 0.075, outputPer1M: 0.3 },
    "gemini-2.5-flash": { inputPer1M: 0.15, outputPer1M: 0.6 },
    "gemini-2.5-pro": { inputPer1M: 1.25, outputPer1M: 10.0 },
    "gemini-2.5-flash-lite": { inputPer1M: 0.075, outputPer1M: 0.3 },
    "gemini-2.0-flash": { inputPer1M: 0.1, outputPer1M: 0.4 },
  };

  const rate = rates[model] || rates["gemini-3.8-flash"];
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
  const modelKey = params.model || "gemini-3.8-flash";

  const promptTokens = typeof params.promptTokens === "number" ? Math.max(0, params.promptTokens) : 0;
  const completionTokens =
    typeof params.completionTokens === "number" ? Math.max(0, params.completionTokens) : 0;
  const totalTokens =
    typeof params.totalTokens === "number"
      ? Math.max(0, params.totalTokens)
      : promptTokens + completionTokens;
  const costDelta = estimateCostUsd(modelKey, promptTokens, completionTokens);
  const latencyDelta = params.latencyMs ? Math.max(0, params.latencyMs) : 0;
  const modelRequestsDelta = (params.aiReplyCount || 0) + (params.copilotRequestCount || 0);

  const payload: Record<string, unknown> = {
    id: period,
    businessId: params.businessId,
    period,
    updatedAt: FieldValue.serverTimestamp(),
  };

  const counterDeltas: Array<[string, number]> = [
    ["totalConversations", params.newConversation ? 1 : 0],
    ["humanTakeoverCount", params.humanTakeoverCount || 0],
    ["totalCustomerMessages", params.customerMessageCount || 0],
    ["totalAiReplies", params.aiReplyCount || 0],
    ["totalAdminReplies", params.adminReplyCount || 0],
    ["totalCopilotRequests", params.copilotRequestCount || 0],
    ["toolExecutionCount", params.toolExecutionCount || 0],
    ["unansweredQuestionsCount", params.unansweredCount || 0],
    ["totalResponseTimeMs", latencyDelta],
    ["responseCountForAvg", latencyDelta > 0 ? 1 : 0],
    ["promptTokens", promptTokens],
    ["completionTokens", completionTokens],
    ["totalTokens", totalTokens],
    ["estimatedCostUsd", costDelta],
  ];

  for (const [field, delta] of counterDeltas) {
    if (delta > 0) {
      payload[field] = FieldValue.increment(delta);
    }
  }

  if (modelRequestsDelta > 0 || totalTokens > 0 || costDelta > 0) {
    const modelUpdate: Record<string, unknown> = {};
    if (modelRequestsDelta > 0) modelUpdate.requests = FieldValue.increment(modelRequestsDelta);
    if (promptTokens > 0) modelUpdate.promptTokens = FieldValue.increment(promptTokens);
    if (completionTokens > 0) modelUpdate.completionTokens = FieldValue.increment(completionTokens);
    if (totalTokens > 0) modelUpdate.totalTokens = FieldValue.increment(totalTokens);
    if (costDelta > 0) modelUpdate.estimatedCostUsd = FieldValue.increment(costDelta);
    payload.byModel = { [modelKey]: modelUpdate };
  }

  await usageRef.set(payload, { merge: true });
}
