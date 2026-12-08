import { applicationDefault, getApps } from "firebase-admin/app";
import { CHAT_LIMITS } from "../shared/constants";
import { invalidArgumentError } from "../shared/errors";
import { recordAIUsageMetrics } from "../shared/usage";
import {
  BusinessMetaRecord,
  CatalogProductRecord,
  ChatImageAnalysisSummary,
  ChatMessageAction,
  ChatMessageMetadata,
  ChatWebSource,
  PublicServiceRecord,
  ReplyEngineResult,
  extractFirstName,
  formatAssistantDisplayName,
  normalizeIntentText,
} from "./mobileReplyEngine";
import { enforceAIEntitlementQuota } from "../security/entitlements";

const IMAGE_MODEL = "gemini-3.5-flash-lite" as const;

export interface IncomingChatImage {
  base64: string;
  mimeType: string;
  url?: string | null;
  width?: number | null;
  height?: number | null;
  sizeBytes?: number | null;
}

export interface PersistedImageAttachment {
  url: string;
  mimeType: string;
  width?: number;
  height?: number;
  sizeBytes?: number;
}

export interface ExtractedPartAnalysis {
  partName: string;
  brand: string | null;
  model: string | null;
  partNumber: string | null;
  category: string | null;
  condition: string | null;
  summary: string;
  estimatedPriceMinMxn: number | null;
  estimatedPriceMaxMxn: number | null;
  priceNotes: string | null;
  searchKeywords: string[];
  confidence: "high" | "medium" | "low";
  webSources: ChatWebSource[];
  usedWebSearch: boolean;
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
}

const ALLOWED_IMAGE_MIMES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
]);

const BASE64_CLEAN_RE = /^[A-Za-z0-9+/=\s]+$/;

/**
 * Validates and sanitizes incoming compressed images (1..2 per message, <= 450 KB each).
 */
export function validateIncomingChatImages(raw: unknown): IncomingChatImage[] {
  if (raw == null) return [];
  if (!Array.isArray(raw)) {
    invalidArgumentError("El formato de imágenes adjuntas es inválido.");
  }
  if (raw.length === 0) return [];
  if (raw.length > CHAT_LIMITS.MAX_IMAGES_PER_MESSAGE) {
    invalidArgumentError(
      `Puedes adjuntar máximo ${CHAT_LIMITS.MAX_IMAGES_PER_MESSAGE} imágenes por mensaje.`
    );
  }

  const sanitized: IncomingChatImage[] = [];
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!item || typeof item !== "object") {
      invalidArgumentError(`La imagen #${i + 1} no tiene un formato válido.`);
    }
    const obj = item as Record<string, unknown>;
    const rawMime = String(obj.mimeType || "image/jpeg").trim().toLowerCase();
    const mimeType = rawMime === "image/jpg" ? "image/jpeg" : rawMime;
    if (!ALLOWED_IMAGE_MIMES.has(mimeType)) {
      invalidArgumentError(
        "Solo se permiten imágenes en formato JPG, PNG o WEBP."
      );
    }

    let rawBase64 = String(obj.base64 || "").trim();
    const dataPrefixIdx = rawBase64.indexOf(";base64,");
    if (rawBase64.startsWith("data:") && dataPrefixIdx !== -1) {
      rawBase64 = rawBase64.slice(dataPrefixIdx + 8).trim();
    }
    rawBase64 = rawBase64.replace(/\s+/g, "");

    if (!rawBase64 || rawBase64.length < 32 || !BASE64_CLEAN_RE.test(rawBase64)) {
      invalidArgumentError(`La imagen #${i + 1} está vacía o dañada.`);
    }

    const decodedBytes = Math.floor((rawBase64.length * 3) / 4);
    if (decodedBytes > CHAT_LIMITS.MAX_COMPRESSED_IMAGE_BYTES) {
      invalidArgumentError(
        `La imagen #${i + 1} excede el tamaño máximo comprimido permitido (${Math.round(
          CHAT_LIMITS.MAX_COMPRESSED_IMAGE_BYTES / 1024
        )} KB).`
      );
    }

    const rawUrl = typeof obj.url === "string" ? obj.url.trim() : "";
    const safeUrl =
      rawUrl && /^https?:\/\//i.test(rawUrl) && rawUrl.length <= 2048
        ? rawUrl
        : null;

    sanitized.push({
      base64: rawBase64,
      mimeType,
      url: safeUrl,
      width: typeof obj.width === "number" && obj.width > 0 ? Math.round(obj.width) : null,
      height: typeof obj.height === "number" && obj.height > 0 ? Math.round(obj.height) : null,
      sizeBytes: decodedBytes,
    });
  }

  return sanitized;
}

