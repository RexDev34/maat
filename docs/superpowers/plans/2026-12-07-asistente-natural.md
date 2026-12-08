# Asistente natural del chat de la app — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que el chat con clientes de la app móvil responda de forma natural con datos reales, con costo acotado por conversación y Cloud Functions más eficientes.

**Architecture:** El motor de reglas actual (`mobileReplyEngine.ts`) sigue decidiendo la intención y reuniendo los datos; ahora además devuelve esos datos como `facts`. Un redactor en el servidor (Gemini 2.5 Flash-Lite, una llamada, sin herramientas) convierte `facts` + últimos turnos en una respuesta natural; si falla un control o no hay cuota, se publica el texto de plantilla de siempre. La cuota cuenta una consulta por ventana de 24 h por conversación.

**Tech Stack:** Firebase Cloud Functions v2 (Node 22, TypeScript, commonjs), Firestore, Gemini API por `fetch` (API key con respaldo a Vertex por ADC), pruebas con `node:test` sobre `lib/` compilado.

**Spec:** `docs/superpowers/specs/2026-12-07-asistente-natural-design.md`

## Global Constraints

- Rama: `feature/asistente-natural`, creada desde `feature/planes-entitlements` (contiene `consumeQuota`, `adjustUsage` y `decisiones.md`; `main` no los tiene).
- Método Goldfish: **una tarea AS-XX = una sesión = un PR**. Antes de cada tarea cargar el skill `maat-assistant-context` y leer las últimas 10 líneas de `docs/asistente/log.md`. Al cerrar, agregar `YYYY-MM-DD | AS-XX | qué se hizo | decisiones | pendientes`.
- Modelo del redactor: constante `gemini-2.5-flash-lite`; `temperature` 0.7; `maxOutputTokens` 220; timeout 6 s; sin herramientas ni búsqueda web.
- Memoria: `recentTurns` con máximo **6** turnos, cada texto recortado a **300** caracteres.
- Cuota: ventana de **24 h** por conversación (`aiWindow` en el doc de la conversación); tope **40** respuestas redactadas por ventana; solo chat con clientes (copiloto sigue por solicitud).
- Controles de salida: máximo **600** caracteres; todo número de la respuesta debe existir en los datos; rechazar afirmaciones de ser humano.
- Interruptor por negocio: `AIConfig.assistantRedaction` (boolean, default `false`). Apagado = comportamiento idéntico al actual, sin cobro.
- Identidad: no se anuncia como IA; si el cliente pregunta directamente, admite ser el asistente virtual del negocio y ofrece pasarlo con una persona.
- Contrato con Flutter sin cambios: la respuesta sigue siendo `reply.text` + `reply.metadata`.
- Textos al cliente en español de México. Nada de UI en este plan (la UI es de Agy).
- Pruebas: `pnpm --filter functions build && node --test functions/test/<archivo>.test.mjs` desde la raíz del repo.

## Review Focus

1. **Dos mensajes casi simultáneos en una conversación sin ventana** → se espera un solo cobro. Prueba en Task 5 (`claimAIWindow` con precondición de `updateTime`).
2. **El modelo escribe precios con otro formato** ("$1,250.00", "1250 pesos", "mil doscientos cincuenta") → números válidos pasan, números inventados no; texto con cifras en letra se rechaza si no está en los datos. Prueba en Task 4.
3. **Gemini no contesta** (cuelgue, 429, 500, respuesta bloqueada) → plantilla publicada en ≤ 6 s y sin cobro de ventana nueva. Prueba en Task 3 y Task 6.
4. **Un humano del negocio toma la conversación y luego la regresa a la IA** → la IA ve lo que dijo el humano en `recentTurns`. Prueba en Task 2.
5. **Cliente pregunta "¿eres un bot?" o escribe en inglés/usted** → admite ser asistente virtual; responde en el idioma de `AIConfig.language` y respeta el trato. Prueba en Task 4 (prompt) y conjunto dorado.

---

### Task 0 (AS-00): Elephant del asistente y nueva definición de cuota

**Files:**
- Create: `.claude/skills/maat-assistant-context/SKILL.md` y copia idéntica en `.agents/skills/maat-assistant-context/SKILL.md`
- Create: `.claude/skills/maat-assistant-tasks/SKILL.md` y copia en `.agents/skills/maat-assistant-tasks/SKILL.md`
- Create: `docs/asistente/discovery.md`, `docs/asistente/log.md`
- Modify: `docs/planes/decisiones.md` (definición de "consulta de IA", líneas ~41-42 y ~61)

