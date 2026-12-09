import { onCall } from "firebase-functions/v2/https";
import * as crypto from "crypto";
import { CALLABLE_OPTIONS, CHAT_LIMITS } from "../shared/constants";
import { db, paths, FieldValue, Timestamp } from "../shared/firestore";
import { getServerCached } from "../shared/cache";
import {
  getCachedAIConfig,
  getCachedActiveProductDocs,
  getCachedBusinessMeta,
  getCachedPublicServiceDocs,
} from "../business-tools/catalogHelpers";
import {
  invalidArgumentError,
  notFoundError,
  permissionDeniedError,
  resourceExhaustedError,
} from "../shared/errors";
import { dispatchChatNotification } from "../notifications/fcm";
import { verifyBusinessMember } from "../security/authorization";
import {
  DailyImageQuotaStatus,
  enforceRateLimit,
  getDailyImageQuotaStatus,
  reserveCustomerDailyAllowance,
  reserveDailyImageQuota,
} from "../security/rateLimits";
import {
  IncomingChatImage,
  analyzePartImagesAndQuote,
  buildPhotoWithoutQuotaReply,
  toPersistedImageAttachments,
  validateIncomingChatImages,
} from "./imagePartAnalyzer";
import {
  ChatMessageMetadata,
  type PriorMessageLike,
  type ReplyEngineResult,
  ServiceOrderLookupRecord,
  extractFolioCandidate,
  formatAssistantDisplayName,
  formatServiceOrderReply,
  generateStructuredReply,
  isAbusiveText,
  normalizeIntentText,
} from "./mobileReplyEngine";
import { appendTurns, readRecentTurns, type RecentTurn } from "./conversationMemory";
import { claimAIWindow, decideAIWindow, releaseOpenedWindow } from "./aiWindow";
import { REDACTION_MODEL, redactReply, type RedactionInput } from "./replyRedactor";
import { allowsNewWindow, chooseReply, redactionDocFields, type ReplyChoice, type ReplySource } from "./chooseReply";
import { recordAIUsageMetrics } from "../shared/usage";
import { resolveBusinessPlanAndLimits } from "../security/entitlements";
import { getAIRuntimeSettings } from "../shared/plans";

/**
 * chatSendCustomerMessage puede analizar fotos (timeout de Gemini de 35 s) y redactar (6 s):
 * 45 s cubre ambos sin cobrar un cuelgue hasta 60 s. Solo para esta funcion del chat.
 */
const CHAT_SEND_CALLABLE_OPTIONS = { ...CALLABLE_OPTIONS, timeoutSeconds: 45 };

const SAFE_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;

async function assertDailyMessageAllowance(businessId: string, actorUid: string): Promise<void> {
  const allowed = await reserveCustomerDailyAllowance({
    businessId,
    actorUid,
    bucket: "daily_message",
    limit: CHAT_LIMITS.MAX_CUSTOMER_MESSAGES_PER_DAY,
  });
  if (!allowed) {
    resourceExhaustedError(
      "Llegaste al límite de mensajes de hoy con este negocio. Podrás escribir de nuevo mañana."
    );
  }
}

/** claimAIWindow con tope diario por cliente: sin cupo propio, la respuesta sale como plantilla. */
async function claimCustomerAIWindow(
  actorUid: string,
  currentWindow: unknown,
  params: Parameters<typeof claimAIWindow>[0]
): ReturnType<typeof claimAIWindow> {
  if (decideAIWindow(currentWindow, params.nowMs) === "open") {
    const allowed = await reserveCustomerDailyAllowance({
      businessId: params.businessId,
      actorUid,
      bucket: "daily_ai_window",
      limit: CHAT_LIMITS.MAX_CUSTOMER_AI_WINDOWS_PER_DAY,
    });
    if (!allowed) return { granted: false, opened: false };
  }
  return claimAIWindow(params);
}