export function toPersistedImageAttachments(
  images: IncomingChatImage[]
): PersistedImageAttachment[] {
  return images
    .filter((img) => Boolean(img.url))
    .map((img) => ({
      url: img.url!,
      mimeType: img.mimeType,
      ...(img.width ? { width: img.width } : {}),
      ...(img.height ? { height: img.height } : {}),
      ...(img.sizeBytes ? { sizeBytes: img.sizeBytes } : {}),
    }));
}

async function resolveVertexAccessToken(): Promise<{
  token: string;
  projectId: string;
} | null> {
  const projectId =
    process.env.GCLOUD_PROJECT ||
    process.env.GOOGLE_CLOUD_PROJECT ||
    process.env.GCP_PROJECT ||
    (getApps()[0]?.options?.projectId as string | undefined) ||
    "maat-business-platform";

  try {
    const cred = applicationDefault();
    const tokenObj = await cred.getAccessToken();
    if (tokenObj?.access_token) {
      return { token: tokenObj.access_token, projectId };
    }
  } catch {
    // Fall through to metadata server
  }

  try {
    const resp = await fetch(
      "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token",
      {
        headers: { "Metadata-Flavor": "Google" },
        signal: AbortSignal.timeout(3000),
      }
    );
    if (resp.ok) {
      const json = (await resp.json()) as { access_token?: string };
      if (json.access_token) {
        return { token: json.access_token, projectId };
      }
    }
  } catch {
    // Not on GCP or metadata unreachable
  }

  return null;
}

function buildVisionPrompt(params: {
  businessName: string;
  userMessage: string;
  imageCount: number;
}): string {
  const userNote = params.userMessage.trim()
    ? `Mensaje del cliente acompañando las fotos: "${params.userMessage.trim()}"`
    : "El cliente envió estas fotos sin texto adicional solicitando identificar la pieza y cotizarla.";

  return [
    `Eres un técnico especialista y cotizador experto que analiza ${params.imageCount} imagen(es) para el negocio "${params.businessName}" en México.`,
    userNote,
    "",
    "INSTRUCCIONES OBLIGATORIAS:",
    "1. Examina con máximo detalle las imágenes: forma física, conectores, etiquetas, códigos impresos, número de parte/OEM/flex, marca, modelo exacto y daños visibles.",
    "2. UTILIZA LA BÚSQUEDA WEB EN VIVO (Google Search) para confirmar exactamente qué pieza o refacción es, su compatibilidad exacta y buscar precios reales de referencia actuales en México (en MXN) en tiendas/proveedores en línea (Mercado Libre, Amazon México, distribuidores de refacciones, etc.).",
    "3. NO inventes números de parte si no son legibles; si no es 100% seguro, indícalo con honestidad en confidence y priceNotes.",
    "4. Responde ÚNICAMENTE con un objeto JSON válido (sin texto adicional fuera del JSON) con esta estructura exacta:",
    "{",
    '  "partName": "Nombre exacto y técnico de la pieza o refacción",',
    '  "brand": "Marca del equipo o pieza (o null si no es identificable)",',
    '  "model": "Modelo exacto del equipo/vehículo compatible (o null)",',
    '  "partNumber": "Código de parte / OEM / SKU visible o confirmado por búsqueda (o null)",',
    '  "category": "Categoría (ej. Pantalla, Batería, Conector, Autoparte, Electrónica, etc.)",',
    '  "condition": "Estado físico observado en la foto (ej. pantalla estrellada, pieza nueva, desgaste, etc.)",',
    '  "summary": "Resumen claro y conciso de 1 a 2 líneas explicando qué pieza es y para qué equipo sirve",',
    '  "estimatedPriceMinMxn": 0,',
    '  "estimatedPriceMaxMxn": 0,',
    '  "priceNotes": "Breve nota sobre calidades encontradas en mercado externo (ej. Original/OEM vs Genérica/Incell) sin incluir enlaces crudos",',
    '  "searchKeywords": ["palabras", "clave", "para", "buscar", "en", "catalogo"],',
    '  "confidence": "high | medium | low"',
    "}",
  ].join("\n");
}