- [ ] **Step 1:** Escribir `maat-assistant-context` con el mismo formato de `.claude/skills/maat-rewards-context/SKILL.md`: frontmatter (`name`, `description` que diga "cargar SIEMPRE antes de planear, programar o revisar el asistente del chat, redactor, cuota por conversación o tareas AS-XX"), y secciones: qué es el asistente; decisiones 1-5 del spec copiadas literalmente; Global Constraints de este plan; persona y guía de tono (spec 6.4); archivos clave (`mobileAliases.ts`, `mobileReplyEngine.ts`, `imagePartAnalyzer.ts`, `commitAIReply.ts`, `plans/usage.ts`, `marketplace/publicSync.ts`); método Elephant/Goldfish y formato del log.
- [ ] **Step 2:** Escribir `maat-assistant-tasks`: flujo igual a `maat-rewards-tasks` (cargar Elephant, leer log, leer solo la tarea pedida en `docs/superpowers/plans/2026-12-07-asistente-natural.md`, verificar dependencias en el log) y la tabla de dependencias de la sección final de este plan.
- [ ] **Step 3:** `discovery.md` = sección 2 del spec con rutas y líneas. `log.md` = encabezado + primera línea de AS-00.
- [ ] **Step 4:** En `decisiones.md` reemplazar la definición: "**Consulta de IA (chat con clientes)** = una ventana de 24 h por conversación desde la primera respuesta cobrada; hasta 40 respuestas redactadas por ventana. Copiloto: una consulta por solicitud. Fecha 2026-12-07." Conservar la regla "una respuesta que no se publica no consume cuota".
- [ ] **Step 5:** Commit `docs(asistente): elephant, tareas y definicion de consulta por conversacion`.

---

### Task 1 (AS-01): El motor devuelve intención y datos (`facts`)

**Files:**
- Modify: `functions/src/chat/mobileReplyEngine.ts` (tipos ~98-111; ramas de `generateStructuredReply` 1060-1489; `formatServiceOrderReply` ~391)
- Test: `functions/test/mobileReplyEngine.test.mjs`

**Interfaces:**
- Produces:
  ```ts
  export type ReplyIntent = "abuse" | "business_info" | "folio_prompt" | "folio" | "greeting"
    | "smalltalk" | "thanks" | "goodbye" | "catalog_both" | "services" | "products" | "open";
  export interface ReplyFacts {
    intent: ReplyIntent;
    customerFirstName?: string;
    hoursLines?: string[]; address?: string; phone?: string; whatsapp?: string;
    products?: Array<{ name: string; price?: number | null; inStock?: boolean; warranty?: string | null; attributes?: string[] }>;
    services?: Array<{ name: string; price?: number | null; priceMax?: number | null; priceType?: string | null; duration?: string | null }>;
    order?: { folio: string; status: string; dates?: string[]; amounts?: number[] } | null;
    requestedSubject?: string;
    currency: string;
  }
  // ReplyEngineResult gana: intent: ReplyIntent; facts: ReplyFacts
  ```
  Decisión del plan: el texto de plantilla se queda dentro del motor (`replyText`); `facts` se agrega sin cambiar `replyText`. Esto cumple la separación "hechos / plantilla" del spec 6.1 con menos riesgo.

- [ ] **Step 1: Pruebas que fallan** (agregar al archivo de pruebas existente):
  - `facts: horario devuelve intent business_info y hoursLines` → para "a qué hora abren" con `SAMPLE_BUSINESS`, `r.intent === "business_info"` y `r.facts.hoursLines.length === 7`.
  - `facts: producto encontrado incluye nombre y precio` → para una consulta de un producto de `SAMPLE_PRODUCTS`, `r.intent === "products"` y `r.facts.products[0].price` igual al precio del fixture.
  - `facts: insulto devuelve intent abuse sin productos`.
  - `facts: folio devuelve order con folio y status` usando `formatServiceOrderReply`.
  - `paridad: replyText no cambia` → guardar antes de tocar el código los `replyText` de 6 consultas representativas en `functions/test/fixtures/reply-parity.json` y comparar.
