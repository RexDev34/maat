import { db } from "../shared/firestore";
import { CHAT_LIMITS } from "../shared/constants";
import { resourceExhaustedError } from "../shared/errors";

export type RateLimitBucket =
  | "customer_message"
  | "ai_commit"
  | "business_tool"
  | "admin_copilot"
  | "review_submit"
  | "tracking_lookup"
  | "payment_sheet"
  | "chat_poll"
  | "client_qr_lookup";

/**
 * High-frequency / read-only buckets are rate-limited in warm instance memory
 * to avoid paying 2 Firestore operations (read + write transaction) on every read/poll.
 */
const IN_MEMORY_BUCKETS = new Set<RateLimitBucket>([
  "chat_poll",
  "business_tool",
  "tracking_lookup",
]);

/**
 * Interactive write buckets use hybrid rate limiting:
 * - Fast 0-read/0-write warm-memory sliding window for normal traffic
 * - Escalates to strict cross-instance Firestore transaction once usage crosses 60% of window limit
 * Financial & abuse-sensitive buckets (`payment_sheet`, `review_submit`) always enforce Firestore transactions.
 */
const HYBRID_BUCKETS = new Set<RateLimitBucket>([
  "customer_message",
  "ai_commit",
  "admin_copilot",
  "client_qr_lookup",
]);

const MAX_MEMORY_KEYS = 2000;
const memoryWindows = new Map<string, number[]>();

function enforceInMemoryRateLimit(
  key: string,
  bucket: RateLimitBucket,
  maxRequests: number,
  windowMs: number,
  nowMs: number
): number {
  const existing = memoryWindows.get(key) || [];
  const active = existing.filter((ts) => nowMs - ts < windowMs);

  if (active.length >= maxRequests) {
    memoryWindows.set(key, active);
    resourceExhaustedError(
      `Limite de solicitudes excedido para ${bucket}. Intenta de nuevo en unos segundos.`,
      { bucket, maxRequests, windowMs }
    );
  }

  active.push(nowMs);
  if (memoryWindows.has(key)) {
    memoryWindows.delete(key);
  } else if (memoryWindows.size >= MAX_MEMORY_KEYS) {
    const oldestKey = memoryWindows.keys().next().value;
    if (oldestKey) memoryWindows.delete(oldestKey);
  }
  memoryWindows.set(key, active);
  return active.length;
}

/**
 * Enforces sliding-window rate limits per actor and action.
 * Uses zero-cost warm-memory windows for read-only/poll buckets and
 * transactional Firestore windows for sensitive write/billing buckets.
 */
export async function enforceRateLimit(params: {
  businessId: string;
  actorUid: string;
  bucket: RateLimitBucket;
  maxRequests?: number;
  windowMs?: number;
}): Promise<void> {
  const windowMs = params.windowMs || CHAT_LIMITS.RATE_LIMIT_WINDOW_MS;
  const defaultMax =
    params.bucket === "customer_message"
      ? CHAT_LIMITS.MAX_CUSTOMER_MESSAGES_PER_WINDOW
      : params.bucket === "ai_commit"
      ? CHAT_LIMITS.MAX_AI_COMMITS_PER_WINDOW
      : params.bucket === "business_tool"
      ? CHAT_LIMITS.MAX_TOOL_CALLS_PER_WINDOW
      : params.bucket === "chat_poll"
      ? 20
      : params.bucket === "review_submit"
      ? 5
      : params.bucket === "payment_sheet"
      ? 10
      : params.bucket === "tracking_lookup"
      ? 20
      : params.bucket === "client_qr_lookup"
      ? 30
      : CHAT_LIMITS.MAX_COPILOT_CALLS_PER_WINDOW;

  const maxRequests = params.maxRequests || defaultMax;
  const nowMs = Date.now();
  const docId = `${params.businessId}_${params.actorUid}_${params.bucket}`;

  if (IN_MEMORY_BUCKETS.has(params.bucket)) {
    enforceInMemoryRateLimit(docId, params.bucket, maxRequests, windowMs, nowMs);
    return;
  }

  if (HYBRID_BUCKETS.has(params.bucket)) {
    const localCount = enforceInMemoryRateLimit(docId, params.bucket, maxRequests, windowMs, nowMs);
    const firestoreEscalationThreshold = Math.max(2, Math.floor(maxRequests * 0.6));
    if (localCount < firestoreEscalationThreshold) {
      return;
    }
  }

  const rateRef = db.collection("rateLimits").doc(docId);

  await db.runTransaction(async (tx) => {
    const snap = await tx.get(rateRef);
    const data = snap.exists ? snap.data() || {} : {};
    const timestamps: number[] = Array.isArray(data.timestamps)
      ? data.timestamps.filter((ts: unknown) => typeof ts === "number" && nowMs - ts < windowMs)
      : [];

    if (timestamps.length >= maxRequests) {
      resourceExhaustedError(
        `Limite de solicitudes excedido para ${params.bucket}. Intenta de nuevo en unos segundos.`,
        { bucket: params.bucket, maxRequests, windowMs }
      );
    }

    timestamps.push(nowMs);
    const ttlMs = Math.max(windowMs * 2, 24 * 60 * 60 * 1000);
    tx.set(
      rateRef,
      {
        businessId: params.businessId,
        actorUid: params.actorUid,
        bucket: params.bucket,
        timestamps,
        updatedAt: new Date(nowMs),
        expiresAt: new Date(nowMs + ttlMs),
      },
      { merge: true }
    );
  });
}

export interface DailyImageQuotaStatus {
  usedToday: number;
  limit: number;
  remainingToday: number;
  dateKey: string;
}

/**
 * Computes YYYY-MM-DD in America/Mexico_City so daily image quotas reset at local midnight.
 */
