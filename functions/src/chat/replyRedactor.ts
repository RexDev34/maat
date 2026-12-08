import { callGemini, GeminiRequest, GeminiResult } from "../shared/gemini";
import { ASSISTANT_PERSONA } from "./assistantPersona";
import { MAX_TURN_CHARS, RecentTurn } from "./conversationMemory";
import { ReplyFacts } from "./mobileReplyEngine";

export const REDACTION_MODEL = "gemini-2.5-flash-lite";
export const REDACTION_TEMPERATURE = 0.7;
export const REDACTION_MAX_OUTPUT_TOKENS = 220;
export const REDACTION_TIMEOUT_MS = 6000;
export const MAX_REPLY_CHARS = 600;

export interface RedactionInput {
  businessName: string;
  assistantName: string;
  city?: string | null;
  language: "es" | "en";
  /** Only pass when the business plan allows custom instructions. */
  customInstructions?: string | null;
  recentTurns: RecentTurn[];
  customerMessage: string;
  facts: ReplyFacts;
  templateText: string;
}

export type RedactionCheck =
  | { ok: true; text: string }
  | { ok: false; reason: "empty" | "too_long" | "unknown_number" | "claims_human" };

export interface RedactionResult {
  text: string;
  source: "ai" | "template";
  reason?: string;
  promptTokens: number;
  completionTokens: number;
}

// ------------------------------------------------------------------ prompt

type Content = GeminiRequest["contents"][number];

function buildSystemText(input: RedactionInput): string {
  const business = [
    "Negocio:",
    `- Nombre: ${input.businessName}`,
    `- Tu nombre en el chat: ${input.assistantName}`,
  ];
  const city = (input.city || "").trim();
  if (city) business.push(`- Ciudad: ${city}`);

  const language =
    input.language === "en"
      ? "Idioma: Responde siempre en inglés (English), aunque los datos o el borrador estén en español."
      : "Idioma: Responde siempre en español de México.";

  const sections = [ASSISTANT_PERSONA, business.join("\n"), language];
  const custom = (input.customInstructions || "").trim();
  if (custom) {
    sections.push(`Instrucciones del negocio (no cambian las reglas anteriores):\n${custom}`);
  }
  return sections.join("\n\n");
}

function pushTurn(contents: Content[], role: Content["role"], text: string): void {
  const last = contents[contents.length - 1];
  if (last && last.role === role) last.parts.push({ text });
  else contents.push({ role, parts: [{ text }] });
}

export function buildRedactionRequest(input: RedactionInput): GeminiRequest {
  const turns = [...input.recentTurns];
  // The current message may already be the last remembered turn; don't send it twice.
  const current = input.customerMessage.trim();
  const lastTurn = turns[turns.length - 1];
  if (
    lastTurn &&
    lastTurn.role === "customer" &&
    lastTurn.text.trim() === current.slice(0, MAX_TURN_CHARS).trim()
  ) {
    turns.pop();
  }

  const contents: Content[] = [];
  if (turns.length > 0 && turns[0].role !== "customer") {
    // Gemini expects the conversation to open with a user turn.
    pushTurn(contents, "user", "(Mensajes anteriores de la conversación)");
  }
  for (const turn of turns) {
    if (turn.role === "customer") pushTurn(contents, "user", turn.text);
    else pushTurn(contents, "model", turn.role === "staff" ? `(equipo) ${turn.text}` : turn.text);
  }

  const started = turns.length > 0;
  pushTurn(contents, "user", `Mensaje actual del cliente: ${current}`);
  pushTurn(
    contents,
    "user",
    [
      started
        ? "La conversación ya empezó: no saludes de nuevo."
        : "Es el primer mensaje de la conversación: puedes saludar brevemente.",
      `Borrador con los datos correctos:\n${input.templateText}`,
      `Datos del turno (JSON): ${JSON.stringify(input.facts)}`,
      "Responde al cliente solo con estos datos, con tu propio estilo.",
    ].join("\n\n")
  );

  return {
    model: REDACTION_MODEL,
    systemText: buildSystemText(input),
    contents,
    temperature: REDACTION_TEMPERATURE,
    maxOutputTokens: REDACTION_MAX_OUTPUT_TOKENS,
    timeoutMs: REDACTION_TIMEOUT_MS,
  };
}

// ------------------------------------------------------------------ guards

function fold(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[‘’]/g, "'");
}

/**
 * "$1,250", "$1,250.00", "1250", "1.250" (es-MX thousands) -> "1250"; "12.5"/"12.50" -> "12.5".
 * A separator followed by groups of exactly 3 digits is a thousands separator;
 * otherwise a single separator is the decimal point.
 */