- [ ] **Step 2:** Correr y confirmar que fallan (`r.intent` es `undefined`).
- [ ] **Step 3:** Agregar `intent` y `facts` en cada `return` de `generateStructuredReply` y de `formatServiceOrderReply`, usando los mismos datos que ya arma cada rama.
- [ ] **Step 4:** Correr pruebas: todas pasan, incluidas las 8 existentes.
- [ ] **Step 5:** Commit `feat(asistente): el motor expone intencion y datos de cada respuesta`.

---

### Task 2 (AS-02): Memoria de la conversación en `recentTurns`

**Files:**
- Create: `functions/src/chat/conversationMemory.ts`
- Modify: `functions/src/chat/mobileAliases.ts` (`chatSendCustomerMessage` ~541-816: batch y bloque de insultos ~705-716)
- Modify: `functions/src/chat/sendAdminMessage.ts` (agregar el turno del humano al mismo write)
- Test: `functions/test/conversationMemory.test.mjs`

**Interfaces:**
- Produces:
  ```ts
  export interface RecentTurn { role: "customer" | "assistant" | "staff"; text: string; at: number }
  export const MAX_RECENT_TURNS = 6;
  export const MAX_TURN_CHARS = 300;
  export function appendTurns(existing: unknown, ...turns: RecentTurn[]): RecentTurn[];
  export function readRecentTurns(convData: Record<string, unknown> | undefined): RecentTurn[];
  ```

- [ ] **Step 1: Pruebas que fallan:**
  - `appendTurns conserva solo los últimos 6` (8 turnos → length 6, el primero es el turno 3).
  - `appendTurns recorta a 300 caracteres`.
  - `readRecentTurns tolera basura` (`undefined`, `"x"`, arreglo con objetos inválidos → `[]` o solo los válidos).
  - `turno staff se conserva` → `appendTurns([], {role:"staff",...})[0].role === "staff"` (Review Focus 4).
- [ ] **Step 2:** Correr y confirmar que fallan (módulo no existe).
- [ ] **Step 3:** Implementar el módulo (funciones puras).
- [ ] **Step 4:** En `chatSendCustomerMessage`: escribir `recentTurns: appendTurns(convData.recentTurns, turnoCliente, turnoAsistente?)` dentro de `convUpdates`. Reemplazar la consulta de 12 mensajes para insultos por `readRecentTurns(convData)` mapeado a `PriorMessageLike` (`customer`→`CUSTOMER`, `assistant`→`AI`). En `sendAdminMessage`, agregar el turno `staff` en la misma escritura de la conversación.
- [ ] **Step 5:** Correr pruebas de memoria y del motor; `pnpm --filter functions build` sin errores.
- [ ] **Step 6:** Commit `feat(asistente): memoria de los ultimos turnos sin lecturas extra`.

---

### Task 3 (AS-03): Cliente de Gemini compartido

**Files:**
- Create: `functions/src/shared/gemini.ts`
- Modify: `functions/src/chat/imagePartAnalyzer.ts` (`callGeminiVisionWithWebSearch` ~350-438 y `resolveVertexAccessToken` pasan a usar el módulo)
- Test: `functions/test/gemini.test.mjs`

**Interfaces:**
- Produces:
  ```ts
  export interface GeminiRequest {
    model: string; systemText?: string;
    contents: Array<{ role: "user" | "model"; parts: Array<Record<string, unknown>> }>;
    tools?: unknown[]; temperature: number; maxOutputTokens: number; timeoutMs: number;
  }
  export interface GeminiResult { text: string; finishReason: string | null; promptTokens: number; completionTokens: number; raw: unknown }
  export async function callGemini(req: GeminiRequest, deps?: { fetchImpl?: typeof fetch; env?: NodeJS.ProcessEnv }): Promise<GeminiResult>;
  ```
  API key (`GEMINI_API_KEY` o `GOOGLE_AI_API_KEY`) primero; si no hay, Vertex por ADC. Mismos endpoints y la diferencia `google_search` / `googleSearch` que ya existen.

- [ ] **Step 1: Pruebas que fallan** (con `fetchImpl` falso):
  - `usa API key cuando existe` → la URL contiene `generativelanguage.googleapis.com` y `key=`.
  - `extrae texto y tokens` → de un JSON con `candidates[0].content.parts[0].text` y `usageMetadata`.
  - `timeout lanza error` → `fetchImpl` que nunca resuelve y `timeoutMs: 50` rechaza en < 500 ms (Review Focus 3).
  - `HTTP 429 lanza error con el código`.
  - `respuesta bloqueada (sin candidates) devuelve text ""`.
