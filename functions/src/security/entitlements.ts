import { AIEntitlementLimits } from "../shared/types";
import { getCurrentMonthPeriodKey, paths } from "../shared/firestore";
import { resourceExhaustedError } from "../shared/errors";

export type PlanTier = "FREE" | "STARTER" | "TRIAL" | "PRO" | "ENTERPRISE";

export const PLAN_AI_LIMITS: Record<PlanTier, AIEntitlementLimits> = {
  FREE: {
    aiChatEnabled: true,
    adminCopilotEnabled: true,
    functionCallingAllowed: true,
    customInstructionsAllowed: false,
    monthlyAiReplies: 100,
    monthlyCopilotRequests: 50,
    maxActiveConversations: 25,
    maxKnowledgeEntries: 10,
    maxToolCallsPerTurn: 3,
    maxContextMessages: 12,
  },
  STARTER: {
    aiChatEnabled: true,
    adminCopilotEnabled: true,
    functionCallingAllowed: true,
    customInstructionsAllowed: false,
    monthlyAiReplies: 500,
    monthlyCopilotRequests: 200,
    maxActiveConversations: 150,
    maxKnowledgeEntries: 50,
    maxToolCallsPerTurn: 3,
    maxContextMessages: 16,
  },
  TRIAL: {
    aiChatEnabled: true,
    adminCopilotEnabled: true,
    functionCallingAllowed: true,
    customInstructionsAllowed: true,
    monthlyAiReplies: 500,
    monthlyCopilotRequests: 250,
    maxActiveConversations: 150,
    maxKnowledgeEntries: 50,
    maxToolCallsPerTurn: 4,
    maxContextMessages: 20,
  },
  PRO: {
    aiChatEnabled: true,
    adminCopilotEnabled: true,
    functionCallingAllowed: true,
    customInstructionsAllowed: true,
    monthlyAiReplies: 5000,
    monthlyCopilotRequests: 2500,
    maxActiveConversations: 2000,
    maxKnowledgeEntries: 250,
    maxToolCallsPerTurn: 4,
    maxContextMessages: 20,
  },
  ENTERPRISE: {
    aiChatEnabled: true,
    adminCopilotEnabled: true,
    functionCallingAllowed: true,
    customInstructionsAllowed: true,
    monthlyAiReplies: 100000,
    monthlyCopilotRequests: 50000,
    maxActiveConversations: 100000,
    maxKnowledgeEntries: 5000,
    maxToolCallsPerTurn: 5,
    maxContextMessages: 30,
  },
};

export async function resolveBusinessPlanAndLimits(
  businessId: string,
  preloadedBusinessData?: Record<string, any>
): Promise<{
  plan: PlanTier;
  limits: AIEntitlementLimits;
}> {
  let data = preloadedBusinessData;
  if (!data) {
    const bizSnap = await paths.business(businessId).get();
    data = bizSnap.exists ? bizSnap.data() || {} : {};
  }
  const rawPlan = String(data.plan || data.subscriptionStatus || "FREE").toUpperCase();

  let plan: PlanTier = "FREE";
  if (rawPlan === "STARTER") plan = "STARTER";
  else if (rawPlan === "PRO") plan = "PRO";
  else if (rawPlan === "ENTERPRISE") plan = "ENTERPRISE";
  else if (rawPlan === "TRIAL") plan = "TRIAL";

  return {
    plan,
    limits: PLAN_AI_LIMITS[plan],
  };
}

export async function enforceAIEntitlementQuota(
  businessId: string,
  operation: "AI_REPLY" | "COPILOT_REQUEST",
  preloadedBusinessData?: Record<string, any>
): Promise<{ plan: PlanTier; limits: AIEntitlementLimits }> {
  const { plan, limits } = await resolveBusinessPlanAndLimits(
    businessId,
    preloadedBusinessData
  );
  const period = getCurrentMonthPeriodKey();
  const usageSnap = await paths.aiUsage(businessId, period).get();
  const usage = usageSnap.exists ? usageSnap.data() || {} : {};

  if (operation === "AI_REPLY" && (usage.totalAiReplies || 0) >= limits.monthlyAiReplies) {
    resourceExhaustedError(
      `El negocio alcanzo su cuota mensual de ${limits.monthlyAiReplies} respuestas de IA en el plan ${plan}.`,
      { plan, limit: limits.monthlyAiReplies }
    );
  }

  if (
    operation === "COPILOT_REQUEST" &&
    (usage.totalCopilotRequests || 0) >= limits.monthlyCopilotRequests
  ) {
    resourceExhaustedError(
      `El negocio alcanzo su cuota mensual de ${limits.monthlyCopilotRequests} consultas al copiloto en el plan ${plan}.`,
      { plan, limit: limits.monthlyCopilotRequests }
    );
  }

  return { plan, limits };
}
