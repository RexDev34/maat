import { onCall } from "firebase-functions/v2/https";
import { AIConfig } from "../shared/types";
import {
  ALL_CUSTOMER_TOOLS,
  CALLABLE_OPTIONS,
} from "../shared/constants";
import { paths } from "../shared/firestore";
import { invalidateServerCache } from "../shared/cache";
import {
  verifySuperAdmin,
  writeAuditEvent,
} from "../security/authorization";
import {
  requireNonEmptyString,
  validateAndSanitizeAIConfig,
} from "../security/validation";
import { resolveBusinessPlanAndLimits } from "../security/entitlements";

export const updateAIConfig = onCall(CALLABLE_OPTIONS, async (request) => {
  const data = request.data || {};
  const businessId = requireNonEmptyString(data.businessId, "businessId", 128);

  // Only platform SUPER_ADMIN can update AI Configuration
  const member = await verifySuperAdmin(request);
  const { plan, limits } = await resolveBusinessPlanAndLimits(businessId);

  const rawConfig = (data.config || {}) as Partial<AIConfig>;
  const sanitized = validateAndSanitizeAIConfig(rawConfig, businessId);

  // If custom instructions are not allowed on FREE tier, keep default instructions
  if (!limits.customInstructionsAllowed && sanitized.businessInstructions) {
    delete sanitized.businessInstructions;
  }

  const configRef = paths.aiConfig(businessId);
  const existingSnap = await configRef.get();
  const now = new Date();

  const defaults: AIConfig = {
    businessId,
    enabled: true,
    model: "gemini-3.5-flash-lite",
    language: "es",
    temperature: 0.2,
    maxOutputTokens: 768,
    automaticReplies: true,
    humanIntervention: {
      autoEscalateOnUncertainty: true,
      autoEscalateOnComplaint: true,
      notifyAdminsOnHandoff: true,
    },
    dynamicKnowledge: true,
    enabledTools: [...ALL_CUSTOMER_TOOLS],
    businessInstructions:
      "Atiende con cortesia y precision usando unicamente los datos verificados del negocio en Firestore. Nunca inventes precios, disponibilidad, compatibilidad ni confirmaciones de pedidos.",
    greetingMessage: "Hola. Soy el asistente virtual del negocio. Como puedo ayudarte hoy?",
    fallbackMessage:
      "No cuento con informacion verificada para responder con certeza. Solicito el apoyo de un asesor humano.",
    // Chat de la app: respuestas redactadas por IA. Apagado por defecto (plantillas de siempre).
    assistantRedaction: false,
    createdAt: existingSnap.exists ? existingSnap.data()?.createdAt || now : now,
    updatedAt: now,
    updatedBy: member.uid,
  };

  const mergedConfig: AIConfig = {
    ...defaults,
    ...(existingSnap.exists ? (existingSnap.data() as Partial<AIConfig>) : {}),
    ...sanitized,
    businessId,
    updatedAt: now,
    updatedBy: member.uid,
  };

  await configRef.set(mergedConfig, { merge: true });
  invalidateServerCache(`ai_config:${businessId}`);

  await writeAuditEvent({
    businessId,
    actorUid: member.uid,
    actorType: "ADMIN",
    action: "AI_CONFIG_UPDATED",
    metadata: {
      plan,
      enabled: mergedConfig.enabled,
      model: mergedConfig.model,
      enabledToolsCount: mergedConfig.enabledTools.length,
      assistantRedaction: mergedConfig.assistantRedaction === true,
    },
  });

  return { config: mergedConfig, plan, limits };
});