- [ ] **Step 2:** Correr y confirmar que fallan.
- [ ] **Step 3:** Implementar `callGemini`; mover el código de `imagePartAnalyzer.ts` sin cambiar su comportamiento.
- [ ] **Step 4:** Correr `gemini.test.mjs` e `imagePartAnalyzer.test.mjs`: pasan.
- [ ] **Step 5:** Commit `refactor(asistente): cliente de Gemini compartido`.

---

### Task 4 (AS-04): Redactor y controles de salida

**Files:**
- Create: `functions/src/chat/assistantPersona.ts` (texto de la persona y guía de tono)
- Create: `functions/src/chat/replyRedactor.ts`
- Create: `functions/test/fixtures/golden-conversations.json` (~30 casos del spec sección 8)
- Test: `functions/test/replyRedactor.test.mjs`

**Interfaces:**
- Consumes: `ReplyFacts`, `ReplyIntent` (Task 1); `RecentTurn` (Task 2); `callGemini` (Task 3).
- Produces:
  ```ts
  export const REDACTION_MODEL = "gemini-2.5-flash-lite";
  export interface RedactionInput {
    businessName: string; assistantName: string; city?: string | null; language: "es" | "en";
    customInstructions?: string | null;   // solo si el plan lo permite
    recentTurns: RecentTurn[]; customerMessage: string; facts: ReplyFacts; templateText: string;
  }
  export function buildRedactionRequest(input: RedactionInput): GeminiRequest;
  export type RedactionCheck = { ok: true; text: string } | { ok: false; reason: "empty" | "too_long" | "unknown_number" | "claims_human" };
  export function validateRedaction(text: string, input: RedactionInput): RedactionCheck;
  export async function redactReply(input: RedactionInput, deps?: { call?: typeof callGemini }):
    Promise<{ text: string; source: "ai" | "template"; reason?: string; promptTokens: number; completionTokens: number }>;
  ```

- [ ] **Step 1: Pruebas que fallan:**
  - `prompt: persona va primero y hechos al final` → `systemText` empieza con la persona; el último `part` del usuario contiene el JSON de `facts`.
  - `prompt: instrucciones personalizadas solo si vienen` → con `customInstructions: null` no aparecen.
  - `prompt: incluye la regla de identidad` → el `systemText` contiene "asistente virtual" y "persona del equipo" (Review Focus 5).
  - `prompt: idioma` → con `language: "en"` la instrucción de idioma dice inglés.
  - `validar: precio con formato distinto pasa` → facts con `price: 1250`; textos "$1,250", "$1,250.00", "1250 pesos" → `ok: true` (Review Focus 2).
  - `validar: número inventado falla` → "$1,300" → `unknown_number`.
  - `validar: número del mensaje del cliente o de un turno previo pasa` (p. ej. el cliente dijo "modelo 2019").
  - `validar: afirma ser humano falla` → "no soy un bot" → `claims_human`.
  - `validar: más de 600 caracteres falla`.
  - `redactReply: error del modelo regresa plantilla` → `call` que lanza → `{ source: "template", text: templateText }`.
- [ ] **Step 2:** Correr y confirmar que fallan.
- [ ] **Step 3:** Implementar. Números: extraer con `/\d[\d.,]*/g`, normalizar quitando separadores de miles y `.00`; el conjunto permitido son los números de `JSON.stringify(facts)`, `templateText`, `customerMessage` y `recentTurns`. Frases de humano: lista en minúsculas sin acentos ("soy una persona", "soy humano", "no soy un bot", "no soy una ia", "i am human", "i'm not a bot").
- [ ] **Step 4:** Correr pruebas: pasan.
- [ ] **Step 5:** Script manual `functions/scripts/golden-run.mjs`: recorre `golden-conversations.json`, llama a `redactReply` real (requiere `GEMINI_API_KEY`) y escribe `functions/test/fixtures/golden-output.md` para revisión humana. Correrlo una vez y pegar 3 ejemplos en el PR.
- [ ] **Step 6:** Commit `feat(asistente): redactor con persona y controles de salida`.

---

### Task 5 (AS-05): Ventana de cuota por conversación

