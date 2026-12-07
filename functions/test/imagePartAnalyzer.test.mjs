import test from "node:test";
import assert from "node:assert/strict";
import {
  buildImageAnalysisReply,
  parseGeminiPartResponse,
  validateIncomingChatImages,
} from "../lib/chat/imagePartAnalyzer.js";
import {
  evaluateDailyImageQuota,
  getMexicoDateKey,
} from "../lib/security/rateLimits.js";

const SAMPLE_TINY_JPEG_BASE64 = Buffer.from(
  "FFD8FFE000104A46494600010100000100010000FFDB00430003020203020203",
  "hex"
).toString("base64");

test("validateIncomingChatImages enforces max 2 images per message and rejects uncompressed bloat", () => {
  const validTwo = validateIncomingChatImages([
    { base64: SAMPLE_TINY_JPEG_BASE64, mimeType: "image/jpeg" },
    { base64: `data:image/jpeg;base64,${SAMPLE_TINY_JPEG_BASE64}`, mimeType: "image/jpg" },
  ]);
  assert.equal(validTwo.length, 2);
  assert.equal(validTwo[0].mimeType, "image/jpeg");
  assert.equal(validTwo[1].mimeType, "image/jpeg");

  // 3 images must fail
  assert.throws(
    () =>
      validateIncomingChatImages([
        { base64: SAMPLE_TINY_JPEG_BASE64, mimeType: "image/jpeg" },
        { base64: SAMPLE_TINY_JPEG_BASE64, mimeType: "image/jpeg" },
        { base64: SAMPLE_TINY_JPEG_BASE64, mimeType: "image/jpeg" },
      ]),
    /máximo 2 imágenes por mensaje/i
  );

  // Oversized image (> 450 KB decoded) must fail
  const oversized = Buffer.alloc(460 * 1024, 1).toString("base64");
  assert.throws(
    () => validateIncomingChatImages([{ base64: oversized, mimeType: "image/jpeg" }]),
    /tamaño máximo comprimido/i
  );
});

test("evaluateDailyImageQuota strictly enforces 10 images/day cap without exceptions", () => {
  // 8 used + 2 incoming = 10 allowed
  const ok = evaluateDailyImageQuota({ usedToday: 8, incomingCount: 2 });
  assert.equal(ok.allowed, true);
  assert.equal(ok.nextUsed, 10);
  assert.equal(ok.remainingAfter, 0);

  // 9 used + 2 incoming = blocked (only 1 remaining)
  const partialBlock = evaluateDailyImageQuota({ usedToday: 9, incomingCount: 2 });
  assert.equal(partialBlock.allowed, false);
  assert.match(partialBlock.reason || "", /queda 1 imagen disponible/i);

  // 10 used + 1 incoming = blocked (hard daily cap)
  const hardBlock = evaluateDailyImageQuota({ usedToday: 10, incomingCount: 1 });
  assert.equal(hardBlock.allowed, false);
  assert.match(hardBlock.reason || "", /10 imágenes analizadas por día/i);

  // 3 incoming in one message = blocked even at 0 used
  const perMsgBlock = evaluateDailyImageQuota({ usedToday: 0, incomingCount: 3 });
  assert.equal(perMsgBlock.allowed, false);
  assert.match(perMsgBlock.reason || "", /máximo 2 imágenes por mensaje/i);

  const dateKey = getMexicoDateKey(new Date("2026-06-15T18:00:00Z"));
  assert.equal(dateKey, "2026-06-15");
});

test("parseGeminiPartResponse parses structured part JSON + web grounding sources", () => {
  const raw = {
    candidates: [
      {
        content: {
          parts: [
            {
              text: "```json\n" + JSON.stringify({
                partName: "Pantalla Display OLED con Flex",
                brand: "Apple",
                model: "iPhone 15",
                partNumber: "A3090-OLED-FLEX",
                category: "Pantalla",
                condition: "Cristal estrellado en esquina inferior",
                summary: "Display OLED de reemplazo compatible con iPhone 15.",
                estimatedPriceMinMxn: 1850,
                estimatedPriceMaxMxn: 3400,
                priceNotes: "Incell económica desde $1,850 MXN; OLED Soft/Original hasta $3,400 MXN.",
                searchKeywords: ["pantalla", "iPhone 15", "OLED"],
                confidence: "high",
              }) + "\n```",
            },
          ],
        },
        groundingMetadata: {
          webSearchQueries: ["pantalla iPhone 15 OLED precio mexico"],
          groundingChunks: [
            { web: { title: "Mercado Libre MX - Pantalla iPhone 15 OLED", uri: "https://articulo.mercadolibre.com.mx/MLM-123" } },
            { web: { title: "Amazon México - Display iPhone 15", uri: "https://www.amazon.com.mx/dp/B0EXAMPLE" } },
          ],
        },
      },
    ],
    usageMetadata: { promptTokenCount: 620, candidatesTokenCount: 190, totalTokenCount: 810 },
  };

  const parsed = parseGeminiPartResponse(raw);
  assert.equal(parsed.partName, "Pantalla Display OLED con Flex");
  assert.equal(parsed.brand, "Apple");
  assert.equal(parsed.model, "iPhone 15");
  assert.equal(parsed.partNumber, "A3090-OLED-FLEX");
  assert.equal(parsed.estimatedPriceMinMxn, 1850);
  assert.equal(parsed.estimatedPriceMaxMxn, 3400);
  assert.equal(parsed.usedWebSearch, true);
  assert.equal(parsed.webSources.length, 2);
});

test("buildImageAnalysisReply combines external web reference with real business catalog match", () => {
  const analysis = {
    partName: "Pantalla OLED iPhone 15",
    brand: "Apple",
    model: "iPhone 15",
    partNumber: "A3090",
    category: "Pantalla",
    condition: "Pantalla fracturada",
    summary: "Display OLED para Apple iPhone 15.",
    estimatedPriceMinMxn: 1900,
    estimatedPriceMaxMxn: 3200,
    priceNotes: "Varía entre calidad Soft OLED y Original Pull.",
    searchKeywords: ["pantalla", "iPhone 15", "OLED"],
    confidence: "high",
    webSources: [
      { title: "Refacciones MX", url: "https://refacciones.example.com/iphone-15-oled" },
    ],
    usedWebSearch: true,
  };

  const reply = buildImageAnalysisReply({
    business: { name: "TechFix Centro", warrantyDays: 30 },
    customerName: "Carlos López",
    analysis,
    products: [
      { id: "p1", name: "Pantalla iPhone 15 OLED Original", price: 2950, stock: 4, isActive: true },
    ],
    services: [
      { id: "s1", name: "Instalación de Pantalla iPhone 15", price: 450, isActive: true, isPublic: true },
    ],
  });

  assert.equal(reply.assistantName, "Asistente TechFix Centro");
  assert.match(reply.replyText, /Hola Carlos/);
  assert.match(reply.replyText, /Pieza identificada: Pantalla OLED iPhone 15/);
  assert.match(reply.replyText, /Opciones disponibles en TechFix Centro/);
  assert.match(reply.replyText, /\$2,950 MXN/);
  assert.match(reply.replyText, /Cotización estimada de referencia en mercado externo/);
  assert.equal(reply.metadata?.webSources?.length, 1);
  assert.ok(reply.metadata?.actions?.some((a) => a.type === "warranty_policies"));
  assert.ok(reply.metadata?.actions?.some((a) => a.type === "request_human"));
});
