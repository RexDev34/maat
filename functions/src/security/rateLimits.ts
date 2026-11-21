import { db } from "../shared/firestore";
import { CHAT_LIMITS } from "../shared/constants";
import { resourceExhaustedError } from "../shared/errors";

/**
 * Enforces sliding-window rate limits per actor and action in Firestore.
 */
export async function enforceRateLimit(params: {
  businessId: string;
  actorUid: string;
  bucket: "customer_message" | "ai_commit" | "business_tool" | "admin_copilot";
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
      : CHAT_LIMITS.MAX_COPILOT_CALLS_PER_WINDOW;

  const maxRequests = params.maxRequests || defaultMax;
  const nowMs = Date.now();
  const docId = `${params.businessId}_${params.actorUid}_${params.bucket}`;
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
    tx.set(
      rateRef,
      {
        businessId: params.businessId,
        actorUid: params.actorUid,
        bucket: params.bucket,
        timestamps,
        updatedAt: new Date(nowMs),
      },
      { merge: true }
    );
  });
}
