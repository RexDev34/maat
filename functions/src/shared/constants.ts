import { CustomerToolName, SupportedGeminiModel } from "./types";

export const CALLABLE_OPTIONS = {
  region: "us-central1",
  minInstances: 0,
  maxInstances: 10,
  concurrency: 40,
  timeoutSeconds: 60,
  memory: "256MiB" as const,
  enforceAppCheck: process.env.ENFORCE_APP_CHECK === "true",
};

export const SUPPORTED_MODELS: readonly SupportedGeminiModel[] = [
  "gemini-3.5-flash-lite",
  "gemini-3.8-flash",
];

/**
 * Modelo permitido para el chat con clientes. El cliente web elige el modelo, asi que se recorta:
 * solo `gemini-3.8-flash` se respeta; cualquier otro valor cae al mas barato.
 */
export function clampCustomerModel(requested: unknown): "gemini-3.5-flash-lite" | "gemini-3.8-flash" {
  return requested === "gemini-3.8-flash" ? "gemini-3.8-flash" : "gemini-3.5-flash-lite";
}

export const ALL_CUSTOMER_TOOLS: readonly CustomerToolName[] = [
  "searchProducts",
  "getProductDetails",
  "checkStock",
  "getProductPrice",
  "checkCompatibility",
  "searchServices",
  "checkServiceAvailability",
  "getBusinessInfo",
  "requestHumanAssistance",
];

export const CHAT_LIMITS = {
  MAX_MESSAGE_LENGTH: 4000,
  MAX_BUSINESS_INSTRUCTIONS_LENGTH: 3000,
  MAX_TOOL_CALLS_PER_TURN: 4,
  MAX_CONTEXT_MESSAGES: 20,
  RATE_LIMIT_WINDOW_MS: 60_000,
  MAX_CUSTOMER_MESSAGES_PER_WINDOW: 15,
  MAX_AI_COMMITS_PER_WINDOW: 15,
  MAX_TOOL_CALLS_PER_WINDOW: 30,
  MAX_COPILOT_CALLS_PER_WINDOW: 20,
  /** Por cliente y negocio, con respuesta automatica. */
  MAX_CUSTOMER_MESSAGES_PER_DAY: 40,
  /** Consultas de IA del negocio que un solo cliente puede abrir al dia. */
  MAX_CUSTOMER_AI_WINDOWS_PER_DAY: 2,
  MAX_IMAGES_PER_MESSAGE: 2,
  MAX_IMAGES_PER_DAY: 10,
  MAX_COMPRESSED_IMAGE_BYTES: 450 * 1024,
} as const;