**Files:**
- Create: `functions/src/chat/aiWindow.ts`
- Test: `functions/test/aiWindow.test.mjs`

**Interfaces:**
- Consumes: `consumeQuota`, `adjustUsage` (`functions/src/plans/usage.ts`).
- Produces:
  ```ts
  export const AI_WINDOW_MS = 24 * 60 * 60 * 1000;
  export const AI_WINDOW_MAX_REPLIES = 40;
  export interface AIWindowState { startedAt: number; replies: number }
  export type WindowDecision = "use" | "open" | "capped";
  export function decideAIWindow(state: unknown, nowMs: number): WindowDecision;
  export async function claimAIWindow(params: {
    businessId: string; convRef: FirebaseFirestore.DocumentReference;
    convSnap: FirebaseFirestore.DocumentSnapshot; nowMs: number;
  }): Promise<{ granted: boolean; opened: boolean }>;
  export async function releaseOpenedWindow(businessId: string, convRef: FirebaseFirestore.DocumentReference): Promise<void>;
  export function bumpWindowReplies(state: unknown): AIWindowState; // para el batch
  ```
  `claimAIWindow`: si `decideAIWindow` da `"open"`, primero escribe `aiWindow` con precondición `{ lastUpdateTime: convSnap.updateTime }`; si la precondición falla, relee y vuelve a decidir (sin cobrar). Luego `consumeQuota(bid, "aiQueries", 1)`; si lanza `resource-exhausted`, borra `aiWindow` y devuelve `granted: false`. `releaseOpenedWindow` = `adjustUsage(bid, "aiQueries", -1)` + borrar `aiWindow`.

- [ ] **Step 1: Pruebas que fallan** (puras):
  - `sin estado → open`; `estado de hace 23 h → use`; `estado de hace 25 h → open`.
  - `40 respuestas dentro de la ventana → capped`; `39 → use`.
  - `bumpWindowReplies suma 1 y conserva startedAt`.
  - `estado corrupto → open`.
- [ ] **Step 2:** Correr y confirmar que fallan.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** Prueba con emulador (Review Focus 1): en `functions/test/aiWindow.emulator.test.mjs`, dos `claimAIWindow` en paralelo sobre la misma conversación sin ventana → el contador `aiQueries` sube exactamente 1. Correr con `firebase emulators:exec --only firestore --project demo-maat "node --test functions/test/aiWindow.emulator.test.mjs"`.
- [ ] **Step 5:** Commit `feat(asistente): cuota por conversacion con ventana de 24 h`.

---

### Task 6 (AS-06): Conectar el redactor al chat de la app

**Files:**
- Modify: `functions/src/chat/mobileAliases.ts` (`generateCatalogGroundedReply` ~224-295, `chatSendCustomerMessage` ~541-816, `CALLABLE_OPTIONS`)
- Modify: `functions/src/chat/imagePartAnalyzer.ts` (entrada de fotos sin cuota)
- Modify: `functions/src/shared/ai-chat-types.ts` (`AIConfig.assistantRedaction?: boolean`)
- Modify: `functions/src/chat/updateAIConfig.ts` (aceptar `assistantRedaction`)
- Test: `functions/test/mobileRedactionFlow.test.mjs`

**Interfaces:**
- Consumes: Tasks 1-5. `getCachedAIConfig(businessId)` (`business-tools/catalogHelpers.ts`), `getAIRuntimeSettings(plan).customInstructionsAllowed`, `recordAIUsageMetrics`.
- Produces: `export async function chooseReply(params: { aiConfig: AIConfig | null; engine: ReplyEngineResult; window: () => Promise<{granted: boolean; opened: boolean}>; redact: (i: RedactionInput) => ReturnType<typeof redactReply>; input: RedactionInput }): Promise<{ text: string; source: "ai" | "template"; releaseWindow: boolean }>` en `functions/src/chat/chooseReply.ts` (lógica pura e inyectable que se prueba sin Firestore).

- [ ] **Step 1: Pruebas que fallan** para `chooseReply`:
  - `interruptor apagado → plantilla y no se llama a window`.
  - `intent abuse → plantilla y no se llama a window`.
  - `engine.escalateToHuman true → plantilla y no se llama a window`.
  - `sin cuota (granted false) → plantilla`.
  - `redactor falla en ventana recién abierta → plantilla y releaseWindow true` (Review Focus 3).
  - `redactor ok → texto ai`.