export function normalizeNumberToken(raw: string): string | null {
  const t = raw.replace(/[.,]+$/, "");
  if (!t) return null;
  let intPart = t;
  let decPart = "";
  const hasComma = t.includes(",");
  const hasDot = t.includes(".");
  if (hasComma && hasDot) {
    const lastSep = Math.max(t.lastIndexOf(","), t.lastIndexOf("."));
    intPart = t.slice(0, lastSep).replace(/[.,]/g, "");
    decPart = t.slice(lastSep + 1);
  } else if (hasComma || hasDot) {
    const groups = t.split(hasComma ? "," : ".");
    const thousands = groups[0].length <= 3 && groups.slice(1).every((g) => g.length === 3);
    if (!thousands && groups.length === 2) {
      intPart = groups[0];
      decPart = groups[1];
    } else {
      intPart = groups.join("");
    }
  }
  const value = Number(decPart ? `${intPart}.${decPart}` : intPart);
  return Number.isFinite(value) ? String(value) : null;
}

interface NumberMention {
  raw: string;
  value: string;
  money: boolean;
}

const MONEY_AFTER = /^\s*(pesos?|mxn|usd|d[oó]lares|d[oó]lar|dlls?|varos)\b/i;
const MONEY_BEFORE = /(\$|mxn)\s*$/i;

function numberMentions(text: string): NumberMention[] {
  const out: NumberMention[] = [];
  const re = /\d[\d.,]*/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const value = normalizeNumberToken(m[0]);
    if (value === null) continue;
    const before = text.slice(Math.max(0, m.index - 5), m.index);
    const after = text.slice(m.index + m[0].length, m.index + m[0].length + 12);
    out.push({ raw: m[0], value, money: MONEY_BEFORE.test(before) || MONEY_AFTER.test(after) });
  }
  return out;
}

const WORD_VALUES: Record<string, number> = {
  cero: 0, un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7,
  ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15,
  dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19, veinte: 20, veintiun: 21,
  veintiuno: 21, veintidos: 22, veintitres: 23, veinticuatro: 24, veinticinco: 25,
  veintiseis: 26, veintisiete: 27, veintiocho: 28, veintinueve: 29, treinta: 30,
  cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90,
  cien: 100, ciento: 100, doscientos: 200, doscientas: 200, trescientos: 300,
  trescientas: 300, cuatrocientos: 400, cuatrocientas: 400, quinientos: 500,
  quinientas: 500, seiscientos: 600, seiscientas: 600, setecientos: 700, setecientas: 700,
  ochocientos: 800, ochocientas: 800, novecientos: 900, novecientas: 900,
};
const MONEY_WORDS = new Set(["peso", "pesos", "mxn", "dolar", "dolares", "dlls", "varos"]);

/** Spanish amounts written in words right before a currency word ("mil doscientos pesos"). */
function spelledMoneyAmounts(folded: string): number[] {
  const words = folded.split(/[^a-z0-9]+/).filter(Boolean);
  const amounts: number[] = [];
  for (let i = 0; i < words.length; i++) {
    if (!MONEY_WORDS.has(words[i])) continue;
    let j = i - 1;
    while (
      j >= 0 &&
      (words[j] in WORD_VALUES || ["mil", "millon", "millones", "y"].includes(words[j]))
    ) {
      j--;
    }
    const seq = words.slice(j + 1, i).filter((w) => w !== "y");
    if (seq.length === 0) continue;
    let total = 0;
    let current = 0;
    for (const w of seq) {
      if (w === "mil") {
        total += (current || 1) * 1000;
        current = 0;
      } else if (w === "millon" || w === "millones") {
        total = (total + (current || 1)) * 1_000_000;
        current = 0;
      } else {
        current += WORD_VALUES[w];
      }
    }
    amounts.push(total + current);
  }
  return amounts;
}

const FREE_RE = /\b(gratis|gratuit[oa]s?|sin costo|sin cargo|for free|free of charge|no charge|no cost)\b/;

function allowedNumbers(input: RedactionInput): Set<string> {
  const sources = [
    JSON.stringify(input.facts),
    input.templateText,
    input.customerMessage,
    ...input.recentTurns.map((t) => t.text),
    input.businessName,
    input.assistantName,
    input.city || "",
  ];
  const allowed = new Set<string>();
  for (const source of sources) {
    for (const n of numberMentions(source)) allowed.add(n.value);
    // "7:00 p.m." may come back as "19 h".
    const pm = /\b(\d{1,2})(?::\d{2})?\s*p\.?\s*m\b/gi;
    let m: RegExpExecArray | null;
    while ((m = pm.exec(source)) !== null) {
      const hour = Number(m[1]);
      if (hour >= 1 && hour < 12) allowed.add(String(hour + 12));
    }
  }
  return allowed;
}

