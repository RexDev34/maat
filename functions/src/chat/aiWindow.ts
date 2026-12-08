import type { DocumentReference, DocumentSnapshot } from "firebase-admin/firestore";
import { FieldValue } from "../shared/firestore";
import { adjustUsage, consumeQuota } from "../plans/usage";

/**
 * Cuota del chat con clientes: una consulta de IA (`aiQueries`) abre una ventana de 24 h en la
 * conversacion. Dentro de la ventana se redactan hasta 40 respuestas; despues, plantillas.
 * La ventana vive en el doc de la conversacion como `aiWindow: { startedAt (ms), replies }`.
 */
export const AI_WINDOW_MS = 24 * 60 * 60 * 1000;
export const AI_WINDOW_MAX_REPLIES = 40;

export interface AIWindowState {
  startedAt: number;
  replies: number;
}

export type WindowDecision = "use" | "open" | "capped";

/** gRPC FAILED_PRECONDITION: el doc cambio desde la lectura (lastUpdateTime no coincide). */
const FAILED_PRECONDITION = 9;

function asWindowState(state: unknown): AIWindowState | null {
  if (!state || typeof state !== "object" || Array.isArray(state)) return null;
  const { startedAt, replies } = state as Record<string, unknown>;
  if (typeof startedAt !== "number" || !Number.isFinite(startedAt)) return null;
  if (typeof replies !== "number" || !Number.isInteger(replies) || replies < 0) return null;
  return { startedAt, replies };
}

/** Estado ausente, corrupto o vencido abre ventana nueva; con el tope alcanzado queda "capped". */
export function decideAIWindow(state: unknown, nowMs: number): WindowDecision {
  const window = asWindowState(state);
  if (!window) return "open";
  if (nowMs - window.startedAt >= AI_WINDOW_MS) return "open";
  if (window.replies >= AI_WINDOW_MAX_REPLIES) return "capped";
  return "use";
}

/**
 * Estado a escribir en el batch del llamador despues de publicar una respuesta redactada.
 * La ventana no cuenta la respuesta al abrirse; esto suma 1 y conserva `startedAt`.
 * Con un estado invalido (no deberia pasar tras un claim) arranca una ventana desde ahora.
 */
export function bumpWindowReplies(state: unknown): AIWindowState {
  const window = asWindowState(state);
  if (!window) return { startedAt: Date.now(), replies: 1 };
  return { startedAt: window.startedAt, replies: window.replies + 1 };
}

function windowOf(snap: DocumentSnapshot): unknown {
  return snap.exists ? snap.get("aiWindow") : undefined;
}

/**
 * Intenta escribir la ventana nueva. Devuelve false si otra solicitud cambio el doc primero.
 * - Doc existente: `update` con precondicion `lastUpdateTime` del snapshot leido.
 * - Doc inexistente (sin updateTime): transaccion que vuelve a decidir y escribe con
 *   `set(..., { merge: true })`, para que el llamador pueda crear el doc despues con set/merge.
 */
async function tryOpenWindow(convRef: DocumentReference, snap: DocumentSnapshot, nowMs: number): Promise<boolean> {
  const aiWindow: AIWindowState = { startedAt: nowMs, replies: 0 };
  if (snap.exists && snap.updateTime) {
    try {
      await convRef.update({ aiWindow }, { lastUpdateTime: snap.updateTime });
      return true;
    } catch (err) {
      if ((err as { code?: unknown }).code === FAILED_PRECONDITION) return false;
      throw err;
    }
  }
  return convRef.firestore.runTransaction(async (tx) => {
    const fresh = await tx.get(convRef);
    if (decideAIWindow(windowOf(fresh), nowMs) !== "open") return false;
    tx.set(convRef, { aiWindow }, { merge: true });
    return true;
  });
}

function isResourceExhausted(err: unknown): boolean {
  return (err as { code?: unknown } | null)?.code === "resource-exhausted";
}

/**
 * Motivo de un claim negado:
 * - `capped`: la ventana vigente llego a su tope (respuestas o intentos); no se cobra.
 * - `no_quota`: el negocio no tiene consultas de IA del mes.
 * - `contention`: otra solicitud cambio el doc dos veces seguidas; se puede reintentar.
 */
export type ClaimDenial = "capped" | "no_quota" | "contention";

export interface ClaimResult {
  granted: boolean;
  opened: boolean;
  /** Solo cuando `granted` es false. */
  reason?: ClaimDenial;
}

/**
 * Decide si la conversacion puede usar IA ahora. Solo cobra (`aiQueries` + 1) quien logra abrir
 * la ventana: si dos mensajes llegan a la vez, el que pierde la precondicion relee y usa la
 * ventana que abrio el otro sin cobrar. Si no hay cuota, deshace la ventana y niega.
 */
export async function claimAIWindow(params: {
  businessId: string;
  convRef: DocumentReference;
  convSnap: DocumentSnapshot;
  nowMs: number;
}): Promise<ClaimResult> {
  const { businessId, convRef, nowMs } = params;
  let snap = params.convSnap;

  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt > 0) snap = await convRef.get();
    const decision = decideAIWindow(windowOf(snap), nowMs);
    if (decision === "use") return { granted: true, opened: false };
    if (decision === "capped") return { granted: false, opened: false, reason: "capped" };
    if (!(await tryOpenWindow(convRef, snap, nowMs))) continue;

    try {
      await consumeQuota(businessId, "aiQueries", 1);
    } catch (err) {
      await convRef.update({ aiWindow: FieldValue.delete() });
      if (isResourceExhausted(err)) return { granted: false, opened: false, reason: "no_quota" };
      throw err;
    }
    return { granted: true, opened: true };
  }
  return { granted: false, opened: false, reason: "contention" };
}

/**
 * Deshace una ventana recien abierta cuya respuesta no se publico: la borra y reembolsa la consulta.
 * Es condicional para no devolver una ventana que otra solicitud ya esta usando: solo actua si la
 * ventana sigue siendo la que se abrio en `openedAt` y nadie ha sumado respuestas. Devuelve true si
 * la libero.
 */
export async function releaseOpenedWindow(
  businessId: string,
  convRef: DocumentReference,
  openedAt: number
): Promise<boolean> {
  const released = await convRef.firestore.runTransaction(async (tx) => {
    const fresh = await tx.get(convRef);
    const raw = windowOf(fresh) as Record<string, unknown> | undefined;
    if (!raw || typeof raw !== "object") return false;
    const replies = typeof raw.replies === "number" ? raw.replies : 0;
    if (raw.startedAt !== openedAt || replies !== 0) return false;
    tx.update(convRef, { aiWindow: FieldValue.delete() });
    return true;
  });
  if (released) await adjustUsage(businessId, "aiQueries", -1);
  return released;
}