- [ ] **Step 2:** Correr y confirmar que fallan.
- [ ] **Step 3:** Implementar `chooseReply`.
- [ ] **Step 4:** Conectar en `chatSendCustomerMessage`: leer `getCachedAIConfig` en paralelo con lo existente; guardar en el mensaje `replySource`; sumar `aiWindow` (`bumpWindowReplies`) y `recentTurns` en el mismo batch; si `releaseWindow`, llamar `releaseOpenedWindow` después del commit; `recordAIUsageMetrics({ businessId, model: "gemini-2.5-flash-lite", aiReplyCount: 1, promptTokens, completionTokens, latencyMs })` solo cuando `source === "ai"`. `CALLABLE_OPTIONS.timeoutSeconds = 45` (no 20 como sugería el spec: el análisis de fotos ya usa un timeout de 35 s y no debe cortarse).
- [ ] **Step 5:** Fotos (decisión 5): con interruptor encendido, `claimAIWindow` antes de `analyzePartImagesAndQuote`; si `granted` es false, responder "Recibí tu foto, alguien del equipo te cotiza en un momento.", `escalateToHuman: true`, `handoffReason: "Foto recibida sin consultas de IA disponibles."`. La foto suma 1 a `replies` de la ventana.
- [ ] **Step 6:** Prueba manual con emuladores (`pnpm --filter functions serve`): negocio de prueba con `assistantRedaction: true`; enviar 5 mensajes (horario, producto, seguimiento "¿y en otro color?", "¿eres un bot?", folio) y uno con foto; pegar respuestas en el PR. Verificar que con el interruptor apagado las respuestas son idénticas a antes.
- [ ] **Step 7:** Commit `feat(asistente): respuestas redactadas en el chat de la app con respaldo de plantilla`.

---

### Task 7 (AS-07): Web — ventana de cuota y modelo fijo

**Files:**
- Modify: `functions/src/chat/commitAIReply.ts` (~48 elección de modelo; ~55 `enforceAIEntitlementQuota`; ~358 reembolso)
- Modify: `apps/web/src/lib/ai-logic.ts` (~483-491 `getGenerativeModel`)
- Test: `functions/test/commitModel.test.mjs`

**Interfaces:**
- Consumes: `claimAIWindow`, `bumpWindowReplies`, `releaseOpenedWindow` (Task 5).
- Produces: `export function clampCustomerModel(requested: unknown): "gemini-2.5-flash" | "gemini-2.5-flash-lite"` en `functions/src/shared/constants.ts`.

- [ ] **Step 1: Pruebas que fallan:** `clampCustomerModel("gemini-2.5-pro") === "gemini-2.5-flash"`; `("gemini-2.5-flash-lite")` se respeta; `(undefined)` → `"gemini-2.5-flash"`.
- [ ] **Step 2:** Correr y confirmar que fallan.
- [ ] **Step 3:** Implementar; en `commitAIReply` reemplazar `enforceAIEntitlementQuota(businessId, "AI_REPLY")` por `claimAIWindow` (si `granted` es false, mantener el error `resource-exhausted` actual) y el reembolso de ~358 por `releaseOpenedWindow` solo si la ventana se abrió en esta llamada. En `ai-logic.ts`, usar el mismo recorte de modelo antes de `getGenerativeModel`.
- [ ] **Step 4:** Pruebas pasan; `pnpm --filter web build` y `pnpm --filter functions build` sin errores.
- [ ] **Step 5:** Commit `fix(asistente): web cobra por conversacion y no permite gemini pro`.

---

### Task 8 (AS-08): Índice del catálogo para el asistente

**Files:**
- Create: `functions/src/business-tools/assistantIndex.ts`
- Modify: `functions/src/marketplace/publicSync.ts` (`onProductWritten` ~563, `onServiceWritten` ~625)
- Modify: `functions/src/business-tools/catalogHelpers.ts` (`getCachedActiveProductDocs` ~208, `getCachedPublicServiceDocs` ~238)
- Create: `functions/scripts/backfill-assistant-index.mjs`
- Test: `functions/test/assistantIndex.test.mjs`