export function getMexicoDateKey(now: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Mexico_City",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(now);
    const y = parts.find((p) => p.type === "year")?.value;
    const m = parts.find((p) => p.type === "month")?.value;
    const d = parts.find((p) => p.type === "day")?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // Fallback to UTC date
  }
  return now.toISOString().slice(0, 10);
}

/**
 * Pure validation helper for daily image quota (used both in runtime and unit tests).
 */
export function evaluateDailyImageQuota(params: {
  usedToday: number;
  incomingCount: number;
  limit?: number;
  maxPerMessage?: number;
}): { allowed: boolean; nextUsed: number; remainingBefore: number; remainingAfter: number; reason?: string } {
  const limit = params.limit ?? CHAT_LIMITS.MAX_IMAGES_PER_DAY;
  const maxPerMessage = params.maxPerMessage ?? CHAT_LIMITS.MAX_IMAGES_PER_MESSAGE;
  const safeUsed = Math.max(0, Math.floor(params.usedToday || 0));
  const safeIncoming = Math.max(0, Math.floor(params.incomingCount || 0));
  const remainingBefore = Math.max(0, limit - safeUsed);

  if (safeIncoming > maxPerMessage) {
    return {
      allowed: false,
      nextUsed: safeUsed,
      remainingBefore,
      remainingAfter: remainingBefore,
      reason: `Puedes enviar máximo ${maxPerMessage} imágenes por mensaje.`,
    };
  }

  if (safeUsed + safeIncoming > limit) {
    const reason =
      remainingBefore <= 0
        ? `Has alcanzado el límite máximo de ${limit} imágenes analizadas por día sin excepción. Podrás volver a enviar imágenes mañana.`
        : `Solo te ${remainingBefore === 1 ? "queda 1 imagen disponible" : `quedan ${remainingBefore} imágenes disponibles`} hoy (límite máximo de ${limit} al día sin excepción). Quita ${safeIncoming - remainingBefore} para continuar.`;
    return {
      allowed: false,
      nextUsed: safeUsed,
      remainingBefore,
      remainingAfter: remainingBefore,
      reason,
    };
  }

  const nextUsed = safeUsed + safeIncoming;
  return {
    allowed: true,
    nextUsed,
    remainingBefore,
    remainingAfter: Math.max(0, limit - nextUsed),
  };
}

export async function getDailyImageQuotaStatus(
  actorUid: string,
  now: Date = new Date()
): Promise<DailyImageQuotaStatus> {
  const limit = CHAT_LIMITS.MAX_IMAGES_PER_DAY;
  const dateKey = getMexicoDateKey(now);
  const docId = `${actorUid}_${dateKey}`;
  const snap = await db.collection("imageDailyQuotas").doc(docId).get();
  const usedToday = snap.exists ? Math.max(0, Number(snap.data()?.usedCount || 0)) : 0;
  return {
    usedToday,
    limit,
    remainingToday: Math.max(0, limit - usedToday),
    dateKey,
  };
}

/**
 * Atomically enforces the strict global daily cap (10 images/day per user, max 2/message, no exceptions).
 * Enforced inside a Firestore transaction BEFORE invoking any paid multimodal / web-search API.
 */
export async function reserveDailyImageQuota(params: {
  actorUid: string;
  imageCount: number;
  now?: Date;
}): Promise<DailyImageQuotaStatus> {
  const limit = CHAT_LIMITS.MAX_IMAGES_PER_DAY;
  const dateKey = getMexicoDateKey(params.now || new Date());
  const docId = `${params.actorUid}_${dateKey}`;
  const quotaRef = db.collection("imageDailyQuotas").doc(docId);

  return db.runTransaction(async (tx) => {
    const snap = await tx.get(quotaRef);
    const usedToday = snap.exists ? Math.max(0, Number(snap.data()?.usedCount || 0)) : 0;

    const decision = evaluateDailyImageQuota({
      usedToday,
      incomingCount: params.imageCount,
      limit,
      maxPerMessage: CHAT_LIMITS.MAX_IMAGES_PER_MESSAGE,
    });

    if (!decision.allowed) {
      resourceExhaustedError(decision.reason || "Límite diario de imágenes alcanzado.", {
        bucket: "daily_image_quota",
        usedToday,
        limit,
        remainingToday: decision.remainingBefore,
        dateKey,
      });
    }

    const now = new Date();
    tx.set(
      quotaRef,
      {
        actorUid: params.actorUid,
        dateKey,
        usedCount: decision.nextUsed,
        limit,
        updatedAt: now,
        expiresAt: new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000),
      },
      { merge: true }
    );

    return {
      usedToday: decision.nextUsed,
      limit,
      remainingToday: decision.remainingAfter,
      dateKey,
    };
  });
}

/**
 * Contador diario (hora de Mexico) por cliente y negocio. Devuelve false al llegar al tope, sin
 * sumar. Impide que una sola cuenta llene el chat o gaste las consultas de IA del negocio.
 */
export async function reserveCustomerDailyAllowance(params: {
  businessId: string;
  actorUid: string;
  bucket: "daily_message" | "daily_ai_window";
  limit: number;
}): Promise<boolean> {
  const now = new Date();
  const ref = db
    .collection("rateLimits")
    .doc(`${params.businessId}_${params.actorUid}_${params.bucket}_${getMexicoDateKey(now)}`);

  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const count = snap.exists ? Math.max(0, Number(snap.data()?.count || 0)) : 0;
    if (count >= params.limit) return false;
    tx.set(ref, {
      businessId: params.businessId,
      actorUid: params.actorUid,
      bucket: params.bucket,
      count: count + 1,
      updatedAt: now,
      expiresAt: new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000),
    });
    return true;
  });
}