/**
 * Extracts structured part analysis + grounding web sources from a raw Gemini REST response.
 */
export function parseGeminiPartResponse(rawJson: any): ExtractedPartAnalysis {
  const candidate = rawJson?.candidates?.[0];
  const parts: Array<{ text?: string }> = candidate?.content?.parts || [];
  const rawText = parts
    .map((p) => (typeof p?.text === "string" ? p.text : ""))
    .join("\n")
    .trim();

  // Extract verified web search grounding sources
  const groundingMeta = candidate?.groundingMetadata || rawJson?.groundingMetadata;
  const chunks: Array<{ web?: { uri?: string; title?: string } }> = Array.isArray(
    groundingMeta?.groundingChunks
  )
    ? groundingMeta.groundingChunks
    : [];

  const seenUrls = new Set<string>();
  const webSources: ChatWebSource[] = [];
  for (const chunk of chunks) {
    const uri = typeof chunk?.web?.uri === "string" ? chunk.web.uri.trim() : "";
    const title = typeof chunk?.web?.title === "string" ? chunk.web.title.trim() : "";
    if (uri && /^https?:\/\//i.test(uri) && !seenUrls.has(uri)) {
      seenUrls.add(uri);
      webSources.push({
        title: title || uri.replace(/^https?:\/\/(www\.)?/i, "").split("/")[0],
        url: uri,
      });
      if (webSources.length >= 3) break;
    }
  }

  const webSearchQueries = Array.isArray(groundingMeta?.webSearchQueries)
    ? groundingMeta.webSearchQueries
    : [];
  const usedWebSearch = webSources.length > 0 || webSearchQueries.length > 0;

  let parsed: Record<string, any> | null = null;
  if (rawText) {
    const fenced = rawText.match(/```(?:json)?\s*([\s\S]*?)```/i);
    const jsonCandidate = fenced ? fenced[1].trim() : rawText;
    const firstBrace = jsonCandidate.indexOf("{");
    const lastBrace = jsonCandidate.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        parsed = JSON.parse(jsonCandidate.slice(firstBrace, lastBrace + 1));
      } catch {
        parsed = null;
      }
    }
  }

  const toCleanStr = (v: unknown): string | null => {
    if (typeof v !== "string") return null;
    const s = v.trim();
    if (!s || s.toLowerCase() === "null" || s.toLowerCase() === "n/a") return null;
    return s;
  };

  const toPositiveNum = (v: unknown): number | null => {
    const n = typeof v === "number" ? v : Number(String(v || "").replace(/[^\d.]/g, ""));
    return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
  };

  const partName =
    toCleanStr(parsed?.partName) || "Pieza o refacción mostrada en la imagen";
  const brand = toCleanStr(parsed?.brand);
  const model = toCleanStr(parsed?.model);
  const partNumber = toCleanStr(parsed?.partNumber);
  const category = toCleanStr(parsed?.category);
  const condition = toCleanStr(parsed?.condition);
  const summary =
    toCleanStr(parsed?.summary) ||
    (rawText && !parsed ? rawText.slice(0, 320) : `Se identificó: ${partName}.`);

  let minPrice = toPositiveNum(parsed?.estimatedPriceMinMxn);
  let maxPrice = toPositiveNum(parsed?.estimatedPriceMaxMxn);
  if (minPrice && maxPrice && minPrice > maxPrice) {
    [minPrice, maxPrice] = [maxPrice, minPrice];
  }
  const priceNotes = toCleanStr(parsed?.priceNotes);

  const searchKeywords: string[] = [];
  if (Array.isArray(parsed?.searchKeywords)) {
    for (const kw of parsed.searchKeywords) {
      const clean = toCleanStr(kw);
      if (clean) searchKeywords.push(clean);
    }
  }
  for (const fallbackKw of [partName, brand, model, partNumber]) {
    if (fallbackKw && !searchKeywords.includes(fallbackKw)) {
      searchKeywords.push(fallbackKw);
    }
  }

  const rawConf = String(parsed?.confidence || "medium").toLowerCase();
  const confidence: "high" | "medium" | "low" =
    rawConf === "high" ? "high" : rawConf === "low" ? "low" : "medium";

  const usage = rawJson?.usageMetadata;

  return {
    partName,
    brand,
    model,
    partNumber,
    category,
    condition,
    summary,
    estimatedPriceMinMxn: minPrice,
    estimatedPriceMaxMxn: maxPrice,
    priceNotes,
    searchKeywords: searchKeywords.slice(0, 10),
    confidence,
    webSources,
    usedWebSearch,
    promptTokens: typeof usage?.promptTokenCount === "number" ? usage.promptTokenCount : undefined,
    completionTokens:
      typeof usage?.candidatesTokenCount === "number" ? usage.candidatesTokenCount : undefined,
    totalTokens: typeof usage?.totalTokenCount === "number" ? usage.totalTokenCount : undefined,
  };
}