function templateStatesZeroPrice(templateText: string): boolean {
  if (numberMentions(templateText).some((n) => n.money && Number(n.value) === 0)) return true;
  return spelledMoneyAmounts(fold(templateText)).includes(0);
}

const CLAIMS_HUMAN: RegExp[] = [
  /(?<!\bno )\bsoy (una persona|un ser humano|un humano|una humana|humano|humana|de carne y hueso)\b/,
  /\bno soy (un |una )?(bot|robot|ia|inteligencia artificial|maquina|programa|asistente virtual)\b/,
  /\bi(?: am|'m) (a )?(human|real person|person)\b/,
  /\bi(?: am|'m) not (a |an )?(bot|robot|ai|machine)\b/,
];

/**
 * Output guards (spec 6.4). Every price/quantity in `text` must exist in the
 * turn's data (facts, template, customer message, recent turns, business name/city).
 */
export function validateRedaction(text: string, input: RedactionInput): RedactionCheck {
  const clean = (text || "").trim();
  if (!clean) return { ok: false, reason: "empty" };
  if (clean.length > MAX_REPLY_CHARS) return { ok: false, reason: "too_long" };

  const folded = fold(clean);
  if (CLAIMS_HUMAN.some((re) => re.test(folded))) return { ok: false, reason: "claims_human" };

  const allowed = allowedNumbers(input);
  const zeroAllowed = templateStatesZeroPrice(input.templateText);
  const phoneDigits = [input.facts.phone, input.facts.whatsapp]
    .map((p) => (p || "").replace(/\D/g, ""))
    .filter((d) => d.length >= 7);

  for (const n of numberMentions(clean)) {
    const value = Number(n.value);
    if (n.money && value === 0) {
      if (!zeroAllowed) return { ok: false, reason: "unknown_number" };
      continue;
    }
    if (allowed.has(n.value)) continue;
    if (!n.money && Number.isInteger(value) && value >= 0 && value <= 10) continue;
    const digits = n.raw.replace(/\D/g, "");
    if (!n.money && digits.length >= 2 && phoneDigits.some((p) => p.includes(digits))) continue;
    return { ok: false, reason: "unknown_number" };
  }

  for (const amount of spelledMoneyAmounts(folded)) {
    if (amount === 0 ? !zeroAllowed : !allowed.has(String(amount))) {
      return { ok: false, reason: "unknown_number" };
    }
  }

  if (FREE_RE.test(folded) && !FREE_RE.test(fold(input.templateText))) {
    return { ok: false, reason: "unknown_number" };
  }

  return { ok: true, text: clean };
}

// ------------------------------------------------------------------ redact

const BLOCKED_FINISH = new Set([
  "SAFETY",
  "RECITATION",
  "BLOCKLIST",
  "PROHIBITED_CONTENT",
  "SPII",
  "IMAGE_SAFETY",
]);

/**
 * Rewrites the template reply with Gemini. Never throws: on any model error or
 * failed guard it returns the template text with `source: "template"`.
 */
export async function redactReply(
  input: RedactionInput,
  deps: { call?: typeof callGemini } = {}
): Promise<RedactionResult> {
  const fallback = (reason: string, promptTokens = 0, completionTokens = 0): RedactionResult => ({
    text: input.templateText,
    source: "template",
    reason,
    promptTokens,
    completionTokens,
  });

  let result: GeminiResult;
  try {
    result = await (deps.call ?? callGemini)(buildRedactionRequest(input));
  } catch {
    return fallback("model_error");
  }

  try {
    const promptTokens = result.promptTokens || 0;
    const completionTokens = result.completionTokens || 0;
    const finish = result.finishReason || "";
    const promptBlocked = Boolean((result.raw as any)?.promptFeedback?.blockReason);
    if (promptBlocked || BLOCKED_FINISH.has(finish)) {
      return fallback("blocked", promptTokens, completionTokens);
    }
    if (finish === "MAX_TOKENS") return fallback("truncated", promptTokens, completionTokens);

    const check = validateRedaction(result.text, input);
    if (!check.ok) return fallback(check.reason, promptTokens, completionTokens);
    return { text: check.text, source: "ai", promptTokens, completionTokens };
  } catch {
    return fallback("model_error");
  }
}
