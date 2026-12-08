export interface ChatLocationMetadata {
  lat: number | null;
  lng: number | null;
  name: string;
  address: string;
  mapsUrl: string;
}

export type ChatMessageActionType = "warranty_policies" | "request_human";

export interface ChatMessageAction {
  type: ChatMessageActionType;
  label: string;
}

export interface ChatWebSource {
  title: string;
  url: string;
}

export interface ChatImageAnalysisSummary {
  partName: string;
  brand?: string | null;
  model?: string | null;
  partNumber?: string | null;
  condition?: string | null;
  estimatedPriceMinMxn?: number | null;
  estimatedPriceMaxMxn?: number | null;
  usedWebSearch: boolean;
}

export interface ChatMessageMetadata {
  location?: ChatLocationMetadata;
  actions?: ChatMessageAction[];
  webSources?: ChatWebSource[];
  imageAnalysis?: ChatImageAnalysisSummary;
}

export interface BusinessMetaRecord {
  name?: string | null;
  currency?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  phone?: string | null;
  whatsapp?: string | null;
  hours?: unknown;
  businessHours?: string | null;
  lat?: number | null;
  lng?: number | null;
  location?: { lat?: number | null; lng?: number | null } | null;
  warrantyDays?: number | null;
  defaultWarrantyDays?: number | null;
  warrantyPolicy?: string | null;
}

export interface CatalogProductRecord {
  id?: string;
  name?: string | null;
  sku?: string | null;
  category?: string | null;
  categoryId?: string | null;
  description?: string | null;
  price?: number | null;
  stock?: number | null;
  isActive?: boolean;
  warrantyDays?: number | null;
  warranty?: string | null;
  attributes?: Record<string, unknown> | null;
}

export interface PublicServiceRecord {
  id?: string;
  name?: string | null;
  description?: string | null;
  category?: string | null;
  price?: number | null;
  priceMax?: number | null;
  priceType?: "fixed" | "range" | "quote" | string | null;
  duration?: string | null;
  durationMin?: number | null;
  warranty?: string | null;
  warrantyDays?: number | null;
  isPublic?: boolean;
  isActive?: boolean;
  expiresAt?: unknown;
}

export interface ServiceOrderLookupRecord {
  folio: string;
  status: string;
  serviceName?: string | null;
  assetName?: string | null;
  problem?: string | null;
  cancellationReason?: string | null;
}

export interface PriorMessageLike {
  senderType?: string;
  content?: string;
  text?: string;
}

export type ReplyIntent =
  | "abuse"
  | "business_info"
  | "folio_prompt"
  | "folio"
  | "greeting"
  | "smalltalk"
  | "thanks"
  | "goodbye"
  | "catalog_both"
  | "services"
  | "products"
  | "open";

/** Structured data behind a reply, so a redactor can rephrase it without inventing facts. */
export interface ReplyFacts {
  intent: ReplyIntent;
  customerFirstName?: string;
  hoursLines?: string[];
  address?: string;
  phone?: string;
  whatsapp?: string;
  products?: Array<{
    name: string;
    price?: number | null;
    inStock?: boolean;
    warranty?: string | null;
    attributes?: string[];
  }>;
  services?: Array<{
    name: string;
    price?: number | null;
    priceMax?: number | null;
    priceType?: string | null;
    duration?: string | null;
  }>;
  order?: { folio: string; status: string; dates?: string[]; amounts?: number[] } | null;
  requestedSubject?: string;
  currency: string;
}

export interface ReplyEngineResult {
  replyText: string;
  intent: ReplyIntent;
  facts: ReplyFacts;
  businessName: string;
  assistantName: string;
  metadata?: ChatMessageMetadata;
  escalateToHuman?: boolean;
  handoffReason?: string;
}

export function formatAssistantDisplayName(businessName?: string | null): string {
  const clean = (businessName || "").trim();
  if (!clean) return "Asistente MAAT";
  if (/\bassistant$/i.test(clean) || /^asistente\b/i.test(clean)) return clean;
  return `Asistente ${clean}`;
}

