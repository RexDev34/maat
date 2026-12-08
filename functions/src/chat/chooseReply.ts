import { FieldValue } from "firebase-admin/firestore";
import type { AIConfig } from "../shared/ai-chat-types";
import type { ReplyEngineResult, ReplyIntent } from "./mobileReplyEngine";
import type { RedactionInput, RedactionResult } from "./replyRedactor";

export type ReplySource = "ai" | "template";

export interface ReplyChoice {
  text: string;
  source: ReplySource;
  /** La ventana se abrio para esta respuesta y no se publico texto redactado: hay que devolverla. */
  releaseWindow: boolean;
  /** Se llamo a Gemini (salga ai o plantilla): suma 1 a `aiWindow.attempts`. */
  attempted: boolean;
  /**
   * Datos para recordAIUsageMetrics siempre que Gemini cobro tokens de entrada (tambien en una
   * caida a plantilla). `aiReplyCount` es 1 solo si se publico el texto redactado.
   */
  usage?: { promptTokens: number; completionTokens: number; latencyMs: number; aiReplyCount: number };
}

/**
 * Elige entre la respuesta redactada y la plantilla del motor. Logica pura e inyectable:
 * `window` reclama (o reutiliza) la ventana de 24 h y `redact` llama al redactor.
 * - Interruptor apagado, insulto o escalacion: plantilla, sin tocar la ventana.
 * - Sin cuota o error al reclamar: plantilla.
 * - El redactor cae a plantilla: si la ventana se abrio para este mensaje, se marca para liberarla.
 */
export async function chooseReply(params: {
  aiConfig: Pick<AIConfig, "assistantRedaction"> | null;
  engine: ReplyEngineResult;
  window: () => Promise<{ granted: boolean; opened: boolean }>;
  redact: (input: RedactionInput) => Promise<RedactionResult>;
  input: RedactionInput;
}): Promise<ReplyChoice> {
  const { aiConfig, engine } = params;
  const template: ReplyChoice = { text: engine.replyText, source: "template", releaseWindow: false, attempted: false };

  if (aiConfig?.assistantRedaction !== true) return template;
  if (engine.escalateToHuman || engine.intent === "abuse") return template;

  let claim: { granted: boolean; opened: boolean };
  try {
    claim = await params.window();
  } catch (err) {
    console.error("[chooseReply] claimAIWindow fallo; se usa plantilla:", (err as Error)?.message || err);
    return template;
  }
  if (!claim.granted) return template;

  const startedAt = Date.now();
  const result = await params.redact(params.input);
  const usage = (aiReplyCount: number) => ({
    promptTokens: result.promptTokens,
    completionTokens: result.completionTokens,
    latencyMs: Date.now() - startedAt,
    aiReplyCount,
  });
  if (result.source !== "ai") {
    return {
      ...template,
      releaseWindow: claim.opened,
      attempted: true,
      ...(result.promptTokens > 0 ? { usage: usage(0) } : {}),
    };
  }
  return {
    text: result.text,
    source: "ai",
    releaseWindow: false,
    attempted: true,
    usage: usage(1),
  };
}

/**
 * Spec 6.6: la consulta de folio se redacta solo si ya hay ventana activa; no abre una nueva.
 */
export function allowsNewWindow(intent: ReplyIntent): boolean {
  return intent !== "folio";
}

/**
 * Campos extra para el mensaje de la IA y la conversacion. Con el interruptor apagado no agrega
 * nada (documentos identicos a hoy). La cuenta de la ventana usa increment: nunca reescribe
 * `aiWindow` completo desde un snapshot viejo.
 * - Conversacion existente (batch.update): ruta punteada `aiWindow.replies`.
 * - Conversacion nueva (batch.set con merge): mapa anidado, que merge combina con `startedAt`.
 */
export function redactionDocFields(params: {
  redactionOn: boolean;
  source: ReplySource;
  countReply: boolean;
  /** Se llamo a Gemini dentro de la ventana: suma `aiWindow.attempts` en el mismo write. */
  countAttempt?: boolean;
  convExists: boolean;
}): { message: Record<string, unknown>; conversation: Record<string, unknown> } {
  if (!params.redactionOn) return { message: {}, conversation: {} };
  const message = { replySource: params.source };
  const counters: Record<string, FieldValue> = {};
  if (params.countReply) counters.replies = FieldValue.increment(1);
  if (params.countAttempt) counters.attempts = FieldValue.increment(1);
  if (Object.keys(counters).length === 0) return { message, conversation: {} };
  if (!params.convExists) return { message, conversation: { aiWindow: counters } };
  const conversation: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(counters)) conversation[`aiWindow.${k}`] = v;
  return { message, conversation };
}
