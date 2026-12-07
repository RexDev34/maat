import { AIEntitlementLimits } from "../shared/types";
import { getAIRuntimeSettings, type PlanId } from "../shared/plans";
import { consumeQuota } from "../plans/usage";
import { limitsOf, loadTenant, planIdOf, type DocData } from "../plans/tenant";

/**
 * Limites de IA del negocio. El limite comercial es `aiQueriesPerMonth` del tenant (tabla de
 * @maat/plans + add-ons), compartido por chat con clientes, copiloto e IA de decisiones.
 */
export async function resolveBusinessPlanAndLimits(
  businessId: string,
  _preloadedBusinessData?: Record<string, unknown>
): Promise<{ plan: PlanId; limits: AIEntitlementLimits }> {
  const { data } = await loadTenant(businessId);
  const plan = planIdOf(data as DocData);
  const aiQueries = limitsOf(data as DocData).aiQueriesPerMonth;
  const runtime = getAIRuntimeSettings(plan);
  const monthly = aiQueries === -1 ? Number.MAX_SAFE_INTEGER : aiQueries;
  return {
    plan,
    limits: {
      aiChatEnabled: true,
      adminCopilotEnabled: true,
      ...runtime,
      monthlyAiReplies: monthly,
      monthlyCopilotRequests: monthly,
    },
  };
}

/**
 * Consume una consulta de IA del periodo (transaccion sobre businesses/{tenant}/usage/current).
 * Si no hay cupo lanza `resource-exhausted` con mensaje en espanol y no llama al modelo.
 */
export async function enforceAIEntitlementQuota(
  businessId: string,
  _operation: "AI_REPLY" | "COPILOT_REQUEST" | "DECISION_AI",
  _preloadedBusinessData?: Record<string, unknown>
): Promise<{ plan: PlanId; limits: AIEntitlementLimits }> {
  await consumeQuota(businessId, "aiQueries", 1);
  return resolveBusinessPlanAndLimits(businessId);
}