async function callGeminiVisionWithWebSearch(params: {
  images: IncomingChatImage[];
  prompt: string;
}): Promise<any> {
  const model = IMAGE_MODEL;
  const imageParts = params.images.map((img) => ({
    inlineData: {
      mimeType: img.mimeType,
      data: img.base64,
    },
  }));

  const geminiApiKey = (
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_AI_API_KEY ||
    ""
  ).trim();

  // 1. Primary path: Gemini Developer API (includes 1,500 free Google Search Grounding RPD)
  if (geminiApiKey) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
      geminiApiKey
    )}`;
    const body = {
      contents: [
        {
          role: "user",
          parts: [{ text: params.prompt }, ...imageParts],
        },
      ],
      tools: [{ google_search: {} }],
      generationConfig: {
        temperature: 0.2,
        maxOutputTokens: 700,
      },
    };
    const resp = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(35_000),
    });
    if (!resp.ok) {
      const errText = await resp.text().catch(() => "");
      throw new Error(`Gemini API HTTP ${resp.status}: ${errText.slice(0, 240)}`);
    }
    return await resp.json();
  }

  // 2. Automatic fallback: Vertex AI Gemini 2.5 Flash via Cloud Function service account ADC
  const auth = await resolveVertexAccessToken();
  if (!auth) {
    throw new Error("No hay credenciales configuradas para Gemini API ni Vertex AI.");
  }

  const vertexEndpoint = `https://aiplatform.googleapis.com/v1/projects/${encodeURIComponent(
    auth.projectId
  )}/locations/global/publishers/google/models/${model}:generateContent`;

  const vertexBody = {
    contents: [
      {
        role: "user",
        parts: [{ text: params.prompt }, ...imageParts],
      },
    ],
    tools: [{ googleSearch: {} }],
    generationConfig: {
      temperature: 0.2,
      maxOutputTokens: 700,
    },
  };

  const resp = await fetch(vertexEndpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${auth.token}`,
    },
    body: JSON.stringify(vertexBody),
    signal: AbortSignal.timeout(35_000),
  });
  if (!resp.ok) {
    const errText = await resp.text().catch(() => "");
    throw new Error(`Vertex AI HTTP ${resp.status}: ${errText.slice(0, 240)}`);
  }
  return await resp.json();
}

function formatMxn(amount: number): string {
  return `$${Math.round(amount).toLocaleString("es-MX")} MXN`;
}

