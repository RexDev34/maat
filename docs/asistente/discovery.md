# AS-00 - Descubrimiento del asistente del chat

Fecha: 2026-12-07. Fuente: spec `docs/superpowers/specs/2026-12-07-asistente-natural-design.md`, seccion 2.
Rutas bajo `functions/src/` salvo indicacion. Si algo aqui contradice un skill, gana este archivo.

## Dos asistentes distintos

- **Web**: `apps/web/src/lib/ai-logic.ts`. Gemini se llama desde el navegador con Firebase AI Logic y
  herramientas; `commitAIReply` (`chat/commitAIReply.ts:31`) guarda la respuesta y cobra `aiQueries`.
- **App movil**: `chat-sendCustomerMessage` en `chat/mobileAliases.ts`. **No usa IA para texto**.
  `generateStructuredReply` (`chat/mobileReplyEngine.ts:1060`, ~1,500 lineas) es un motor de reglas y
  plantillas; se invoca desde `chat/mobileAliases.ts:272` y `:287`. Solo las fotos usan Gemini 2.5 Flash
  con busqueda web (`chat/imagePartAnalyzer.ts`: modelo en `:354` y `:683`, endpoint Vertex `:405`,
  `googleSearch` `:416`, `analyzePartImagesAndQuote` `:654`). Cero costo de modelo en texto, suena robotico.

## Sin memoria de conversacion en movil

Solo se leen mensajes previos cuando hay insultos (hasta 12 lecturas; `chat/mobileAliases.ts`, rama de
reincidencia ~`:749`). El doc de la conversacion ya se lee en cada mensaje (`convRef.get()`, `:346` y `:587`).

## El asistente solo ve 200 productos y 100 servicios

`business-tools/catalogHelpers.ts`: `getCachedActiveProductDocs` (`:208`) usa `.limit(200)` (`:214`);
`getCachedPublicServiceDocs` (`:238`) usa `.limit(100)` (`:244`). Un negocio Starter (hasta 1,000) o Pro
(hasta 10,000) tiene productos que el asistente no conoce, y cada fallo de cache cuesta hasta 300 lecturas
por instancia cada 1-2 minutos. Se consumen desde `chat/mobileAliases.ts:245`, `:283`.

## Cuota de IA

`aiQueriesPerMonth` (Free 10, Starter 100, Pro 500, Enterprise 2,000; `packages/plans`). `docs/planes/decisiones.md`
definia "consulta de IA = cada respuesta del modelo en el chat con clientes". El chat movil hoy no consume
cuota. Funciones: `consumeQuota` (`plans/usage.ts:100`), `adjustUsage` (`plans/usage.ts:83`).
**Corregido en AS-00**: ahora una consulta = una ventana de 24 h por conversacion (ver `decisiones.md`).

## Fuga de costo en web

`commitAIReply` acepta el modelo que manda el navegador (`chat/commitAIReply.ts:48`, lista
`SUPPORTED_MODELS` en `shared/constants.ts:15`), incluido `gemini-2.5-pro` (`shared/usage.ts:15`,
~16x el costo de salida de Flash).

## Script `deploy:ai` desactualizado

`functions/package.json:10` lista funciones ya consolidadas en `executeBusinessTool` y `adminCopilotAction`
(`searchProducts`, `getProductDetails`, `checkStock`, `getProductPrice`, `checkCompatibility`,
`searchServices`, `checkServiceAvailability`, `getBusinessInfo`, entre otras).

## Disparadores dobles por escritura

Un producto escrito dispara `onProductWritten` (`marketplace/publicSync.ts:563`) y
`plansOnProductCreated/Deleted` (`plans/counters.ts:26`, `:29`, exportados en `index.ts:67-68`); igual con
servicios (`onServiceWritten` en `marketplace/publicSync.ts:625`).

## Otros

- Turnos escritos por un humano: `chat/sendAdminMessage.ts:23`.
- El chat movil hoy no lee `aiConfig`; conectar `assistantRedaction` e instrucciones personalizadas es
  cableado nuevo (`getCachedAIConfig`, ya en cache).