**Interfaces:**
- Produces:
  ```ts
  export interface IndexedProduct { id: string; name: string; sku?: string | null; category?: string | null; price?: number | null; stock?: number | null; isActive: boolean; warrantyDays?: number | null; warranty?: string | null; attributes?: Record<string, unknown> | null }
  export interface IndexedService { id: string; name: string; description?: string | null; category?: string | null; price?: number | null; priceMax?: number | null; priceType?: string | null; duration?: string | null; isPublic: boolean; isActive: boolean }
  export function toIndexedProduct(id: string, data: Record<string, unknown>): IndexedProduct | null;
  export function toIndexedService(id: string, data: Record<string, unknown>): IndexedService | null;
  export async function upsertIndexEntry(businessId: string, kind: "products" | "services", id: string, entry: IndexedProduct | IndexedService | null): Promise<void>;
  export async function readAssistantIndex(businessId: string): Promise<{ products: IndexedProduct[]; services: IndexedService[] }>;
  ```
  Almacenamiento: `assistantIndex/{bid}/chunks/{n}` con mapas `products.{id}` / `services.{id}`; chunk nuevo al pasar ~800 KB (umbral exacto a criterio). Agregar regla de Firestore de solo servidor (`allow read, write: if false`) para `assistantIndex`.

- [ ] **Step 1: Pruebas que fallan:** `toIndexedProduct` descarta campos que no están en la interfaz; regresa `null` para un doc sin nombre; `toIndexedService` conserva `priceType`.
- [ ] **Step 2:** Correr y confirmar que fallan.
- [ ] **Step 3:** Implementar; los disparadores existentes llaman `upsertIndexEntry` (borrado → `null`). Los helpers de caché leen `readAssistantIndex` y conservan el TTL en memoria; si el índice está vacío, usan la consulta actual como respaldo (para negocios aún sin relleno).
- [ ] **Step 4:** Script de relleno: recorre negocios, lee productos y servicios por páginas de 500 y escribe el índice; modo `--dry-run` que solo cuenta.
- [ ] **Step 5:** Prueba con emulador: negocio con 250 productos → el asistente encuentra el producto 240 (hoy no lo ve).
- [ ] **Step 6:** Commit `perf(asistente): indice compacto del catalogo, sin tope de 200 productos`.

---

### Task 9 (AS-09): Limpieza y medición de Cloud Functions

**Files:**
- Modify: `functions/package.json` (script `deploy:ai`)
- Modify: `docs/asistente/log.md` (resultado de la medición)

- [ ] **Step 1:** Reemplazar `deploy:ai` por los nombres exportados reales: `createConversation, sendCustomerMessage, commitAIReply, sendAdminMessage, setControlMode, assignConversation, resolveConversation, updateAIConfig, manageAIKnowledge, executeBusinessTool, adminCopilotAction, chat` (grupo) y `onProductWritten, onServiceWritten`. Verificar con `pnpm --filter functions build && node -e "console.log(Object.keys(require('./functions/lib/index.js')))"` que cada nombre existe.
- [ ] **Step 2:** Medición: en la consola de Firebase / Cloud Monitoring, invocaciones de 30 días de `onProductWritten`, `onServiceWritten`, `plansOnProductCreated/Deleted`, `plansOnServiceCreated/Deleted`. Anotar en el log. Si los disparadores de productos y servicios suman menos de 2 millones de invocaciones al mes (cuota gratuita), registrar "no vale la pena unirlos" y terminar; si no, abrir una tarea AS-10 para unirlos.
- [ ] **Step 3:** Commit `chore(asistente): script deploy:ai actualizado y medicion de disparadores`.

---

## Orden y dependencias

| Tarea | Depende de | Puede ir en paralelo con |
|---|---|---|
| AS-00 | — | — |
| AS-01 | AS-00 | AS-02, AS-03, AS-08, AS-09 |
| AS-02 | AS-00 | AS-01, AS-03 |
| AS-03 | AS-00 | AS-01, AS-02 |
| AS-04 | AS-01, AS-02, AS-03 | AS-05 |
| AS-05 | AS-00 | AS-04 |
| AS-06 | AS-04, AS-05 | AS-07 |
| AS-07 | AS-05 | AS-06 |
| AS-08 | AS-00 | casi todas (toca `catalogHelpers` y `publicSync`) |
| AS-09 | AS-06, AS-07 (para nombres finales) | — |

Despliegue: después de AS-06, desplegar con el interruptor apagado (sin cambio visible), encenderlo en un negocio de prueba, revisar 1 semana `replySource` y costo en `aiUsage`, y después ampliar.