function timingSafeStringEqual(a: string, b: string): boolean {
  if (!a || !b) return false;
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function generateSecureVisitorToken(): string {
  return crypto.randomBytes(32).toString("hex");
}

function resolveRateLimitActor(request: any, token?: string): string {
  if (request.auth?.uid) return request.auth.uid;
  const raw = (token || "anonymous").trim();
  return `guest_${crypto.createHash("sha256").update(raw).digest("hex").slice(0, 16)}`;
}

async function assertMobileConversationAccess(
  request: any,
  businessId: string,
  convData: Record<string, any>,
  suppliedToken?: string
): Promise<void> {
  const uid = request.auth?.uid;
  if (uid && convData.customerId === uid) {
    return;
  }

  const storedVisitorToken =
    typeof convData.visitorToken === "string" ? convData.visitorToken.trim() : "";
  const candidateToken = typeof suppliedToken === "string" ? suppliedToken.trim() : "";
  if (
    storedVisitorToken.length >= 16 &&
    candidateToken.length >= 16 &&
    timingSafeStringEqual(storedVisitorToken, candidateToken)
  ) {
    return;
  }

  if (uid) {
    try {
      await verifyBusinessMember(request, businessId);
      return;
    } catch {
      // fall through
    }
  }

  permissionDeniedError("No autorizado para acceder a esta conversación.");
}

async function resolveBusinessId(slugOrId: string): Promise<string> {
  const clean = slugOrId.trim();
  if (!clean) return "";

  return getServerCached(
    `slug_to_biz:${clean}`,
    async () => {
      // Check canonical business ID and publicProfiles/{slug} in parallel (2 reads)
      const [directDoc, profileDoc] = await Promise.all([
        db.collection("businesses").doc(clean).get(),
        db.collection("publicProfiles").doc(clean).get(),
      ]);
      if (directDoc.exists) return clean;
      if (profileDoc.exists && profileDoc.data()?.businessId) {
        return String(profileDoc.data()!.businessId);
      }

      const querySnap = await db
        .collection("businesses")
        .where("slug", "==", clean)
        .limit(1)
        .get();

      if (!querySnap.empty) return querySnap.docs[0].id;

      return clean;
    },
    10 * 60_000
  );
}

function mapControlModeToMobile(controlMode?: string, status?: string): string {
  if (status === "closed" || status === "resolved") return "closed";
  switch (controlMode) {
    case "HUMAN_ACTIVE":
      return "human";
    case "HUMAN_REQUESTED":
      return "pending_human";
    case "AI_ACTIVE":
    default:
      return "ai";
  }
}

function mapSenderTypeToFrom(senderType?: string): "customer" | "assistant" | "staff" {
  switch ((senderType || "").toUpperCase()) {
    case "AI":
    case "ASSISTANT":
    case "SYSTEM":
      return "assistant";
    case "ADMIN":
    case "STAFF":
      return "staff";
    default:
      return "customer";
  }
}

async function lookupServiceOrderByFolio(
  businessId: string,
  normalizedFolio: string
): Promise<ServiceOrderLookupRecord | null> {
  const ordersCol = db.collection("businesses").doc(businessId).collection("serviceOrders");
  const clean = normalizedFolio.trim().toUpperCase();
  const digitsOnly = clean.replace(/\D/g, "");
  const numericFolio = digitsOnly ? Number.parseInt(digitsOnly, 10) : NaN;

  const candidateValues: Array<string | number> = [clean];
  if (digitsOnly) {
    const unpaddedOs = `OS-${Number.parseInt(digitsOnly, 10)}`;
    if (!candidateValues.includes(unpaddedOs)) candidateValues.push(unpaddedOs);
    if (Number.isFinite(numericFolio) && numericFolio > 0) {
      candidateValues.push(numericFolio);
    }
  }

  for (const candidate of candidateValues) {
    const snap = await ordersCol.where("folio", "==", candidate).limit(1).get();
    if (!snap.empty) {
      const docSnap = snap.docs[0];
      const data = docSnap.data() as Record<string, any>;
      const device = (data.device && typeof data.device === "object" ? data.device : {}) as Record<string, any>;
      const brand = String(device.brand || data.assetBrand || "").trim();
      const model = String(device.model || data.assetModel || "").trim();
      const assetName =
        `${brand} ${model}`.trim() ||
        (typeof data.asset === "string" ? data.asset.trim() : "") ||
        (typeof device.type === "string" ? device.type.trim() : "") ||
        null;
      const formattedFolio =
        typeof data.folio === "number"
          ? `OS-${String(data.folio).padStart(6, "0")}`
          : typeof data.folio === "string" && data.folio.trim()
          ? data.folio.trim()
          : clean;

      return {
        folio: formattedFolio,
        status: typeof data.status === "string" ? data.status : "RECIBIDO",
        serviceName:
          typeof data.serviceName === "string" && data.serviceName.trim()
            ? data.serviceName.trim()
            : null,
        assetName,
        problem:
          typeof device.problemDescription === "string" && device.problemDescription.trim()
            ? device.problemDescription.trim()
            : typeof data.problem === "string" && data.problem.trim()
            ? data.problem.trim()
            : null,
        cancellationReason:
          typeof data.cancellationReason === "string" && data.cancellationReason.trim()
            ? data.cancellationReason.trim()
            : typeof data.cancelReason === "string" && data.cancelReason.trim()
            ? data.cancelReason.trim()
            : null,
      };
    }
  }

  return null;
}

const FAST_NO_CATALOG_INFO_RE =
  /\b(horario|horarios|abierto|abierta|abiertos|abren|cierran|a\s+que\s+hora|ubicacion|direccion|donde\s+estan|donde\s+quedan|como\s+llegar|mapa|maps|calle|sucursal|ubicados|telefono|whatsapp|contacto|correo)\b/i;

/**
 * Generates a natural conversational or catalog-grounded reply from live Firestore data.
 * Skips catalog reads on folio, abuse, or pure business-info queries to minimize latency.
 */
async function generateCatalogGroundedReply(
  businessId: string,
  userQuery: string,
  priorMessages: Array<{ senderType?: string; content?: string; text?: string }> = [],
  customerName?: string | null,
  images: IncomingChatImage[] = [],
  chargePhotoQuota = true
): Promise<ReplyEngineResult & { analysisFailed?: boolean }> {
  const biz = await getCachedBusinessMeta(businessId);
  const businessName = biz.name || "nuestro negocio";

  // Multimodal image analysis + live external web search + local catalog cross-check
  if (images.length > 0) {
    const [productDocs, serviceDocs] = await Promise.all([
      getCachedActiveProductDocs(businessId),
      getCachedPublicServiceDocs(businessId),
    ]);
    return analyzePartImagesAndQuote({
      businessId,
      business: biz,
      userMessage: userQuery,
      customerName,
      images,
      chargeQuota: chargePhotoQuota,
      products: productDocs.map((d) => ({ id: d.id, ...d.data })),
      services: serviceDocs.map((d) => ({ id: d.id, ...d.data })),
    });
  }

  const folioCandidate = extractFolioCandidate(userQuery);
  if (folioCandidate) {
    const order = await lookupServiceOrderByFolio(businessId, folioCandidate).catch(() => null);
    return formatServiceOrderReply({
      customerName,
      businessName,
      requestedFolio: folioCandidate,
      order,
    });
  }

  const norm = normalizeIntentText(userQuery);
  if (isAbusiveText(userQuery) || FAST_NO_CATALOG_INFO_RE.test(norm)) {
    return generateStructuredReply({
      business: biz,
      userQuery,
      customerName,
      priorMessages,
      products: [],
      services: [],
    });
  }

  const [productDocs, serviceDocs] = await Promise.all([
    getCachedActiveProductDocs(businessId),
    getCachedPublicServiceDocs(businessId),
  ]);

  return generateStructuredReply({
    business: biz,
    userQuery,
    customerName,
    priorMessages,
    products: productDocs.map((d) => ({ id: d.id, ...d.data })),
    services: serviceDocs.map((d) => ({ id: d.id, ...d.data })),
  });
}

export const chatStartConversation = onCall(
  CALLABLE_OPTIONS,
  async (request) => {
    const data = (request.data || {}) as {
      slug?: string;
      businessId?: string;
      conversationId?: string;
      messageId?: string;
      message?: string;
      text?: string;
      name?: string;
      phone?: string;
      token?: string;
      images?: unknown;
    };

    const target = (data.businessId || data.slug || "").trim();
    if (!target || target.length > 128) {
      invalidArgumentError("Se requiere businessId o slug válido.");
    }

    const images = validateIncomingChatImages(data.images);
    const persistedAttachments = toPersistedImageAttachments(images);
    const businessId = await resolveBusinessId(target);
    const actorUid = resolveRateLimitActor(request, data.token);
    const convId =
      data.conversationId && SAFE_ID_RE.test(data.conversationId.trim())
        ? data.conversationId.trim()
        : `conv_${crypto.randomBytes(12).toString("hex")}`;
    const convRef = paths.conversation(businessId, convId);
    const nowMs = Date.now();
    const initialText = (data.message || data.text || "")
      .trim()
      .slice(0, CHAT_LIMITS.MAX_MESSAGE_LENGTH);
    const hasPayload = initialText.length > 0 || images.length > 0;
    const previewText =
      initialText ||
      (images.length === 1
        ? "Imagen adjunta para cotización"
        : `${images.length} imágenes adjuntas para cotización`);
    const msgId =
      data.messageId && SAFE_ID_RE.test(data.messageId.trim())
        ? data.messageId.trim()
        : `msg_${nowMs}_${crypto.randomBytes(6).toString("hex")}`;
    const msgRef = paths.messages(businessId, convId).doc(msgId);

    // Parallelize business check, rate limit, conversation read, and idempotency check
    const [bizMeta, existingConv, existingMsgSnap] = await Promise.all([
      getCachedBusinessMeta(businessId),
      convRef.get(),
      hasPayload ? msgRef.get() : Promise.resolve(null),
      enforceRateLimit({
        businessId,
        actorUid,
        bucket: "customer_message",
      }),
    ]);

    let imageQuota: DailyImageQuotaStatus | null = null;
    if (images.length > 0 && !existingMsgSnap?.exists) {
      imageQuota = await reserveDailyImageQuota({
        actorUid,
        imageCount: images.length,
      });
    }

    if (!bizMeta || Object.keys(bizMeta).length === 0) {
      const bizSnap = await paths.business(businessId).get();
      if (!bizSnap.exists) {
        notFoundError("Negocio no encontrado.");
      }
    }

    const customerName = String(data.name || request.auth?.token?.name || "Cliente")
      .trim()
      .slice(0, 120);

    if (
      hasPayload &&
      !existingMsgSnap?.exists &&
      (existingConv.data()?.controlMode || "AI_ACTIVE") === "AI_ACTIVE"
    ) {
      await assertDailyMessageAllowance(businessId, actorUid);
    }

    let resolvedVisitorToken: string | null = null;
    let callerUid: string;
    let currentControlMode = "AI_ACTIVE";

    if (existingConv.exists) {
      const existingData = existingConv.data() || {};
      await assertMobileConversationAccess(request, businessId, existingData, data.token);
      callerUid = request.auth?.uid || String(existingData.customerId || "anon");
      resolvedVisitorToken =
        typeof existingData.visitorToken === "string" ? existingData.visitorToken : null;
      currentControlMode = existingData.controlMode || "AI_ACTIVE";
    } else {
      resolvedVisitorToken =
        typeof data.token === "string" && data.token.trim().length >= 24 && data.token.trim().length <= 128
          ? data.token.trim()
          : generateSecureVisitorToken();
      callerUid =
        request.auth?.uid ||
        `anon_${crypto.createHash("sha256").update(resolvedVisitorToken).digest("hex").slice(0, 16)}`;
    }

    let replyObj: {
      id: string;
      from: "assistant";
      authorName: string;
      text: string;
      at: number;
      metadata?: ChatMessageMetadata;
    } | null = null;

    const batch = db.batch();
    let shouldNotifyStaff = false;

    if (!existingConv.exists) {
      batch.set(convRef, {
        id: convId,
        businessId,
        customerId: callerUid,
        customerName,
        customerPhone: data.phone ? String(data.phone).trim().slice(0, 40) : null,
        visitorToken: resolvedVisitorToken,
        channel: "mobile",
        controlMode: "AI_ACTIVE",
        controlVersion: 1,
        status: "open",
        assignedAdminId: null,
        unreadByAdmin: 0,
        lastMessage: previewText.slice(0, 240),
        lastMessagePreview: previewText.slice(0, 120),
        lastMessageAt: FieldValue.serverTimestamp(),
        typingByCustomerAt: null,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    // Memoria corta: igual que chatSendCustomerMessage, sobre el doc ya leido (cero lecturas extra).
    const priorTurns = existingConv.exists ? existingConv.data()?.recentTurns : undefined;
    const customerTurn: RecentTurn = { role: "customer", text: previewText, at: nowMs };

    if (hasPayload && !existingMsgSnap?.exists) {
      batch.set(msgRef, {
        id: msgId,
        conversationId: convId,
        businessId,
        senderType: "CUSTOMER",
        from: "customer",
        senderId: callerUid,
        authorUid: callerUid,
        authorName: customerName,
        senderName: customerName,
        text: initialText,
        content: initialText,
        ...(persistedAttachments.length > 0 ? { attachments: persistedAttachments } : {}),
        at: nowMs,
        createdAt: Timestamp.fromMillis(nowMs),
      });

      if (currentControlMode === "AI_ACTIVE") {
        const aiResult = await generateCatalogGroundedReply(
          businessId,
          initialText,
          [],
          customerName,
          images
        );
        const aiMsgId = `ai_${Date.now()}_${crypto.randomBytes(6).toString("hex")}`;
        const aiAt = Math.max(Date.now(), nowMs + 1);

        batch.set(paths.messages(businessId, convId).doc(aiMsgId), {
          id: aiMsgId,
          conversationId: convId,
          businessId,
          senderType: "AI",
          from: "assistant",
          senderId: "business-assistant",
          authorName: aiResult.assistantName,
          senderName: aiResult.assistantName,
          text: aiResult.replyText,
          content: aiResult.replyText,
          ...(aiResult.metadata ? { metadata: aiResult.metadata } : {}),
          at: aiAt,
          createdAt: Timestamp.fromMillis(aiAt),
        });

        batch.set(
          convRef,
          {
            lastMessage: aiResult.replyText.slice(0, 240),
            lastMessagePreview: aiResult.replyText.slice(0, 120),
            lastMessageAt: Timestamp.fromMillis(aiAt),
            lastMessageSenderType: "AI",
            typingByCustomerAt: null,
            updatedAt: Timestamp.fromMillis(aiAt),
            recentTurns: appendTurns(priorTurns, customerTurn, {
              role: "assistant",
              text: aiResult.replyText,
              at: aiAt,
            }),
          },
          { merge: true }
        );

        replyObj = {
          id: aiMsgId,
          from: "assistant",
          authorName: aiResult.assistantName,
          text: aiResult.replyText,
          at: aiAt,
          ...(aiResult.metadata ? { metadata: aiResult.metadata } : {}),
        };
      } else {
        shouldNotifyStaff = true;
        batch.set(
          convRef,
          {
            unreadByAdmin: FieldValue.increment(1),
            lastMessage: previewText.slice(0, 240),
            lastMessagePreview: previewText.slice(0, 120),
            lastMessageAt: FieldValue.serverTimestamp(),
            typingByCustomerAt: null,
            updatedAt: FieldValue.serverTimestamp(),
            recentTurns: appendTurns(priorTurns, customerTurn),
          },
          { merge: true }
        );
      }
    }

    const commitOps: Promise<unknown>[] = [batch.commit()];
    if (shouldNotifyStaff) {
      commitOps.push(
        dispatchChatNotification({
          businessId,
          conversationId: convId,
          eventType: "CHAT_NEW_CUSTOMER_MESSAGE",
          title: customerName,
          body: previewText,
          targetAudience: "BUSINESS_STAFF",
          customerId: callerUid,
        }).catch(() => {})
      );
    }
    await Promise.all(commitOps);

    return {
      success: true,
      businessId,
      conversationId: convId,
      token: resolvedVisitorToken,
      serverTimestamp: replyObj?.at || nowMs,
      mode: mapControlModeToMobile(currentControlMode),
      reply: replyObj,
      ...(imageQuota ? { imageQuota } : {}),
    };
  }
);

export const chatSendCustomerMessage = onCall(
  CHAT_SEND_CALLABLE_OPTIONS,
  async (request) => {
    const data = (request.data || {}) as {
      slug?: string;
      businessId?: string;
      conversationId?: string;
      messageId?: string;
      message?: string;
      text?: string;
      name?: string;
      token?: string;
      images?: unknown;
      channel?: string;
    };

    const target = (data.businessId || data.slug || "").trim();
    const convId = (data.conversationId || "").trim();
    const text = (data.text || data.message || "")
      .trim()
      .slice(0, CHAT_LIMITS.MAX_MESSAGE_LENGTH);
    const images = validateIncomingChatImages(data.images);
    const persistedAttachments = toPersistedImageAttachments(images);

    if (!target || !SAFE_ID_RE.test(convId) || (!text && images.length === 0)) {
      invalidArgumentError("Parámetros incompletos o inválidos (businessId/slug, conversationId, text/images).");
    }

    const previewText =
      text ||
      (images.length === 1
        ? "Imagen adjunta para cotización"
        : `${images.length} imágenes adjuntas para cotización`);

    const businessId = await resolveBusinessId(target);
    const actorUid = resolveRateLimitActor(request, data.token);
    const nowMs = Date.now();
    const msgId =
      data.messageId && SAFE_ID_RE.test(data.messageId.trim())
        ? data.messageId.trim()
        : `msg_${nowMs}_${crypto.randomBytes(6).toString("hex")}`;

    const convRef = paths.conversation(businessId, convId);
    const msgRef = paths.messages(businessId, convId).doc(msgId);

    // Parallelize rate-limit check, conversation read, idempotency check and AI config (cached)
    const [convSnap, existingMsgSnap, , aiConfig] = await Promise.all([
      convRef.get(),
      msgRef.get(),
      enforceRateLimit({
        businessId,
        actorUid,
        bucket: "customer_message",
      }),
      getCachedAIConfig(businessId).catch(() => null),
    ]);
    // Interruptor por negocio (default apagado = comportamiento y documentos de siempre, sin cobro).
    const redactionOn = aiConfig?.assistantRedaction === true;

    let convData = convSnap.data();
    let callerUid: string;

    if (!convSnap.exists) {
      const bizMeta = await getCachedBusinessMeta(businessId);
      if (!bizMeta || Object.keys(bizMeta).length === 0) {
        const bizSnap = await paths.business(businessId).get();
        if (!bizSnap.exists) {
          notFoundError("Negocio no encontrado.");
        }
      }
      const newVisitorToken =
        typeof data.token === "string" && data.token.trim().length >= 24 && data.token.trim().length <= 128
          ? data.token.trim()
          : generateSecureVisitorToken();
      callerUid =
        request.auth?.uid ||
        `anon_${crypto.createHash("sha256").update(newVisitorToken).digest("hex").slice(0, 16)}`;

      convData = {
        id: convId,
        businessId,
        customerId: callerUid,
        customerName: String(data.name || request.auth?.token?.name || "Cliente").trim().slice(0, 120),
        visitorToken: newVisitorToken,
        channel: data.channel === "web" ? "web" : "mobile",
        controlMode: "AI_ACTIVE",
        controlVersion: 1,
        status: "open",
        assignedAdminId: null,
      };
    } else {
      await assertMobileConversationAccess(request, businessId, convData || {}, data.token);
      callerUid = request.auth?.uid || String(convData?.customerId || "anon");
    }

    if (existingMsgSnap.exists) {
      return {
        success: true,
        businessId,
        messageId: msgId,
        serverTimestamp: nowMs,
        mode: mapControlModeToMobile(convData?.controlMode, convData?.status),
        reply: null,
      };
    }

    // Chat de la tienda web: respeta el asistente desactivado (la app conserva su comportamiento).
    const autoReplyOff = convData?.channel === "web" && aiConfig?.enabled === false;
    if ((convData?.controlMode || "AI_ACTIVE") === "AI_ACTIVE" && !autoReplyOff) {
      await assertDailyMessageAllowance(businessId, actorUid);
    }

    let imageQuota: DailyImageQuotaStatus | null = null;
    if (images.length > 0) {
      imageQuota = await reserveDailyImageQuota({
        actorUid,
        imageCount: images.length,
      });
    }

    const customerName = String(data.name || convData?.customerName || "Cliente")
      .trim()
      .slice(0, 120);

    let effectiveControlMode = convData?.controlMode || "AI_ACTIVE";
    let replyObj: {
      id: string;
      from: "assistant";
      authorName: string;
      text: string;
      at: number;
      metadata?: ChatMessageMetadata;
    } | null = null;

    const batch = db.batch();
    const convUpdates: Record<string, unknown> = {
      lastMessage: previewText.slice(0, 240),
      lastMessagePreview: previewText.slice(0, 120),
      lastMessageAt: Timestamp.fromMillis(nowMs),
      lastMessageSenderType: "CUSTOMER",
      typingByCustomerAt: null,
      updatedAt: Timestamp.fromMillis(nowMs),
    };

    // Memoria corta de la conversacion: viaja en el doc que ya se leyo (cero lecturas extra).
    const customerTurn: RecentTurn = { role: "customer", text: previewText, at: nowMs };
    convUpdates.recentTurns = appendTurns(convData?.recentTurns, customerTurn);

    if (!convSnap.exists) {
      // merge: claimAIWindow pudo crear el doc con `aiWindow`; un set sin merge la borraria y el
      // siguiente mensaje volveria a cobrar. Sin interruptor el doc no existe y el resultado es igual.
      batch.set(
        convRef,
        {
          ...convData,
          unreadByAdmin: 0,
          createdAt: Timestamp.fromMillis(nowMs),
          ...convUpdates,
        },
        { merge: true }
      );
    }

    batch.set(msgRef, {
      id: msgId,
      conversationId: convId,
      businessId,
      senderType: "CUSTOMER",
      from: "customer",
      senderId: callerUid,
      authorUid: callerUid,
      authorName: customerName,
      senderName: customerName,
      text,
      content: text,
      ...(persistedAttachments.length > 0 ? { attachments: persistedAttachments } : {}),
      at: nowMs,
      createdAt: Timestamp.fromMillis(nowMs),
    });

    let escalationReason: string | null = null;
    let releaseWindow = false;
    let redactionUsage: ReplyChoice["usage"] | null = null;

    if (effectiveControlMode === "AI_ACTIVE" && !autoReplyOff) {
      // La memoria corta del doc de la conversacion sustituye la consulta de mensajes previos.
      const priorMsgs: PriorMessageLike[] = readRecentTurns(convData).map((t) => ({
        senderType:
          t.role === "customer" ? "CUSTOMER" : t.role === "assistant" ? "AI" : "ADMIN",
        content: t.text,
        text: t.text,
      }));

      let aiResult: ReplyEngineResult & { analysisFailed?: boolean };
      let replySource: ReplySource = "template";
      let countReply = false;
      // Se llamo a Gemini dentro de la ventana (foto o redaccion): suma aiWindow.attempts.
      let countAttempt = false;

      if (redactionOn && images.length > 0) {
        // Decision 5: la foto abre o usa la ventana y cuenta como 1 respuesta; sin cuota, a una persona.
        const claim = await claimCustomerAIWindow(actorUid, convData?.aiWindow, { businessId, convRef, convSnap, nowMs }).catch((err) => {
          console.error("[chatSendCustomerMessage] claimAIWindow (foto) fallo:", err?.message || err);
          return { granted: false, opened: false };
        });
        if (!claim.granted) {
          const biz = await getCachedBusinessMeta(businessId);
          aiResult = buildPhotoWithoutQuotaReply(biz.name);
        } else {
          countAttempt = true;
          try {
            aiResult = await generateCatalogGroundedReply(businessId, text, priorMsgs, customerName, images, false);
          } catch (err) {
            if (claim.opened) await releaseOpenedWindow(businessId, convRef, nowMs).catch(() => false);
            throw err;
          }
          if (aiResult.analysisFailed) {
            releaseWindow = claim.opened;
          } else {
            replySource = "ai";
            countReply = true;
          }
        }
      } else {
        // Instrucciones propias solo si el plan las permite; la consulta del plan va en paralelo
        // con el motor y solo con el interruptor encendido.
        const customInstructionsAllowed: Promise<boolean> =
          redactionOn && aiConfig?.businessInstructions
            ? resolveBusinessPlanAndLimits(businessId)
                .then(({ plan }) => getAIRuntimeSettings(plan).customInstructionsAllowed)
                .catch(() => false)
            : Promise.resolve(false);

        aiResult = await generateCatalogGroundedReply(businessId, text, priorMsgs, customerName, images);

        if (redactionOn) {
          // Aqui no hay fotos: con interruptor encendido las fotos van por la rama de arriba.
          const engine = aiResult;
          const biz = await getCachedBusinessMeta(businessId);
          const input: RedactionInput = {
            businessName: engine.businessName,
            assistantName: engine.assistantName,
            city: biz.city || null,
            language: aiConfig?.language === "en" ? "en" : "es",
            customInstructions: (await customInstructionsAllowed) ? aiConfig?.businessInstructions || null : null,
            recentTurns: readRecentTurns(convData),
            customerMessage: text,
            facts: engine.facts,
            templateText: engine.replyText,
          };
          const choice: ReplyChoice = await chooseReply({
            aiConfig,
            engine,
            window: async () => {
              // Folio: se redacta solo con ventana activa; no abre una nueva (spec 6.6).
              if (!allowsNewWindow(engine.intent) && decideAIWindow(convData?.aiWindow, nowMs) !== "use") {
                return { granted: false, opened: false };
              }
              return claimCustomerAIWindow(actorUid, convData?.aiWindow, { businessId, convRef, convSnap, nowMs });
            },
            redact: (i) => redactReply(i),
            input,
          });
          aiResult = { ...engine, replyText: choice.text };
          replySource = choice.source;
          countReply = choice.source === "ai";
          countAttempt = choice.attempted;
          releaseWindow = choice.releaseWindow;
          redactionUsage = choice.usage ?? null;
        }
      }

      const docFields = redactionDocFields({
        redactionOn,
        source: replySource,
        countReply,
        countAttempt,
        convExists: convSnap.exists,
      });
      Object.assign(convUpdates, docFields.conversation);

      const aiMsgId = `ai_${Date.now()}_${crypto.randomBytes(6).toString("hex")}`;
      const aiAt = Math.max(Date.now(), nowMs + 1);

      batch.set(paths.messages(businessId, convId).doc(aiMsgId), {
        id: aiMsgId,
        conversationId: convId,
        businessId,
        senderType: "AI",
        from: "assistant",
        senderId: "business-assistant",
        authorName: aiResult.assistantName,
        senderName: aiResult.assistantName,
        text: aiResult.replyText,
        content: aiResult.replyText,
        ...(aiResult.metadata ? { metadata: aiResult.metadata } : {}),
        ...docFields.message,
        at: aiAt,
        createdAt: Timestamp.fromMillis(aiAt),
      });

      convUpdates.recentTurns = appendTurns(convData?.recentTurns, customerTurn, {
        role: "assistant",
        text: aiResult.replyText,
        at: aiAt,
      });
      convUpdates.lastMessage = aiResult.replyText.slice(0, 240);
      convUpdates.lastMessagePreview = aiResult.replyText.slice(0, 120);
      convUpdates.lastMessageAt = Timestamp.fromMillis(aiAt);
      convUpdates.lastMessageSenderType = "AI";
      convUpdates.updatedAt = Timestamp.fromMillis(aiAt);

      if (aiResult.escalateToHuman) {
        effectiveControlMode = "HUMAN_ACTIVE";
        escalationReason =
          aiResult.handoffReason || "El cliente reincidió con insultos en la conversación.";
        convUpdates.controlMode = "HUMAN_ACTIVE";
        convUpdates.controlVersion = Number(convData?.controlVersion || 1) + 1;
        convUpdates.status = "pending";
        convUpdates.unreadByAdmin = FieldValue.increment(1);
        convUpdates.handoffReason = escalationReason;
        convUpdates.handoffRequestedAt = FieldValue.serverTimestamp();
      }

      replyObj = {
        id: aiMsgId,
        from: "assistant",
        authorName: aiResult.assistantName,
        text: aiResult.replyText,
        at: aiAt,
        ...(aiResult.metadata ? { metadata: aiResult.metadata } : {}),
      };
    } else {
      convUpdates.unreadByAdmin = FieldValue.increment(1);
    }

    if (convSnap.exists) {
      batch.update(convRef, convUpdates);
    } else {
      batch.set(convRef, convUpdates, { merge: true });
    }

    // Commit batch atomically and dispatch staff notifications in parallel ONLY when staff attention is needed
    const parallelOps: Promise<unknown>[] = [batch.commit()];
    if (escalationReason) {
      parallelOps.push(
        dispatchChatNotification({
          businessId,
          conversationId: convId,
          eventType: "CHAT_HUMAN_ASSISTANCE_REQUESTED",
          title: `Atención requerida (${customerName})`,
          body: escalationReason,
          targetAudience: "BUSINESS_STAFF",
          customerId: callerUid,
        }).catch(() => {})
      );
    } else if (effectiveControlMode !== "AI_ACTIVE" || autoReplyOff) {
      parallelOps.push(
        dispatchChatNotification({
          businessId,
          conversationId: convId,
          eventType: "CHAT_NEW_CUSTOMER_MESSAGE",
          title: customerName,
          body: previewText,
          targetAudience: "BUSINESS_STAFF",
          customerId: callerUid,
        }).catch(() => {})
      );
    }

    await Promise.all(parallelOps);

    // Despues del commit: devolver una ventana abierta para una respuesta que salio como plantilla
    // (condicional: no toca una ventana que otra solicitud ya uso) y registrar el uso del redactor.
    const afterCommit: Promise<unknown>[] = [];
    if (releaseWindow) {
      afterCommit.push(
        releaseOpenedWindow(businessId, convRef, nowMs).catch((err) => {
          console.error("[chatSendCustomerMessage] releaseOpenedWindow fallo:", err?.message || err);
        })
      );
    }
    if (redactionUsage) {
      afterCommit.push(
        recordAIUsageMetrics({
          businessId,
          model: REDACTION_MODEL,
          // Tambien en caidas a plantilla con tokens: el costo se registra aunque no se publique.
          aiReplyCount: redactionUsage.aiReplyCount,
          promptTokens: redactionUsage.promptTokens,
          completionTokens: redactionUsage.completionTokens,
          totalTokens: redactionUsage.promptTokens + redactionUsage.completionTokens,
          latencyMs: redactionUsage.latencyMs,
        }).catch(() => {})
      );
    }
    if (afterCommit.length > 0) await Promise.all(afterCommit);

    return {
      success: true,
      businessId,
      messageId: msgId,
      serverTimestamp: replyObj?.at || nowMs,
      mode: mapControlModeToMobile(effectiveControlMode, convData?.status),
      reply: replyObj,
      ...(imageQuota ? { imageQuota } : {}),
    };
  }
);

export const chatGetConversation = onCall(
  CALLABLE_OPTIONS,
  async (request) => {
    const data = (request.data || {}) as {
      slug?: string;
      businessId?: string;
      conversationId?: string;
      token?: string;
      after?: number;
    };

    const target = (data.businessId || data.slug || "").trim();
    const convId = (data.conversationId || "").trim();
    const after = typeof data.after === "number" && Number.isFinite(data.after) ? data.after : 0;

    if (!target || !SAFE_ID_RE.test(convId)) {
      invalidArgumentError("Se requiere businessId/slug y conversationId válidos.");
    }

    const businessId = await resolveBusinessId(target);
    const actorUid = resolveRateLimitActor(request, data.token);
    await enforceRateLimit({
      businessId,
      actorUid,
      bucket: "chat_poll",
    });

    const [convSnap, imageQuota] = await Promise.all([
      paths.conversation(businessId, convId).get(),
      after === 0
        ? getDailyImageQuotaStatus(actorUid).catch(() => null)
        : Promise.resolve(null),
    ]);

    if (!convSnap.exists) {
      return {
        mode: "ai",
        messages: [],
        conversation: null,
        ...(imageQuota ? { imageQuota } : {}),
      };
    }

    const conv = convSnap.data() || {};
    await assertMobileConversationAccess(request, businessId, conv, data.token);

    // Upgrade legacy anonymous conversation ownership once the visitor signs in,
    // so Firestore realtime listeners work directly with 0 Cloud Function polling.
    if (
      request.auth?.uid &&
      typeof conv.customerId === "string" &&
      conv.customerId.startsWith("anon_")
    ) {
      await paths
        .conversation(businessId, convId)
        .update({
          customerId: request.auth.uid,
          updatedAt: FieldValue.serverTimestamp(),
        })
        .catch(() => {});
    }

    const mode = mapControlModeToMobile(conv.controlMode, conv.status);
    const conversationMeta = {
      id: convId,
      businessId,
      status: conv.status || "open",
      controlMode: conv.controlMode || "AI_ACTIVE",
      assignedAdminId: conv.assignedAdminId || null,
    };

    // Fast path: if caller already has messages well past conv.lastMessageAt (2s skew cushion),
    // skip querying the messages subcollection entirely (1 Firestore read instead of up to 51).
    const CLOCK_SKEW_BUFFER_MS = 2_000;
    const lastMessageMs =
      typeof conv.lastMessageAt?.toMillis === "function"
        ? conv.lastMessageAt.toMillis()
        : typeof conv.lastMessageAt === "number"
        ? conv.lastMessageAt
        : 0;
    if (after > 0 && lastMessageMs > 0 && lastMessageMs + CLOCK_SKEW_BUFFER_MS <= after) {
      return {
        businessId,
        mode,
        serverTime: Date.now(),
        messages: [],
        conversation: conversationMeta,
      };
    }

    // Query only new messages when `after` is supplied (with 2s cushion; client deduplicates by id),
    // or the latest 50 on initial load.
    const queryAfterMs = after > CLOCK_SKEW_BUFFER_MS ? after - CLOCK_SKEW_BUFFER_MS : 0;
    const messagesSnap =
      queryAfterMs > 0
        ? await paths
            .messages(businessId, convId)
            .where("createdAt", ">", Timestamp.fromMillis(queryAfterMs))
            .orderBy("createdAt", "asc")
            .limit(50)
            .get()
        : await paths
            .messages(businessId, convId)
            .orderBy("createdAt", "desc")
            .limit(50)
            .get();

    const rawDocs = queryAfterMs > 0 ? messagesSnap.docs : [...messagesSnap.docs].reverse();

    const senderOrder: Record<string, number> = {
      CUSTOMER: 0,
      AI: 1,
      ADMIN: 2,
      SYSTEM: 3,
    };

    const messages = rawDocs
      .map((doc) => {
        const d = doc.data();
        const atMs =
          typeof d.at === "number"
            ? d.at
            : d.createdAt?.toMillis
            ? d.createdAt.toMillis()
            : typeof d.createdAt === "number"
            ? d.createdAt
            : Date.now();
        return {
          id: doc.id,
          conversationId: convId,
          from: d.from || mapSenderTypeToFrom(d.senderType),
          senderType: d.senderType || "CUSTOMER",
          authorName: d.authorName || d.senderName || "Usuario",
          text: d.text || d.content || "",
          ...(Array.isArray(d.attachments) && d.attachments.length > 0
            ? { attachments: d.attachments }
            : {}),
          ...(d.metadata ? { metadata: d.metadata } : {}),
          at: atMs,
          createdAt: atMs,
        };
      })
      .sort((a, b) => {
        if (a.at !== b.at) return a.at - b.at;
        const rankDiff = (senderOrder[a.senderType] ?? 9) - (senderOrder[b.senderType] ?? 9);
        if (rankDiff !== 0) return rankDiff;
        return a.id.localeCompare(b.id);
      });

    return {
      businessId,
      mode,
      serverTime: Date.now(),
      messages,
      conversation: conversationMeta,
      ...(imageQuota ? { imageQuota } : {}),
    };
  }
);

export const chatRequestHuman = onCall(
  CALLABLE_OPTIONS,
  async (request) => {
    const data = (request.data || {}) as {
      slug?: string;
      businessId?: string;
      conversationId?: string;
      name?: string;
      token?: string;
    };

    const target = (data.businessId || data.slug || "").trim();
    const convId = (data.conversationId || "").trim();

    if (!target || !SAFE_ID_RE.test(convId)) {
      invalidArgumentError("Se requiere businessId/slug y conversationId válidos.");
    }

    const businessId = await resolveBusinessId(target);
    await enforceRateLimit({
      businessId,
      actorUid: resolveRateLimitActor(request, data.token),
      bucket: "customer_message",
    });

    const convRef = paths.conversation(businessId, convId);
    const convSnap = await convRef.get();
    const nowMs = Date.now();
    const noticeText =
      "Se ha solicitado la atención de un técnico o personal del negocio. En breve te responderán aquí.";
    let convData: Record<string, any>;
    let prevMode: string | undefined;

    if (!convSnap.exists) {
      const bizSnap = await paths.business(businessId).get();
      if (!bizSnap.exists) {
        notFoundError("Negocio no encontrado.");
      }
      const resolvedVisitorToken =
        typeof data.token === "string" && data.token.trim().length >= 24 && data.token.trim().length <= 128
          ? data.token.trim()
          : generateSecureVisitorToken();
      const callerUid =
        request.auth?.uid ||
        `anon_${crypto.createHash("sha256").update(resolvedVisitorToken).digest("hex").slice(0, 16)}`;
      const fallbackName = String(data.name || request.auth?.token?.name || "Cliente")
        .trim()
        .slice(0, 120);

      convData = {
        id: convId,
        businessId,
        customerId: callerUid,
        customerName: fallbackName,
        visitorToken: resolvedVisitorToken,
        channel: "mobile",
        controlMode: "HUMAN_ACTIVE",
        controlVersion: 1,
        status: "pending",
        assignedAdminId: null,
      };
      prevMode = "AI_ACTIVE";
      await convRef.create({
        ...convData,
        unreadByAdmin: 1,
        lastMessage: noticeText.slice(0, 240),
        lastMessagePreview: noticeText.slice(0, 120),
        lastMessageAt: FieldValue.serverTimestamp(),
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
    } else {
      convData = convSnap.data() || {};
      await assertMobileConversationAccess(request, businessId, convData, data.token);
      prevMode = convData.controlMode;
    }

    const changed = prevMode !== "HUMAN_ACTIVE" && prevMode !== "HUMAN_REQUESTED";
    const bizMeta = await getCachedBusinessMeta(businessId);
    const assistantDisplayName = formatAssistantDisplayName(bizMeta?.name);
    const customerName = String(data.name || convData.customerName || "Cliente").trim() || "Cliente";
    const handoffReason = `Este chat con ${customerName} requiere interacción con un técnico o personal del negocio.`;
    let noticeMessage: {
      id: string;
      from: "assistant";
      authorName: string;
      text: string;
      at: number;
    } | null = null;

    const batch = db.batch();
    if (changed) {
      const noticeMsgId = `sys_handoff_${nowMs}_${crypto.randomBytes(4).toString("hex")}`;
      batch.set(paths.messages(businessId, convId).doc(noticeMsgId), {
        id: noticeMsgId,
        conversationId: convId,
        businessId,
        senderType: "SYSTEM",
        from: "assistant",
        senderId: "system-handoff",
        authorName: assistantDisplayName,
        senderName: assistantDisplayName,
        text: noticeText,
        content: noticeText,
        at: nowMs,
        createdAt: FieldValue.serverTimestamp(),
      });
      noticeMessage = {
        id: noticeMsgId,
        from: "assistant",
        authorName: assistantDisplayName,
        text: noticeText,
        at: nowMs,
      };
    }

    batch.update(convRef, {
      controlMode: "HUMAN_ACTIVE",
      status: convData.status === "closed" || convData.status === "resolved" ? "open" : convData.status || "open",
      handoffReason,
      handoffRequestedAt: FieldValue.serverTimestamp(),
      lastMessage: noticeText.slice(0, 240),
      lastMessagePreview: noticeText.slice(0, 120),
      lastMessageAt: FieldValue.serverTimestamp(),
      unreadByAdmin: FieldValue.increment(1),
      typingByCustomerAt: null,
      controlVersion: FieldValue.increment(1),
      updatedAt: FieldValue.serverTimestamp(),
    });

    const ops: Promise<unknown>[] = [batch.commit()];
    if (changed) {
      ops.push(
        dispatchChatNotification({
          businessId,
          conversationId: convId,
          eventType: "CHAT_HUMAN_ASSISTANCE_REQUESTED",
          title: `Atención requerida: ${customerName}`,
          body: handoffReason,
          targetAudience: "BUSINESS_STAFF",
          customerId: typeof convData.customerId === "string" ? convData.customerId : null,
        }).catch(() => {})
      );
    }
    await Promise.all(ops);

    return {
      success: true,
      changed,
      businessId,
      mode: "pending_human",
      controlMode: "HUMAN_ACTIVE",
      noticeMessage,
    };
  }
);
