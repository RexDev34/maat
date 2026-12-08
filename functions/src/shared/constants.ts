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
  "gemini-2.5-flash",
  "gemini-2.5-pro",
  "gemini-2.5-flash-lite",
  "gemini-2.0-flash",
];

/**
 * Modelo permitido para el chat con clientes. El cliente web elige el modelo, asi que se recorta:
 * solo `gemini-2.5-flash-lite` se respeta; cualquier otro valor (incluido `gemini-2.5-pro`) es flash.
 */
export function clampCustomerModel(requested: unknown): "gemini-2.5-flash" | "gemini-2.5-flash-lite" {
  return requested === "gemini-2.5-flash-lite" ? "gemini-2.5-flash-lite" : "gemini-2.5-flash";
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
  MAX_IMAGES_PER_MESSAGE: 2,
  MAX_IMAGES_PER_DAY: 10,
  MAX_COMPRESSED_IMAGE_BYTES: 450 * 1024,
} as const;
