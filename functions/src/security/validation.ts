import { AIConfig } from "../shared/types";
import {
  ALL_CUSTOMER_TOOLS,
  CHAT_LIMITS,
  SUPPORTED_MODELS,
} from "../shared/constants";
import { invalidArgumentError } from "../shared/errors";

export function requireNonEmptyString(
  value: unknown,
  fieldName: string,
  maxLength = 500
): string {
  if (typeof value !== "string") {
    invalidArgumentError(`El campo "${fieldName}" es obligatorio y debe ser texto.`);
  }
  const trimmed = value.trim();
  if (!trimmed) {
    invalidArgumentError(`El campo "${fieldName}" no puede estar vacio.`);
  }
  if (trimmed.length > maxLength) {
    invalidArgumentError(
      `El campo "${fieldName}" excede la longitud maxima de ${maxLength} caracteres.`
    );
  }
  return trimmed;
}

export function validateMessageContent(content: unknown): string {
  return requireNonEmptyString(content, "content", CHAT_LIMITS.MAX_MESSAGE_LENGTH);
}

export function validateRequestId(requestId: unknown): string {
  const clean = requireNonEmptyString(requestId, "requestId", 128);
  if (!/^[a-zA-Z0-9._:-]+$/.test(clean)) {
    invalidArgumentError("El campo requestId contiene caracteres no permitidos.");
  }
  return clean;
}

export function validateAndSanitizeAIConfig(
  input: Partial<AIConfig>,
  businessId: string
): Partial<AIConfig> {
  const sanitized: Partial<AIConfig> = { businessId };

  if (input.enabled !== undefined) {
    if (typeof input.enabled !== "boolean") {
      invalidArgumentError("enabled debe ser booleano.");
    }
    sanitized.enabled = input.enabled;
  }

  if (input.model !== undefined) {
    if (!SUPPORTED_MODELS.includes(input.model)) {
      invalidArgumentError(`Modelo Gemini no soportado: ${input.model}`);
    }
    sanitized.model = input.model;
  }

  if (input.language !== undefined) {
    if (input.language !== "es" && input.language !== "en") {
      invalidArgumentError("language debe ser 'es' o 'en'.");
    }
    sanitized.language = input.language;
  }

  if (input.temperature !== undefined) {
    if (
      typeof input.temperature !== "number" ||
      Number.isNaN(input.temperature) ||
      input.temperature < 0 ||
      input.temperature > 1
    ) {
      invalidArgumentError("temperature debe ser un numero entre 0 y 1.");
    }
    sanitized.temperature = Math.round(input.temperature * 100) / 100;
  }

  if (input.maxOutputTokens !== undefined) {
    if (
      typeof input.maxOutputTokens !== "number" ||
      !Number.isInteger(input.maxOutputTokens) ||
      input.maxOutputTokens < 64 ||
      input.maxOutputTokens > 4096
    ) {
      invalidArgumentError("maxOutputTokens debe ser un entero entre 64 y 4096.");
    }
    sanitized.maxOutputTokens = input.maxOutputTokens;
  }

  if (input.automaticReplies !== undefined) {
    sanitized.automaticReplies = Boolean(input.automaticReplies);
  }

  if (input.dynamicKnowledge !== undefined) {
    sanitized.dynamicKnowledge = Boolean(input.dynamicKnowledge);
  }

  if (input.assistantRedaction !== undefined) {
    if (typeof input.assistantRedaction !== "boolean") {
      invalidArgumentError("assistantRedaction debe ser booleano.");
    }
    sanitized.assistantRedaction = input.assistantRedaction;
  }

  if (input.humanIntervention !== undefined) {
    sanitized.humanIntervention = {
      autoEscalateOnUncertainty: Boolean(input.humanIntervention.autoEscalateOnUncertainty),
      autoEscalateOnComplaint: Boolean(input.humanIntervention.autoEscalateOnComplaint),
      notifyAdminsOnHandoff: Boolean(input.humanIntervention.notifyAdminsOnHandoff),
    };
  }

  if (input.enabledTools !== undefined) {
    if (!Array.isArray(input.enabledTools)) {
      invalidArgumentError("enabledTools debe ser un arreglo.");
    }
    const invalidTools = input.enabledTools.filter((t) => !ALL_CUSTOMER_TOOLS.includes(t));
    if (invalidTools.length > 0) {
      invalidArgumentError(`Herramientas invalidas: ${invalidTools.join(", ")}`);
    }
    sanitized.enabledTools = Array.from(new Set(input.enabledTools));
  }

  if (input.businessInstructions !== undefined) {
    if (
      typeof input.businessInstructions !== "string" ||
      input.businessInstructions.length > CHAT_LIMITS.MAX_BUSINESS_INSTRUCTIONS_LENGTH
    ) {
      invalidArgumentError(
        `businessInstructions debe ser texto de hasta ${CHAT_LIMITS.MAX_BUSINESS_INSTRUCTIONS_LENGTH} caracteres.`
      );
    }
    sanitized.businessInstructions = input.businessInstructions.trim();
  }

  if (input.greetingMessage !== undefined) {
    sanitized.greetingMessage = String(input.greetingMessage).trim().slice(0, 500);
  }

  if (input.fallbackMessage !== undefined) {
    sanitized.fallbackMessage = String(input.fallbackMessage).trim().slice(0, 500);
  }

  return sanitized;
}