function findMatchingCatalogItems(
  analysis: ExtractedPartAnalysis,
  products: CatalogProductRecord[],
  services: PublicServiceRecord[]
): {
  matchedProducts: CatalogProductRecord[];
  matchedServices: PublicServiceRecord[];
} {
  const tokenPool = new Set<string>();
  const addTokens = (s?: string | null) => {
    if (!s) return;
    for (const token of normalizeIntentText(s).split(/[^a-z0-9]+/)) {
      if (token.length >= 2) tokenPool.add(token);
    }
  };

  addTokens(analysis.partName);
  addTokens(analysis.brand);
  addTokens(analysis.model);
  addTokens(analysis.partNumber);
  for (const kw of analysis.searchKeywords) addTokens(kw);

  const tokens = Array.from(tokenPool);
  if (tokens.length === 0) return { matchedProducts: [], matchedServices: [] };

  const modelTokens = normalizeIntentText(analysis.model || "")
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2);
  const partNumberNorm = normalizeIntentText(analysis.partNumber || "");

  const scoreText = (haystackRaw: string): number => {
    const hay = normalizeIntentText(haystackRaw);
    if (!hay) return 0;
    let score = 0;
    if (partNumberNorm && partNumberNorm.length >= 4 && hay.includes(partNumberNorm)) {
      score += 12;
    }
    let matchedCount = 0;
    for (const t of tokens) {
      if (hay.includes(t)) {
        matchedCount++;
        score += t.length >= 4 ? 2 : 1;
      }
    }
    if (modelTokens.length > 0) {
      const modelHits = modelTokens.filter((mt) => hay.includes(mt)).length;
      if (modelHits === modelTokens.length) score += 5;
      else if (modelHits === 0) score -= 2;
    }
    return matchedCount >= 2 || score >= 6 ? score : 0;
  };

  const matchedProducts = products
    .filter((p) => p.isActive !== false && Number(p.stock ?? 0) > 0)
    .map((p) => ({
      item: p,
      score: scoreText(
        `${p.name || ""} ${p.sku || ""} ${p.category || ""} ${p.description || ""}`
      ),
    }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((x) => x.item);

  const matchedServices = services
    .filter((s) => s.isActive !== false && s.isPublic !== false)
    .map((s) => ({
      item: s,
      score: scoreText(`${s.name || ""} ${s.category || ""} ${s.description || ""}`),
    }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 2)
    .map((x) => x.item);

  return { matchedProducts, matchedServices };
}

/**
 * Formats a clear, structured quote response combining visual part identification,
 * external web market pricing reference, and real local catalog availability.
 */
export function buildImageAnalysisReply(params: {
  business: BusinessMetaRecord;
  customerName?: string | null;
  analysis: ExtractedPartAnalysis;
  products: CatalogProductRecord[];
  services: PublicServiceRecord[];
}): ReplyEngineResult {
  const businessName = (params.business.name || "nuestro negocio").trim();
  const assistantName = formatAssistantDisplayName(businessName);
  const firstName = extractFirstName(params.customerName);
  const greeting = firstName ? `Hola ${firstName}, ` : "";
  const a = params.analysis;

  const lines: string[] = [];
  lines.push(`${greeting}analicé tu imagen y consulté referencias externas para identificar la pieza con precisión:`);
  lines.push("");

  // 1. Identificación de la pieza
  lines.push(`Pieza identificada: ${a.partName}`);
  const brandModel = [a.brand, a.model].filter(Boolean).join(" ").trim();
  if (brandModel) {
    lines.push(`Equipo / Modelo: ${brandModel}`);
  }
  if (a.partNumber) {
    lines.push(`Número de parte / referencia: ${a.partNumber}`);
  }
  if (a.condition) {
    lines.push(`Estado observado: ${a.condition}`);
  }
  if (a.summary && a.summary.toLowerCase() !== a.partName.toLowerCase()) {
    lines.push(`Detalle: ${a.summary}`);
  }

  // 2. Cotización en catálogo real del negocio (si existe)
  const { matchedProducts, matchedServices } = findMatchingCatalogItems(
    a,
    params.products,
    params.services
  );

  const actions: ChatMessageAction[] = [];

  if (matchedProducts.length > 0 || matchedServices.length > 0) {
    lines.push("");
    lines.push(`Opciones disponibles en ${businessName}:`);
    for (const p of matchedProducts) {
      const priceStr =
        typeof p.price === "number" && p.price > 0
          ? formatMxn(p.price)
          : "Precio por confirmar";
      lines.push(`- ${p.name}: ${priceStr}`);
    }
    for (const s of matchedServices) {
      const priceStr =
        typeof s.price === "number" && s.price > 0
          ? typeof s.priceMax === "number" && s.priceMax > s.price
            ? `${formatMxn(s.price)} a ${formatMxn(s.priceMax)}`
            : formatMxn(s.price)
          : "Cotización personalizada";
      lines.push(`- Servicio: ${s.name}: ${priceStr}`);
    }
    const warrantyDays =
      params.business.warrantyDays || params.business.defaultWarrantyDays || 30;
    lines.push(`Cuenta con ${warrantyDays} días de garantía.`);
    actions.push({
      type: "warranty_policies",
      label: "Consultar Políticas de Garantía",
    });
  }

  // 3. Cotización de referencia basada en búsqueda web externa
  if (a.estimatedPriceMinMxn || a.estimatedPriceMaxMxn) {
    lines.push("");
    const rangeStr =
      a.estimatedPriceMinMxn &&
      a.estimatedPriceMaxMxn &&
      a.estimatedPriceMinMxn !== a.estimatedPriceMaxMxn
        ? `${formatMxn(a.estimatedPriceMinMxn)} a ${formatMxn(a.estimatedPriceMaxMxn)}`
        : formatMxn(a.estimatedPriceMinMxn || a.estimatedPriceMaxMxn || 0);
    lines.push(`Cotización estimada de referencia en mercado externo (búsqueda web): ${rangeStr}`);
    if (a.priceNotes) {
      lines.push(`Nota: ${a.priceNotes}`);
    }
    if (matchedProducts.length === 0) {
      lines.push(
        "Esta cotización es un estimado basado en búsqueda externa y está sujeta a confirmación de disponibilidad y mano de obra con nuestro personal."
      );
    }
  } else if (matchedProducts.length === 0 && matchedServices.length === 0) {
    lines.push("");
    lines.push(
      `Por el momento no encontré esta pieza listada con precio exacto en el catálogo de ${businessName}. Nuestro personal puede confirmarte disponibilidad y cotización exacta.`
    );
  }

  actions.push({
    type: "request_human",
    label: "Hablar con el técnico / personal",
  });

  const imageAnalysisMeta: ChatImageAnalysisSummary = {
    partName: a.partName,
    brand: a.brand,
    model: a.model,
    partNumber: a.partNumber,
    condition: a.condition,
    estimatedPriceMinMxn: a.estimatedPriceMinMxn,
    estimatedPriceMaxMxn: a.estimatedPriceMaxMxn,
    usedWebSearch: a.usedWebSearch,
  };

  const metadata: ChatMessageMetadata = {
    actions,
    imageAnalysis: imageAnalysisMeta,
    ...(a.webSources.length > 0 ? { webSources: a.webSources } : {}),
  };

  return {
    replyText: lines.join("\n"),
    businessName,
    assistantName,
    metadata,
  };
}

/**
 * End-to-end multimodal part identification + live external web search + local catalog cross-check.
 */
export async function analyzePartImagesAndQuote(params: {
  businessId: string;
  business: BusinessMetaRecord;
  userMessage: string;
  customerName?: string | null;
  images: IncomingChatImage[];
  products: CatalogProductRecord[];
  services: PublicServiceRecord[];
}): Promise<ReplyEngineResult> {
  const startedAt = Date.now();
  const businessName = (params.business.name || "nuestro negocio").trim();
  const assistantName = formatAssistantDisplayName(businessName);

  try {
    const prompt = buildVisionPrompt({
      businessName,
      userMessage: params.userMessage,
      imageCount: params.images.length,
    });

    await enforceAIEntitlementQuota(params.businessId, "AI_REPLY");

    const rawResponse = await callGeminiVisionWithWebSearch({
      images: params.images,
      prompt,
    });

    const analysis = parseGeminiPartResponse(rawResponse);

    await recordAIUsageMetrics({
      businessId: params.businessId,
      model: IMAGE_MODEL,
      aiReplyCount: 1,
      latencyMs: Date.now() - startedAt,
      promptTokens: analysis.promptTokens,
      completionTokens: analysis.completionTokens,
      totalTokens: analysis.totalTokens,
    }).catch(() => {});

    return buildImageAnalysisReply({
      business: params.business,
      customerName: params.customerName,
      analysis,
      products: params.products,
      services: params.services,
    });
  } catch (err: any) {
    console.error("[imagePartAnalyzer] Vision + web search failed:", err?.message || err);
    const firstName = extractFirstName(params.customerName);
    const greeting = firstName ? `Hola ${firstName}, ` : "";
    return {
      replyText:
        `${greeting}recibí tu imagen correctamente, pero en este momento no pude completar la búsqueda externa automática para cotizarla al instante. ` +
        `Puedes compartir la foto directamente con nuestro técnico para darte una cotización precisa de inmediato.`,
      businessName,
      assistantName,
      metadata: {
        actions: [
          {
            type: "request_human",
            label: "Hablar con el técnico / personal",
          },
        ],
      },
    };
  }
}
