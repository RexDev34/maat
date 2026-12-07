// GENERADO desde packages/plans/src por scripts/sync-to-functions.mjs. NO EDITAR A MANO.
import { normalizePlanId, type PlanId } from './plans';

/**
 * Parametros tecnicos del asistente de IA por plan (no son limites comerciales: el limite comercial
 * es `aiQueriesPerMonth`, compartido por chat con clientes, copiloto e IA de decisiones).
 */
export interface AIRuntimeSettings {
  functionCallingAllowed: boolean;
  customInstructionsAllowed: boolean;
  maxActiveConversations: number;
  maxKnowledgeEntries: number;
  maxToolCallsPerTurn: number;
  maxContextMessages: number;
}

export const AI_RUNTIME_SETTINGS: Readonly<Record<PlanId, Readonly<AIRuntimeSettings>>> = Object.freeze({
  free: Object.freeze({
    functionCallingAllowed: true, customInstructionsAllowed: false, maxActiveConversations: 25,
    maxKnowledgeEntries: 10, maxToolCallsPerTurn: 3, maxContextMessages: 12,
  }),
  starter: Object.freeze({
    functionCallingAllowed: true, customInstructionsAllowed: false, maxActiveConversations: 150,
    maxKnowledgeEntries: 50, maxToolCallsPerTurn: 3, maxContextMessages: 16,
  }),
  pro: Object.freeze({
    functionCallingAllowed: true, customInstructionsAllowed: true, maxActiveConversations: 2000,
    maxKnowledgeEntries: 250, maxToolCallsPerTurn: 4, maxContextMessages: 20,
  }),
  enterprise: Object.freeze({
    functionCallingAllowed: true, customInstructionsAllowed: true, maxActiveConversations: 100000,
    maxKnowledgeEntries: 5000, maxToolCallsPerTurn: 5, maxContextMessages: 30,
  }),
});

export function getAIRuntimeSettings(planId: PlanId): AIRuntimeSettings {
  return { ...AI_RUNTIME_SETTINGS[normalizePlanId(planId)] };
}