export function normalizeIntentText(text: string): string {
  return (text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function extractFirstName(fullName?: string | null): string {
  const clean = (fullName || "").trim();
  if (!clean) return "";
  const first = clean.split(/\s+/)[0] || "";
  const lower = normalizeIntentText(first);
  if (!first || lower === "cliente" || lower === "usuario" || lower === "invitado") {
    return "";
  }
  return first;
}

const MOBILE_ABUSE_PATTERNS: readonly RegExp[] = [
  /\bhij[oa]s?\s+de\s+puta\b/i,
  /\bvete\s+a\s+la\s+(verga|mierda|chingada)\b/i,
  /\bchinga(s|n|r)?\s+(a\s+)?(tu|su)\s+madre\b/i,
  /\bvale(s|n)?\s+(verga|madre)\b/i,
  /\bno\s+sirve(s|n)?\s+para\s+nada\b/i,
  /\bme\s+caga(s|n)?\b/i,
  /\bfuck\s+you\b/i,
  /\bson\s+of\s+a\s+bitch\b/i,
  /\bpiece\s+of\s+shit\b/i,
  /\bgo\s+to\s+hell\b/i,
  /\bpendej[oa]s?\b/i,
  /\bpendejada(s)?\b/i,
  /\bidi[o0]ta(s)?\b/i,
  /\bimbecil(es)?\b/i,
  /\bestupid[oa]s?\b/i,
  /\btarad[oa]s?\b/i,
  /\bbabos[oa]s?\b/i,
  /\bculer[oa]s?\b/i,
  /\bchingad[oa]s?\b/i,
  /\bchingar\b/i,
  /\bverga(s)?\b/i,
  /\bput[oa]s?\b/i,
  /\bmierda(s)?\b/i,
  /\bcabron(a|es|as)?\b/i,
  /\bhdp\b/i,
  /\bhijueputa(s)?\b/i,
  /\bmalparid[oa]s?\b/i,
  /\bgonorrea(s)?\b/i,
  /\bbolud[oa]s?\b/i,
  /\bpelotud[oa]s?\b/i,
  /\bmamon(a|es|as)?\b/i,
  /\bpinche(s)?\b/i,
  /\bjodete\b/i,
  /\binutil(es)?\b/i,
  /\bbasura\b/i,
  /\bporqueria(s)?\b/i,
  /\bmens[oa]s?\b/i,
  /\btont[oa]s?\b/i,
  /\bbrut[oa]s?\b/i,
  /\bpayas[oa]s?\b/i,
  /\bestafador(es|a|as)?\b/i,
  /\bladron(es|a|as)?\b/i,
  /\bfuck(ing|er|ed|s)?\b/i,
  /\bshit(ty)?\b/i,
  /\bbitch(es)?\b/i,
  /\basshole(s)?\b/i,
  /\bbastard(s)?\b/i,
  /\bmoron(s)?\b/i,
  /\bdumbass(es)?\b/i,
  /\bscammer(s)?\b/i,
];

export function isAbusiveText(text: string): boolean {
  const norm = normalizeIntentText(text);
  return MOBILE_ABUSE_PATTERNS.some((pattern) => pattern.test(norm));
}

const DAY_ORDER: ReadonlyArray<{ es: string; en: string; label: string }> = [
  { es: "lun", en: "mon", label: "Lunes" },
  { es: "mar", en: "tue", label: "Martes" },
  { es: "mie", en: "wed", label: "Miércoles" },
  { es: "jue", en: "thu", label: "Jueves" },
  { es: "vie", en: "fri", label: "Viernes" },
  { es: "sab", en: "sat", label: "Sábado" },
  { es: "dom", en: "sun", label: "Domingo" },
];

export function formatTime12h(rawTime: string): string {
  const trimmed = (rawTime || "").trim();
  if (!trimmed) return "";

  const already12h = /^(\d{1,2})(?::(\d{2}))?\s*(a\.?\s*m\.?|p\.?\s*m\.?)$/i.exec(trimmed);
  if (already12h) {
    const h = Number(already12h[1]);
    const m = already12h[2] || "00";
    const suffix = already12h[3].toLowerCase().startsWith("p") ? "p.m." : "a.m.";
    return `${h}:${m} ${suffix}`;
  }

  const match24 = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(trimmed);
  if (!match24) return trimmed;
  const hour24 = Number(match24[1]);
  const minutes = match24[2];
  if (!Number.isFinite(hour24) || hour24 < 0 || hour24 > 23) return trimmed;

  const period = hour24 >= 12 ? "p.m." : "a.m.";
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${hour12}:${minutes} ${period}`;
}

export function formatBusinessHoursLines(hours: unknown, fallbackText?: string | null): string[] {
  let parsed: unknown = hours;
  if (typeof parsed === "string") {
    const trimmed = parsed.trim();
    if (trimmed.startsWith("{")) {
      try {
        parsed = JSON.parse(trimmed);
      } catch {
        parsed = null;
      }
    } else {
      parsed = null;
    }
  }

  if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
    const record = parsed as Record<string, unknown>;
    const hasAnyKnownDay = DAY_ORDER.some(
      (d) => record[d.es] !== undefined || record[d.en] !== undefined
    );
    if (hasAnyKnownDay) {
      return DAY_ORDER.map((day) => {
        const entry = (record[day.es] !== undefined ? record[day.es] : record[day.en]) as
          | { open?: string | boolean; close?: string; closed?: boolean; isClosed?: boolean }
          | null
          | undefined;
        const isClosed =
          !entry ||
          entry.closed === true ||
          entry.isClosed === true ||
          entry.open === false ||
          typeof entry.open !== "string" ||
          !entry.open.trim() ||
          typeof entry.close !== "string" ||
          !entry.close.trim();
        if (isClosed) {
          return `${day.label}: Cerrado`;
        }
        return `${day.label}: ${formatTime12h(entry.open as string)} a ${formatTime12h(
          entry.close as string
        )}`;
      });
    }
  }

  const cleanFallback = (fallbackText || "").trim();
  if (cleanFallback && !cleanFallback.startsWith("{")) {
    return cleanFallback
      .split(/\s*[·|\n]+\s*/)
      .map((part) => part.trim())
      .filter(Boolean);
  }

  return [];
}

export function formatFullAddress(business: BusinessMetaRecord): string {
  const address = (business.address || "").trim();
  const city = (business.city || "").trim();
  const state = (business.state || "").trim();

  const parts: string[] = [];
  if (address) parts.push(address);
  const lower = normalizeIntentText(address);
  if (city && !lower.includes(normalizeIntentText(city))) parts.push(city);
  if (state && !lower.includes(normalizeIntentText(state))) parts.push(state);
  return parts.join(", ");
}

export function buildLocationMetadata(business: BusinessMetaRecord): ChatLocationMetadata | undefined {
  const lat =
    typeof business.lat === "number" && Number.isFinite(business.lat)
      ? business.lat
      : typeof business.location?.lat === "number" && Number.isFinite(business.location.lat)
      ? business.location.lat
      : null;
  const lng =
    typeof business.lng === "number" && Number.isFinite(business.lng)
      ? business.lng
      : typeof business.location?.lng === "number" && Number.isFinite(business.location.lng)
      ? business.location.lng
      : null;
  const address = formatFullAddress(business);
  if (!address && (lat === null || lng === null)) {
    return undefined;
  }

  const name = (business.name || "Negocio").trim();
  const mapsUrl =
    lat !== null && lng !== null
      ? `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`
      : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
          address || name
        )}`;

  return {
    lat,
    lng,
    name,
    address: address || `${lat}, ${lng}`,
    mapsUrl,
  };
}

export function formatCurrencyAmount(amount: number, currency = "MXN"): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const hasDecimals = Math.abs(safe % 1) > 0.001;
  const formatted = new Intl.NumberFormat("es-MX", {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(safe);
  return `$${formatted} ${currency}`;
}

export function extractFolioCandidate(text: string): string | null {
  const raw = (text || "").trim();
  if (!raw) return null;

  // 1. Explicit OS-XXXXXX / OS 142 prefix
  const osMatch = /\bOS[-\s]?(\d{1,8})\b/i.exec(raw);
  if (osMatch) {
    return `OS-${osMatch[1].padStart(6, "0")}`;
  }

  // 2. Explicit folio/order keyword followed by code
  const norm = normalizeIntentText(raw);
  const keywordMatch =
    /\b(?:folio|orden|nota|ticket|recibo)\s*(?:numero|num|no|#|:|\bes\b|\bde\b)*\s*#?:?\s*([a-z]{0,4}-?\d{1,8})\b/i.exec(
      norm
    );
  if (keywordMatch && /\d/.test(keywordMatch[1])) {
    const code = keywordMatch[1].toUpperCase();
    if (/^\d+$/.test(code)) {
      return `OS-${code.padStart(6, "0")}`;
    }
    return code;
  }

  return null;
}

const COMPLETED_STATUSES = new Set(["listo", "terminado", "ready", "completed", "concluido"]);
const DELIVERED_STATUSES = new Set(["entregado", "delivered"]);
const CANCELLED_STATUSES = new Set(["cancelado", "abandonado", "cancelled", "canceled"]);

const STATUS_LABELS: Record<string, string> = {
  recibido: "Recibido",
  received: "Recibido",
  en_diagnostico: "En diagnóstico",
  diagnostico: "En diagnóstico",
  diagnosing: "En diagnóstico",
  esperando_aprobacion: "Esperando aprobación",
  waiting_approval: "Esperando aprobación",
  esperando_refacciones: "Esperando refacciones",
  waiting_parts: "Esperando refacciones",
  en_reparacion: "En proceso",
  en_proceso: "En proceso",
  in_progress: "En proceso",
};

export function formatServiceOrderReply(params: {
  customerName?: string | null;
  businessName: string;
  requestedFolio: string;
  order: ServiceOrderLookupRecord | null;
}): ReplyEngineResult {
  const firstName = extractFirstName(params.customerName);
  const nameComma = firstName ? `, ${firstName}` : "";
  const businessName = params.businessName || "nuestro negocio";
  const assistantName = formatAssistantDisplayName(businessName);
  const folioFacts = (order: ReplyFacts["order"]): ReplyFacts => ({
    intent: "folio",
    ...(firstName ? { customerFirstName: firstName } : {}),
    order,
    currency: "MXN",
  });

  if (!params.order) {
    return {
      replyText: `Lo sentimos${nameComma}, el servicio con número de folio ${params.requestedFolio} no existe o tu garantía ha caducado.`,
      businessName,
      assistantName,
      intent: "folio",
      facts: folioFacts(null),
      metadata: {
        actions: [{ type: "request_human", label: "Hablar con un técnico / personal" }],
      },
    };
  }

  const order = params.order;
  const statusKey = normalizeIntentText(order.status).replace(/[\s-]+/g, "_");
  const serviceLabel =
    (order.serviceName || "").trim() ||
    (order.problem || "").trim() ||
    (order.assetName || "").trim() ||
    "Servicio registrado";
  const assetLabel = (order.assetName || "").trim() || "tu servicio";
  const orderFacts = folioFacts({ folio: order.folio, status: order.status });

  if (CANCELLED_STATUSES.has(statusKey)) {
    const lines = [
      `Hola${nameComma}, consulté el estado de tu servicio.`,
      "",
      `Tu servicio con número de folio ${order.folio}`,
      `Servicio adquirido: ${serviceLabel}`,
      "",
      "Lo sentimos, tu servicio ha sido cancelado.",
    ];
    const reason = (order.cancellationReason || "").trim();
    if (reason) {
      lines.push(`Motivo: ${reason}`);
    }
    return {
      replyText: lines.join("\n"),
      businessName,
      assistantName,
      intent: "folio",
      facts: orderFacts,
      metadata: {
        actions: [{ type: "request_human", label: "Hablar con un técnico / personal" }],
      },
    };
  }

  if (COMPLETED_STATUSES.has(statusKey)) {
    const lines = [
      `¡Hola${nameComma}! Claro, aquí tienes el avance de tu servicio:`,
      "",
      `Tu servicio con número de folio ${order.folio}`,
      `Servicio adquirido: ${serviceLabel}`,
      "",
      `Estado: Terminado, ya puedes pasar por tu ${assetLabel}.`,
    ];
    return {
      replyText: lines.join("\n"),
      businessName,
      assistantName,
      intent: "folio",
      facts: orderFacts,
    };
  }

  if (DELIVERED_STATUSES.has(statusKey)) {
    const lines = [
      `¡Hola${nameComma}! Claro, aquí tienes el detalle de tu servicio:`,
      "",
      `Tu servicio con número de folio ${order.folio}`,
      `Servicio adquirido: ${serviceLabel}`,
      "",
      "Estado: Entregado.",
    ];
    return {
      replyText: lines.join("\n"),
      businessName,
      assistantName,
      intent: "folio",
      facts: orderFacts,
    };
  }

  const statusLabel = STATUS_LABELS[statusKey] || "En proceso";
  const lines = [
    `¡Hola${nameComma}! Claro, aquí tienes el avance de tu servicio:`,
    "",
    `Tu servicio con número de folio ${order.folio}`,
    `Servicio adquirido: ${serviceLabel}`,
    "",
    `Estado: ${statusLabel}.`,
    "Estamos trabajando duro para brindarte el mejor servicio de calidad, te agradecemos tu paciencia, la espera ya casi termina.",
  ];
  return {
    replyText: lines.join("\n"),
    businessName,
    assistantName,
    intent: "folio",
    facts: orderFacts,
  };
}

const MOBILE_GREETING_WORDS = new Set([
  "hola",
  "holi",
  "holis",
  "buenas",
  "buenos",
  "buen",
  "dia",
  "dias",
  "tarde",
  "tardes",
  "noche",
  "noches",
  "hey",
  "hi",
  "hello",
  "que",
  "tal",
  "onda",
  "saludos",
  "disculpa",
  "disculpe",
  "oye",
  "oiga",
  "por",
  "favor",
  "porfa",
  "amigo",
  "amiga",
  "bro",
  "equipo",
  "alguien",
  "ahi",
]);

const MOBILE_STOP_WORDS = new Set([
  ...MOBILE_GREETING_WORDS,
  "soy",
  "me",
  "llamo",
  "mi",
  "tu",
  "te",
  "se",
  "lo",
  "la",
  "le",
  "les",
  "nos",
  "el",
  "los",
  "las",
  "un",
  "una",
  "uno",
  "de",
  "del",
  "en",
  "con",
  "sin",
  "para",
  "pero",
  "como",
  "donde",
  "cuando",
  "porque",
  "cual",
  "quien",
  "es",
  "son",
  "esta",
  "este",
  "esto",
  "ese",
  "esa",
  "eso",
  "muy",
  "mas",
  "algo",
  "nada",
  "todo",
  "bien",
  "mal",
  "gracias",
  "muchas",
  "mil",
  "ok",
  "okay",
  "vale",
  "va",
  "sale",
  "listo",
  "perfecto",
  "genial",
  "excelente",
  "claro",
  "si",
  "no",
  "ya",
  "solo",
  "tambien",
  "hoy",
  "quiero",
  "quisiera",
  "necesito",
  "tengo",
  "duda",
  "pregunta",
  "consulta",
  "ayuda",
  "ayudar",
  "ayudarme",
  "puedes",
  "podrias",
  "saber",
  "ver",
  "hacer",
  "tienen",
  "tiene",
  "tienes",
  "hay",
  "busco",
  "precio",
  "precios",
  "cuanto",
  "cuesta",
  "cuestan",
  "cobran",
  "cobra",
  "tardan",
  "tarda",
  "stock",
  "disponible",
  "disponibles",
  "existencia",
  "existencias",
  "inventario",
  "catalogo",
  "producto",
  "productos",
  "servicio",
  "servicios",
  "ofrecen",
  "manejan",
  "venden",
  "comprar",
  "cotizar",
  "cotizacion",
  "interesa",
  "jaja",
  "jajaja",
]);

const GENERIC_CATEGORY_TOKENS = new Set([
  "pantalla",
  "pantallas",
  "display",
  "displays",
  "bateria",
  "baterias",
  "cargador",
  "cargadores",
  "cable",
  "cables",
  "funda",
  "fundas",
  "mica",
  "micas",
  "accesorio",
  "accesorios",
  "refaccion",
  "refacciones",
  "pieza",
  "piezas",
  "repuesto",
  "repuestos",
  "tapa",
  "camara",
  "bocina",
  "flexor",
  "centro",
  "carga",
  "cambio",
  "instalacion",
  "reparacion",
  "mantenimiento",
  "diagnostico",
  "revision",
]);

const SERVICE_INTENT_REGEX =
  /\b(servicio|servicios|instalar|instalarla|instalarlo|instalan|instalacion|cambio\s+de|cambiar|reparar|reparacion|reparaciones|mantenimiento|diagnostico|mano\s+de\s+obra|cuanto\s+cobran|cuanto\s+tardan|cuanto\s+se\s+tardan|tiempo\s+de\s+entrega|colocar|colocacion|arreglar|arreglo|afinacion|limpieza|formateo|revision)\b/i;

const PRODUCT_INTENT_REGEX =
  /\b(producto|productos|catalogo|inventario|pieza|piezas|refaccion|refacciones|repuesto|repuestos|articulo|articulos|venden|comprar|pantalla|pantallas|display|bateria|baterias|cargador|cable|funda|mica|accesorio|tapa|camara|flexor|bocina|memoria|ram|ssd|disco|teclado|llanta|aceite|filtro|balatas|tienen|tienes|busco|disponible|disponibles|stock|precio|precios|cuanto\s+(cuesta|cuestan|vale|valen|sale|salen))\b/i;

const EXPLICIT_BOTH_REGEX =
  /\b(productos?\s+y\s+servicios?|servicios?\s+y\s+productos?)\b/i;

const HOURS_INTENT_REGEX =
  /\b(horario|horarios|abierto|abierta|abiertos|abren|cierran|a\s+que\s+hora|horas?\s+de\s+atencion)\b/i;

const LOCATION_INTENT_REGEX =
  /\b(ubicacion|direccion|donde\s+estan|donde\s+quedan|donde\s+se\s+encuentran|como\s+llegar|mapa|maps|calle|sucursal|ubicados)\b/i;

const CONTACT_INTENT_REGEX =
  /\b(telefono|numero\s+de\s+telefono|whatsapp|whats|contacto|correo|email|llamar)\b/i;

const FOLIO_PROMPT_INTENT_REGEX =
  /\b(estatus|estado|avance|como\s+va|seguimiento)\b.*\b(reparacion|servicio|equipo|orden|folio)\b|\b(mi\s+reparacion|mi\s+orden|mi\s+folio)\b/i;

const FORBIDDEN_ATTRIBUTE_KEYS = new Set([
  "cost",
  "costo",
  "supplier",
  "proveedor",
  "margin",
  "margen",
  "profit",
  "ganancia",
  "internalnotes",
  "notasinternas",
]);

const ATTRIBUTE_LABELS: Record<string, string> = {
  color: "Color",
  colores: "Color",
  compatibilidad: "Compatibilidad",
  modelocompatible: "Compatibilidad",
  modeloscompatibles: "Compatibilidad",
  calidad: "Calidad",
  conmarco: "Marco",
  tipopieza: "Tipo",
  tipocomponente: "Tipo",
  especificaciones: "Especificaciones",
  marca: "Marca",
  talla: "Talla",
  tamano: "Tamaño",
  material: "Material",
  capacidad: "Capacidad",
  presentacion: "Presentación",
  garantia: "Garantía",
};

function humanizeAttributeKey(key: string): string {
  const norm = normalizeIntentText(key).replace(/[^a-z0-9]/g, "");
  if (ATTRIBUTE_LABELS[norm]) return ATTRIBUTE_LABELS[norm];
  const spaced = key
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .trim();
  if (!spaced) return "Detalle";
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

function isHiddenAttributeKey(key: string): boolean {
  const norm = normalizeIntentText(key).replace(/[^a-z0-9]/g, "");
  if (norm === "garantia" || norm === "warrantydays" || norm === "warranty") return true;
  for (const forbidden of FORBIDDEN_ATTRIBUTE_KEYS) {
    if (norm.includes(forbidden)) return true;
  }
  return false;
}

function collectDynamicAttributeBlocks(products: CatalogProductRecord[]): string[] {
  const grouped = new Map<string, Set<string>>();

  for (const p of products) {
    const attrs = p.attributes;
    if (!attrs || typeof attrs !== "object") continue;

    for (const [rawKey, rawVal] of Object.entries(attrs)) {
      if (rawVal === null || rawVal === undefined || isHiddenAttributeKey(rawKey)) continue;
      const label = humanizeAttributeKey(rawKey);
      const values: string[] = [];

      if (typeof rawVal === "boolean") {
        if (!rawVal) continue;
        const normKey = normalizeIntentText(rawKey).replace(/[^a-z0-9]/g, "");
        values.push(normKey === "conmarco" ? "Con marco" : "Sí");
      } else if (Array.isArray(rawVal)) {
        for (const item of rawVal) {
          const text = String(item ?? "").trim();
          if (text) values.push(text);
        }
      } else if (typeof rawVal === "string" || typeof rawVal === "number") {
        const text = String(rawVal).trim();
        if (!text || normalizeIntentText(text) === "no aplica") continue;
        if (text.includes(",") || text.includes("/")) {
          const splitParts = text
            .split(/[,/]+/)
            .map((part) => part.trim())
            .filter(Boolean);
          if (splitParts.length > 1) {
            values.push(...splitParts);
          } else {
            values.push(text);
          }
        } else {
          values.push(text);
        }
      }

      if (values.length === 0) continue;
      if (!grouped.has(label)) grouped.set(label, new Set());
      const bucket = grouped.get(label)!;
      for (const v of values) bucket.add(v);
    }
  }

  const lines: string[] = [];
  for (const [label, set] of grouped.entries()) {
    const vals = Array.from(set);
    if (vals.length === 0) continue;
    lines.push("");
    lines.push(`${label}:`);
    for (const val of vals) {
      lines.push(`- ${val}`);
    }
  }
  return lines;
}

function resolveWarrantyText(
  products: CatalogProductRecord[],
  business: BusinessMetaRecord
): string | null {
  for (const p of products) {
    if (typeof p.warranty === "string" && p.warranty.trim()) {
      return p.warranty.trim();
    }
    if (typeof p.warrantyDays === "number" && p.warrantyDays > 0) {
      return `Cuenta con ${p.warrantyDays} días de garantía.`;
    }
    const attrWarranty = p.attributes?.garantia ?? p.attributes?.warranty;
    if (typeof attrWarranty === "string" && attrWarranty.trim()) {
      return attrWarranty.trim();
    }
    const attrDays = p.attributes?.warrantyDays ?? p.attributes?.diasGarantia;
    if (typeof attrDays === "number" && attrDays > 0) {
      return `Cuenta con ${attrDays} días de garantía.`;
    }
  }

  const bizDays = business.warrantyDays ?? business.defaultWarrantyDays;
  if (typeof bizDays === "number" && bizDays > 0) {
    return `Cuenta con ${bizDays} días de garantía.`;
  }
  if (typeof business.warrantyPolicy === "string" && business.warrantyPolicy.trim()) {
    return business.warrantyPolicy.trim();
  }
  return null;
}

function isServiceActiveAndPublic(s: PublicServiceRecord): boolean {
  if (s.isPublic === false || s.isActive === false) return false;
  if (s.expiresAt) {
    const raw = s.expiresAt as { toDate?: () => Date } | string | number | Date;
    const expDate =
      typeof raw === "object" && raw !== null && "toDate" in raw && typeof raw.toDate === "function"
        ? raw.toDate()
        : new Date(raw as string | number | Date);
    if (!Number.isNaN(expDate.getTime()) && expDate.getTime() < Date.now()) {
      return false;
    }
  }
  return true;
}

function tokenizeHaystack(text: string): Set<string> {
  return new Set(
    normalizeIntentText(text)
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter(Boolean)
  );
}

function haystackMatchesToken(haystackNorm: string, haystackWords: Set<string>, token: string): boolean {
  if (/\d/.test(token)) {
    // Model/numeric tokens like "s26", "15", "17", "a55", "s948": require token boundary or prefix match
    if (haystackWords.has(token)) return true;
    const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:[a-z]?)(?:$|[^a-z0-9])`).test(haystackNorm);
  }
  if (haystackWords.has(token)) return true;
  if (token.length >= 4) {
    return haystackNorm.includes(token);
  }
  return false;
}

interface ScoredProduct {
  product: CatalogProductRecord;
  score: number;
  modelHits: number;
  specificHits: number;
  inStock: boolean;
}

function matchProductsPrecisely(
  products: CatalogProductRecord[],
  tokens: string[]
): ScoredProduct[] {
  const activeProducts = products.filter((p) => p.isActive !== false);
  if (tokens.length === 0) return [];

  const modelTokens = tokens.filter((t) => /\d/.test(t));
  const specificTokens = tokens.filter((t) => !GENERIC_CATEGORY_TOKENS.has(t));
  const genericTokens = tokens.filter((t) => GENERIC_CATEGORY_TOKENS.has(t));

  const scored: ScoredProduct[] = [];

  for (const product of activeProducts) {
    const attrValues =
      product.attributes && typeof product.attributes === "object"
        ? Object.entries(product.attributes)
            .filter(([k]) => !isHiddenAttributeKey(k))
            .map(([, v]) => (Array.isArray(v) ? v.join(" ") : typeof v === "string" || typeof v === "number" ? String(v) : ""))
            .join(" ")
        : "";
    const haystackNorm = normalizeIntentText(
      `${product.name || ""} ${product.sku || ""} ${product.category || ""} ${product.categoryId || ""} ${product.description || ""} ${attrValues}`
    );
    const haystackWords = tokenizeHaystack(haystackNorm);

    let modelHits = 0;
    for (const tok of modelTokens) {
      if (haystackMatchesToken(haystackNorm, haystackWords, tok)) modelHits++;
    }

    // Strict model filter: if user named a model/number (e.g. "s26", "17", "a55"), require ALL model tokens to match
    if (modelTokens.length > 0 && modelHits < modelTokens.length) {
      continue;
    }

    let specificHits = 0;
    for (const tok of specificTokens) {
      if (haystackMatchesToken(haystackNorm, haystackWords, tok)) specificHits++;
    }

    let genericHits = 0;
    for (const tok of genericTokens) {
      if (haystackMatchesToken(haystackNorm, haystackWords, tok)) genericHits++;
    }

    // If user gave specific non-generic terms (e.g. "ultra", "iphone", "pro"), require at least one specific match
    if (specificTokens.length > 0 && specificHits === 0) {
      continue;
    }

    const score = modelHits * 5 + specificHits * 2 + genericHits;
    if (score > 0) {
      scored.push({
        product,
        score,
        modelHits,
        specificHits,
        inStock: Number(product.stock ?? 0) > 0,
      });
    }
  }

  if (scored.length === 0) return [];

  scored.sort((a, b) => {
    if (b.modelHits !== a.modelHits) return b.modelHits - a.modelHits;
    if (b.specificHits !== a.specificHits) return b.specificHits - a.specificHits;
    if (b.score !== a.score) return b.score - a.score;
    if (a.inStock !== b.inStock) return Number(b.inStock) - Number(a.inStock);
    return String(a.product.name || "").localeCompare(String(b.product.name || ""));
  });

  // Keep only the top specificity tier so unrelated models are never mixed in
  const best = scored[0];
  return scored.filter(
    (s) => s.modelHits === best.modelHits && s.specificHits === best.specificHits
  );
}

interface ScoredService {
  service: PublicServiceRecord;
  score: number;
}

function matchServices(services: PublicServiceRecord[], tokens: string[]): ScoredService[] {
  const activeServices = services.filter(isServiceActiveAndPublic);
  if (tokens.length === 0) {
    return activeServices.map((service) => ({ service, score: 1 }));
  }

  const scored: ScoredService[] = [];
  for (const service of activeServices) {
    const haystackNorm = normalizeIntentText(
      `${service.name || ""} ${service.description || ""} ${service.category || ""}`
    );
    const haystackWords = tokenizeHaystack(haystackNorm);
    let score = 0;
    for (const tok of tokens) {
      if (haystackMatchesToken(haystackNorm, haystackWords, tok)) {
        score += GENERIC_CATEGORY_TOKENS.has(tok) ? 1 : 2;
      }
    }
    if (score > 0) {
      scored.push({ service, score });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  if (scored.length > 0) {
    const maxScore = scored[0].score;
    return scored.filter((s) => s.score >= Math.max(1, maxScore - 1));
  }
  return [];
}

function formatServiceLine(service: PublicServiceRecord, currency: string): {
  line: string;
  needsExactQuote: boolean;
} {
  const name = (service.name || "Servicio").trim();
  const price = Number(service.price ?? 0);
  const priceMax = Number(service.priceMax ?? 0);
  const priceType = String(service.priceType || "").toLowerCase();

  let pricePart: string;
  let needsExactQuote = false;
  if (priceType === "quote" || price <= 0) {
    pricePart = "por cotización";
    needsExactQuote = true;
  } else if (priceMax > price || priceType === "range") {
    pricePart = `de ${formatCurrencyAmount(price, currency)} a ${formatCurrencyAmount(
      priceMax > price ? priceMax : price,
      currency
    )}`;
    needsExactQuote = true;
  } else {
    pricePart = formatCurrencyAmount(price, currency);
  }

  const durationStr =
    typeof service.duration === "string" && service.duration.trim()
      ? service.duration.trim()
      : typeof service.durationMin === "number" && service.durationMin > 0
      ? `${service.durationMin} min`
      : "";

  const durationPart = durationStr ? ` (duración estimada: ${durationStr})` : "";
  return {
    line: `- ${name}: ${pricePart}${durationPart}`,
    needsExactQuote,
  };
}

function extractRequestedSubject(rawQuery: string, tokens: string[]): string {
  if (tokens.length === 0) return "ese producto";
  const words = rawQuery
    .replace(/[¿?¡!.,;:]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  const tokenSet = new Set(tokens);
  const preserved = words.filter((w) => tokenSet.has(normalizeIntentText(w)));
  if (preserved.length > 0) return preserved.join(" ");
  return tokens.join(" ");
}

function productFact(p: CatalogProductRecord): NonNullable<ReplyFacts["products"]>[number] {
  const fact: NonNullable<ReplyFacts["products"]>[number] = {
    name: (p.name || "Producto").trim() || "Producto",
    price: typeof p.price === "number" ? p.price : Number(p.price || 0),
  };
  if (typeof p.stock === "number") fact.inStock = p.stock > 0;
  const warranty =
    typeof p.warranty === "string" && p.warranty.trim()
      ? p.warranty.trim()
      : typeof p.warrantyDays === "number" && p.warrantyDays > 0
      ? `Cuenta con ${p.warrantyDays} días de garantía.`
      : null;
  if (warranty) fact.warranty = warranty;
  const attributes = collectDynamicAttributeBlocks([p]).filter((l) => l.trim().length > 0);
  if (attributes.length > 0) fact.attributes = attributes;
  return fact;
}

function serviceFact(s: PublicServiceRecord): NonNullable<ReplyFacts["services"]>[number] {
  const durText =
    typeof s.duration === "string" && s.duration.trim()
      ? s.duration.trim()
      : typeof s.durationMin === "number" && s.durationMin > 0
      ? `${s.durationMin} min`
      : null;
  return {
    name: (s.name || "atención").trim() || "atención",
    price: s.price ?? null,
    priceMax: s.priceMax ?? null,
    priceType: s.priceType ?? null,
    duration: durText,
  };
}

export function generateStructuredReply(params: {
  business: BusinessMetaRecord;
  userQuery: string;
  customerName?: string | null;
  priorMessages?: PriorMessageLike[];
  products: CatalogProductRecord[];
  services: PublicServiceRecord[];
}): ReplyEngineResult {
  const { business, userQuery, priorMessages = [], products, services } = params;
  const norm = normalizeIntentText(userQuery);
  const businessName = (business.name || "nuestro negocio").trim() || "nuestro negocio";
  const assistantName = formatAssistantDisplayName(businessName);
  const currency = (business.currency || "MXN").trim() || "MXN";
  const firstName = extractFirstName(params.customerName);
  const nameComma = firstName ? `, ${firstName}` : "";
  const baseFacts = (intent: ReplyIntent): ReplyFacts => ({
    intent,
    ...(firstName ? { customerFirstName: firstName } : {}),
    currency,
  });

  // 1. Insults / abusive language
  if (isAbusiveText(userQuery)) {
    const alreadyWarned = priorMessages.some((m) => {
      const text = m.content || m.text || "";
      if (m.senderType === "AI") {
        const n = normalizeIntentText(text);
        return n.includes("banead") || n.includes("baneo permanente");
      }
      if (m.senderType === "CUSTOMER") {
        return isAbusiveText(text);
      }
      return false;
    });

    if (alreadyWarned) {
      return {
        replyText: `Ya te pedí que mantengamos el respeto en la conversación. Como continúan los insultos, voy a reportar este chat con un administrador de ${businessName}; recuerda que este comportamiento puede resultar en un baneo permanente.`,
        businessName,
        assistantName,
        intent: "abuse",
        facts: baseFacts("abuse"),
        escalateToHuman: true,
        handoffReason: "El cliente reincidió con insultos o lenguaje ofensivo en la conversación.",
      };
    }

    return {
      replyText: `Por favor, mantengamos el respeto. No debes usar insultos ni lenguaje ofensivo, ya que puedes ser baneado permanentemente. Si necesitas ayuda con algo de ${businessName}, con gusto te atiendo.`,
      businessName,
      assistantName,
      intent: "abuse",
      facts: baseFacts("abuse"),
    };
  }

  // 2. Business info: hours, address/location, contact (answer ONLY what was asked)
  const asksHours = HOURS_INTENT_REGEX.test(norm);
  const asksLocation = LOCATION_INTENT_REGEX.test(norm);
  const asksContact = CONTACT_INTENT_REGEX.test(norm);

  if (asksHours || asksLocation || asksContact) {
    const sections: string[] = [];
    let locationMeta: ChatLocationMetadata | undefined;
    const infoFacts = baseFacts("business_info");

    if (asksHours) {
      const hourLines = formatBusinessHoursLines(business.hours, business.businessHours);
      if (hourLines.length > 0) {
        infoFacts.hoursLines = hourLines;
        sections.push(`Nuestro horario en ${businessName} es:\n\n${hourLines.join("\n")}`);
      } else {
        sections.push(`Por el momento no tenemos el horario publicado en ${businessName}.`);
      }
    }

    if (asksLocation) {
      const fullAddress = formatFullAddress(business);
      locationMeta = buildLocationMetadata(business);
      if (fullAddress) {
        infoFacts.address = fullAddress;
        sections.push(`Estamos ubicados en ${fullAddress}.`);
      } else if (locationMeta) {
        sections.push(`Aquí te comparto nuestra ubicación de ${businessName} en el mapa.`);
      } else {
        sections.push(`Por ahora no tenemos la dirección registrada en ${businessName}.`);
      }
    }

    if (asksContact) {
      const contactLines: string[] = [];
      if (business.phone) {
        infoFacts.phone = business.phone;
        contactLines.push(`Teléfono: ${business.phone}`);
      }
      if (business.whatsapp && business.whatsapp !== business.phone) {
        infoFacts.whatsapp = business.whatsapp;
        contactLines.push(`WhatsApp: ${business.whatsapp}`);
      }
      if (contactLines.length > 0) {
        sections.push(contactLines.join("\n"));
      }
    }

    if (sections.length > 0) {
      const opener = `¡Claro que sí${nameComma}!`;
      return {
        replyText: `${opener}\n\n${sections.join("\n\n")}`,
        businessName,
        assistantName,
        intent: "business_info",
        facts: infoFacts,
        metadata: locationMeta ? { location: locationMeta } : undefined,
      };
    }

    return {
      replyText: `Por ahora no tengo esos datos registrados de ${businessName}. ¿Quieres que te comunique con alguien del personal para confirmártelos?`,
      businessName,
      assistantName,
      intent: "business_info",
      facts: infoFacts,
      metadata: {
        actions: [{ type: "request_human", label: "Hablar con un técnico / personal" }],
      },
    };
  }

  // 3. Folio inquiry without a number yet
  if (FOLIO_PROMPT_INTENT_REGEX.test(norm) && !extractFolioCandidate(userQuery)) {
    return {
      replyText: `¡Con gusto${nameComma}! Para consultar el estado actual de tu servicio, compárteme el número de folio que aparece en tu recibo (por ejemplo, OS-000142).`,
      businessName,
      assistantName,
      intent: "folio_prompt",
      facts: baseFacts("folio_prompt"),
    };
  }

  // 4. Pure greetings & casual small talk
  const rawWords = norm
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map((w) =>
      w
        .replace(/^hola+$/i, "hola")
        .replace(/^buena+s$/i, "buenas")
        .replace(/^hey+$/i, "hey")
        .replace(/^hi+$/i, "hi")
    );

  const asksServices = SERVICE_INTENT_REGEX.test(norm);
  const asksProducts = PRODUCT_INTENT_REGEX.test(norm);
  const asksBoth = EXPLICIT_BOTH_REGEX.test(norm);
  const hasCommercialIntent = asksServices || asksProducts || asksBoth;

  if (rawWords.length > 0 && rawWords.every((w) => MOBILE_GREETING_WORDS.has(w))) {
    const timeGreeting = /\bbuenos\s+dias\b/.test(norm)
      ? "Buenos días"
      : /\bbuenas\s+tardes\b/.test(norm)
      ? "Buenas tardes"
      : /\bbuenas\s+noches\b/.test(norm)
      ? "Buenas noches"
      : "";
    const greeting = timeGreeting
      ? `¡Hola${nameComma}! ${timeGreeting}, bienvenido a ${businessName}. ¿En qué puedo ayudarte hoy?`
      : `¡Hola${nameComma}! Bienvenido a ${businessName}, ¿en qué puedo ayudarte hoy?`;
    return {
      replyText: greeting,
      businessName,
      assistantName,
      intent: "greeting",
      facts: baseFacts("greeting"),
    };
  }

  if (!hasCommercialIntent && /\b(como\s+estas|como\s+andas|todo\s+bien|como\s+te\s+va)\b/i.test(norm)) {
    return {
      replyText: `¡Todo muy bien por aquí${nameComma}, gracias por preguntar! ¿En qué te puedo ayudar hoy en ${businessName}?`,
      businessName,
      assistantName,
      intent: "smalltalk",
      facts: baseFacts("smalltalk"),
    };
  }

  if (!hasCommercialIntent && /\b(gracias|muchas\s+gracias|mil\s+gracias|te\s+agradezco)\b/i.test(norm) && rawWords.length <= 10) {
    return {
      replyText: `¡Con mucho gusto${nameComma}! Si necesitas algo más, aquí estoy para ayudarte.`,
      businessName,
      assistantName,
      intent: "thanks",
      facts: baseFacts("thanks"),
    };
  }

  if (!hasCommercialIntent && /\b(adios|hasta\s+luego|nos\s+vemos|chao|chau|bye)\b/i.test(norm) && rawWords.length <= 10) {
    return {
      replyText: `¡Hasta luego${nameComma}! Que tengas un excelente día. Cuando necesites algo de ${businessName}, aquí estamos.`,
      businessName,
      assistantName,
      intent: "goodbye",
      facts: baseFacts("goodbye"),
    };
  }

  const tokens = rawWords.filter((t) => t.length >= 2 && !MOBILE_STOP_WORDS.has(t));
  const activeServices = services.filter(isServiceActiveAndPublic);
  const activeProducts = products.filter((p) => p.isActive !== false);

  // 5. Explicit BOTH products and services requested
  if (asksBoth) {
    const inStockProducts = activeProducts.filter((p) => Number(p.stock ?? 0) > 0);
    const lines: string[] = [`¡Claro que sí${nameComma}! Esto es lo que ofrecemos en ${businessName}:`];

    if (inStockProducts.length > 0) {
      lines.push("", "Productos disponibles:");
      for (const p of inStockProducts.slice(0, 5)) {
        lines.push(`- ${p.name || "Producto"} - ${formatCurrencyAmount(Number(p.price || 0), currency)}`);
      }
    }

    if (activeServices.length > 0) {
      lines.push("", "Servicios disponibles:");
      for (const s of activeServices.slice(0, 5)) {
        lines.push(formatServiceLine(s, currency).line);
      }
    }

    if (inStockProducts.length === 0 && activeServices.length === 0) {
      return {
        replyText: `Por el momento no tenemos productos ni servicios publicados en ${businessName}. Si gustas, te puedo comunicar con nuestro personal.`,
        businessName,
        assistantName,
        intent: "catalog_both",
        facts: baseFacts("catalog_both"),
        metadata: {
          actions: [{ type: "request_human", label: "Hablar con el técnico / personal" }],
        },
      };
    }

    lines.push("", "¿Buscas algún producto o servicio en específico?");
    return {
      replyText: lines.join("\n"),
      businessName,
      assistantName,
      intent: "catalog_both",
      facts: {
        ...baseFacts("catalog_both"),
        ...(inStockProducts.length > 0
          ? { products: inStockProducts.slice(0, 5).map(productFact) }
          : {}),
        ...(activeServices.length > 0
          ? { services: activeServices.slice(0, 5).map(serviceFact) }
          : {}),
      },
    };
  }

  // 6. Service inquiry (strictly services, NEVER mixed with products)
  if (asksServices) {
    if (activeServices.length === 0) {
      return {
        replyText: `Por el momento no tenemos servicios publicados en ${businessName}. Puedes hablar directamente con nuestro personal para cotizar lo que necesitas.`,
        businessName,
        assistantName,
        intent: "services",
        facts: baseFacts("services"),
        metadata: {
          actions: [{ type: "request_human", label: "Hablar con el técnico / personal" }],
        },
      };
    }

    const matched = matchServices(activeServices, tokens);
    const toShow = matched.length > 0 ? matched.slice(0, 4).map((m) => m.service) : activeServices.slice(0, 5);
    const lines: string[] = [];
    let shouldOfferHuman = false;

    if (toShow.length === 1) {
      const s = toShow[0];
      const formatted = formatServiceLine(s, currency);
      shouldOfferHuman = formatted.needsExactQuote || /\b(instalar|instalarla|instalarlo|cotiz|exacto)\b/i.test(norm);
      const priceVal = Number(s.price ?? 0);
      const priceMaxVal = Number(s.priceMax ?? 0);
      const priceType = String(s.priceType || "").toLowerCase();

      let pricePhrase: string;
      if (priceType === "quote" || priceVal <= 0) {
        pricePhrase = "se cotiza según la revisión";
      } else if (priceMaxVal > priceVal || priceType === "range") {
        pricePhrase = `tiene un costo de ${formatCurrencyAmount(priceVal, currency)} hasta ${formatCurrencyAmount(
          priceMaxVal > priceVal ? priceMaxVal : priceVal,
          currency
        )}`;
      } else {
        pricePhrase = `tiene un costo de ${formatCurrencyAmount(priceVal, currency)}`;
      }

      const durText =
        typeof s.duration === "string" && s.duration.trim()
          ? s.duration.trim()
          : typeof s.durationMin === "number" && s.durationMin > 0
          ? `${s.durationMin} min`
          : "";

      lines.push(`¡Claro que sí${nameComma}!`);
      lines.push("");
      lines.push(
        `El servicio de ${s.name || "atención"} ${pricePhrase}${
          durText ? ` y tiene una duración estimada de ${durText}` : ""
        }.`
      );
      if (typeof s.description === "string" && s.description.trim()) {
        lines.push("");
        lines.push(s.description.trim());
      }
      if (typeof s.warranty === "string" && s.warranty.trim()) {
        lines.push("");
        lines.push(s.warranty.trim());
      } else if (typeof s.warrantyDays === "number" && s.warrantyDays > 0) {
        lines.push("");
        lines.push(`Cuenta con ${s.warrantyDays} días de garantía.`);
      }
    } else {
      lines.push(
        matched.length > 0
          ? `¡Claro que sí${nameComma}! Estos son los servicios disponibles en ${businessName}:`
          : `¡Claro que sí${nameComma}! Estos son nuestros servicios activos en ${businessName}:`
      );
      lines.push("");
      for (const s of toShow) {
        const formatted = formatServiceLine(s, currency);
        if (formatted.needsExactQuote) shouldOfferHuman = true;
        lines.push(formatted.line);
      }
    }

    const actions: ChatMessageAction[] = [];
    const hasServiceWarranty = toShow.some(
      (s) =>
        (typeof s.warranty === "string" && s.warranty.trim().length > 0) ||
        (typeof s.warrantyDays === "number" && s.warrantyDays > 0)
    );
    if (hasServiceWarranty) {
      actions.push({ type: "warranty_policies", label: "Consultar Políticas de Garantía" });
    }
    if (shouldOfferHuman || matched.length === 0) {
      lines.push("");
      lines.push("Si deseas un precio exacto o confirmar detalles, puedes hablar directamente con nuestro personal.");
      actions.push({ type: "request_human", label: "Hablar con el técnico / personal" });
    } else {
      lines.push("");
      lines.push("¿Te gustaría agendar o consultar algo más?");
    }

    return {
      replyText: lines.join("\n"),
      businessName,
      assistantName,
      intent: "services",
      facts: { ...baseFacts("services"), services: toShow.map(serviceFact) },
      metadata: actions.length > 0 ? { actions } : undefined,
    };
  }

  // 7. Product inquiry (strictly products, NEVER mixed with services or stock counts)
  if (asksProducts || tokens.length > 0) {
    // General catalog browsing ("qué productos tienen disponibles?")
    if (tokens.length === 0) {
      const inStockProducts = activeProducts.filter((p) => Number(p.stock ?? 0) > 0);
      if (inStockProducts.length === 0) {
        return {
          replyText: `Por el momento no tenemos productos disponibles en el catálogo de ${businessName}. Si gustas, puedes hablar con nuestro personal.`,
          businessName,
          assistantName,
          intent: "products",
          facts: baseFacts("products"),
          metadata: {
            actions: [{ type: "request_human", label: "Hablar con el técnico / personal" }],
          },
        };
      }
      const lines = [
        `¡Claro que sí${nameComma}! Estos son algunos productos disponibles en ${businessName}:`,
        "",
        ...inStockProducts
          .slice(0, 5)
          .map((p) => `- ${p.name || "Producto"} - ${formatCurrencyAmount(Number(p.price || 0), currency)}`),
        "",
        "Dime qué producto o modelo buscas y te doy el detalle exacto.",
      ];
      return {
        replyText: lines.join("\n"),
        businessName,
        assistantName,
        intent: "products",
        facts: {
          ...baseFacts("products"),
          products: inStockProducts.slice(0, 5).map(productFact),
        },
      };
    }

    const matched = matchProductsPrecisely(activeProducts, tokens);
    const inStockMatches = matched.filter((m) => m.inStock).map((m) => m.product);
    const outOfStockMatches = matched.filter((m) => !m.inStock).map((m) => m.product);

    if (inStockMatches.length > 0) {
      const toShow = inStockMatches.slice(0, 4);
      const subjectLabel =
        toShow.length === 1
          ? (toShow[0].name || extractRequestedSubject(userQuery, tokens)).trim()
          : extractRequestedSubject(userQuery, tokens);

      const lines: string[] = [
        `¡Sí, claro${nameComma}!`,
        `Contamos con ${subjectLabel} disponible:`,
        "",
      ];

      for (const p of toShow) {
        lines.push(`- ${p.name || "Producto"} - ${formatCurrencyAmount(Number(p.price || 0), currency)}`);
      }

      const attrLines = collectDynamicAttributeBlocks(toShow);
      if (attrLines.length > 0) {
        lines.push(...attrLines);
      }

      const actions: ChatMessageAction[] = [];
      const warrantyText = resolveWarrantyText(toShow, business);
      if (warrantyText) {
        lines.push("");
        lines.push(warrantyText);
        actions.push({ type: "warranty_policies", label: "Consultar Políticas de Garantía" });
      }

      if (activeServices.length > 0) {
        const hasInstallService = activeServices.some((s) =>
          /\b(instal|cambio|coloc)/i.test(normalizeIntentText(`${s.name || ""} ${s.description || ""}`))
        );
        lines.push("");
        lines.push(
          hasInstallService
            ? "¿Te gustaría apartarlo o necesitas también el servicio de instalación?"
            : "¿Te gustaría apartarlo o necesitas también alguno de nuestros servicios?"
        );
      } else {
        lines.push("");
        lines.push("¿Te gustaría apartarlo o tienes alguna otra duda?");
      }

      return {
        replyText: lines.join("\n"),
        businessName,
        assistantName,
        intent: "products",
        facts: {
          ...baseFacts("products"),
          products: toShow.map(productFact),
          requestedSubject: extractRequestedSubject(userQuery, tokens),
        },
        metadata: actions.length > 0 ? { actions } : undefined,
      };
    }

    if (outOfStockMatches.length > 0) {
      const productName = (outOfStockMatches[0].name || extractRequestedSubject(userQuery, tokens)).trim();
      return {
        replyText: `Lo sentimos${nameComma}, por el momento no contamos con ${productName} disponible, puedes preguntar de nuevo en un par de días y esperamos poder contar con ello pronto.\n\n¿Hay algo más con lo que pueda ayudarte?`,
        businessName,
        assistantName,
        intent: "products",
        facts: {
          ...baseFacts("products"),
          products: [productFact(outOfStockMatches[0])],
          requestedSubject: extractRequestedSubject(userQuery, tokens),
        },
      };
    }

    if (asksProducts) {
      const requestedSubject = extractRequestedSubject(userQuery, tokens);
      return {
        replyText: `Lo sentimos${nameComma}, por el momento no contamos con ${requestedSubject} disponible en ${businessName}, puedes preguntar de nuevo en un par de días y esperamos poder contar con ello pronto.\n\nSi deseas verificar si se puede conseguir sobre pedido, puedes hablar con nuestro personal.`,
        businessName,
        assistantName,
        intent: "products",
        facts: { ...baseFacts("products"), requestedSubject },
        metadata: {
          actions: [{ type: "request_human", label: "Hablar con el técnico / personal" }],
        },
      };
    }
  }

  // 8. Open question fallback
  return {
    replyText: `¡Con gusto te ayudo${nameComma}! Puedo apoyarte con productos, servicios, horarios, dirección o el estado de tu servicio con tu número de folio. Si tu consulta es sobre otro tema o prefieres atención directa, puedes hablar con nuestro personal.`,
    businessName,
    assistantName,
    intent: "open",
    facts: baseFacts("open"),
    metadata: {
      actions: [{ type: "request_human", label: "Hablar con el técnico / personal" }],
    },
  };
}
