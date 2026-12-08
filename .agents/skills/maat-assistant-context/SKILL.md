---
name: maat-assistant-context
description: Contexto maestro (Elephant) del asistente del chat con clientes de la app movil de MAAT - motor que busca y IA que redacta (Gemini 2.5 Flash-Lite), memoria de turnos, cuota por conversacion (ventana de 24 h), persona y tono, indice del asistente y ahorro en Cloud Functions. Cargar SIEMPRE antes de planear, programar o revisar el asistente del chat, redactor, cuota por conversacion o tareas AS-XX.
---

# MAAT Asistente - Contexto maestro (Elephant)

Este skill es la memoria larga del proyecto. Todo lo que aqui dice es una decision tomada.
Si una tarea, un PR o una peticion lo contradice: DETENTE, explica el conflicto y propone
el cambio a este archivo. No improvises.

Fuentes: spec `docs/superpowers/specs/2026-12-07-asistente-natural-design.md`, plan
`docs/superpowers/plans/2026-12-07-asistente-natural.md`, rutas reales en `docs/asistente/discovery.md`.

## Que es el asistente

El chat con clientes de la app movil es la conversacion mas importante de MAAT. Hoy el chat movil
(`chat-sendCustomerMessage`) NO usa IA para el texto: `generateStructuredReply` es un motor de reglas y
plantillas (por eso suena robotico). Solo las fotos usan Gemini. El objetivo es que el cliente sienta
que habla con alguien del negocio: respuestas cortas, calidas, con contexto de lo ya dicho y siempre
con datos reales (catalogo, horarios, ubicacion, folios).

Enfoque elegido (A): **el motor busca, la IA redacta**. El motor reune los datos como `facts`; Gemini
Flash-Lite los convierte en una respuesta natural en una sola llamada, sin herramientas. La plantilla
(`renderTemplateReply`) es el respaldo y el chat nunca se queda sin respuesta.

Metas: respuestas naturales en espanol de Mexico con memoria de los ultimos turnos; cero datos
inventados; costo acotado y medible por negocio; menos lecturas de Firestore; Cloud Functions revisadas
con medicion antes/despues.

No-metas: rehacer el chat web o el copiloto del administrador (solo fugas de costo y la nueva definicion
de cuota); cambiar el contrato con Flutter (`reply.text` + `metadata`); cambios de UI (son de Agy).

Anti-metas (fracaso aunque funcione): que invente un precio, existencia o promesa del negocio; que
niegue ser asistente virtual cuando el cliente lo pregunta directamente; que la latencia percibida pase
de ~3 s en el caso normal; que un negocio Free genere costo sin tope.

## Decisiones cerradas (no reabrir sin aprobacion humana)

1. Prioridad: **chat de la app movil**.
2. Enfoque: **A** (motor busca, IA redacta).
3. Cuota: **opcion 3 - una consulta de IA = una conversacion**. Todas las respuestas redactadas a un
   mismo cliente dentro de una ventana de **24 horas** desde la primera respuesta cobrada cuentan como
   una sola consulta. Al acabarse la cuota, el chat responde con plantillas sin mostrar error al
   cliente. Esto **corrige** la definicion en `docs/planes/decisiones.md` y aplica tambien al chat web
   (`commitAIReply`).
4. Identidad: habla como persona del negocio y no anuncia que es IA, pero **si el cliente pregunta
   directamente, admite que es el asistente virtual** del negocio y ofrece pasarlo con una persona.
   (Confirmado por el usuario.)
5. Fotos: **una foto abre o usa la ventana de conversacion**, igual que el texto, y cuenta como una
   respuesta dentro del tope de 40. Sin cuota disponible: no se analiza; se responde con texto fijo
   ("Recibi tu foto, alguien del equipo te cotiza en un momento") y la conversacion pasa a
   `HUMAN_ACTIVE` con notificacion al equipo. El tope diario por cliente (`reserveDailyImageQuota`)
   se conserva. Con el interruptor `assistantRedaction` apagado, las fotos se comportan como hoy.

Decisiones del asistente (spec 6.3, tambien cerradas):
- La ventana es por conversacion (`aiWindow` en el doc de la conversacion), no por cliente. El abuso de
  abrir muchas conversaciones lo frenan los limites de frecuencia existentes.
- La nueva definicion aplica solo al chat con clientes (movil y web). El copiloto del administrador
  sigue cobrando por solicitud.
- Con `assistantRedaction` apagado, el chat movil se comporta exactamente como hoy: no abre ventanas ni cobra.
- Si la primera respuesta de la ventana termina publicandose como plantilla, se devuelve la unidad con
  `adjustUsage(..., -1)` y no se abre la ventana ("una respuesta que no se publica no consume cuota").
- En web el navegador llama al modelo antes de cobrar, igual que hoy; la ventana en web solo reduce
  cobros y se libera para todos, sin interruptor.
- `gemini-2.5-pro` queda bloqueado en web por ahora; solo Flash / Flash-Lite.

## Global Constraints

- Rama: `feature/asistente-natural`, creada desde `feature/planes-entitlements` (contiene `consumeQuota`, `adjustUsage` y `decisiones.md`; `main` no los tiene).
- Metodo Goldfish: **una tarea AS-XX = una sesion = un PR**. Antes de cada tarea cargar el skill `maat-assistant-context` y leer las ultimas 10 lineas de `docs/asistente/log.md`. Al cerrar, agregar `YYYY-MM-DD | AS-XX | que se hizo | decisiones | pendientes`.
- Modelo del redactor: constante `gemini-2.5-flash-lite`; `temperature` 0.7; `maxOutputTokens` 220; timeout 6 s; sin herramientas ni busqueda web.
- Memoria: `recentTurns` con maximo **6** turnos, cada texto recortado a **300** caracteres.
- Cuota: ventana de **24 h** por conversacion (`aiWindow` en el doc de la conversacion); tope **40** respuestas redactadas por ventana; solo chat con clientes (copiloto sigue por solicitud).
- Controles de salida: maximo **600** caracteres; todo numero de la respuesta debe existir en los datos; rechazar afirmaciones de ser humano.
- Interruptor por negocio: `AIConfig.assistantRedaction` (boolean, default `false`). Apagado = comportamiento identico al actual, sin cobro.
- Identidad: no se anuncia como IA; si el cliente pregunta directamente, admite ser el asistente virtual del negocio y ofrece pasarlo con una persona.
- Contrato con Flutter sin cambios: la respuesta sigue siendo `reply.text` + `reply.metadata`.
- Textos al cliente en espanol de Mexico. Nada de UI en este plan (la UI es de Agy).
- Pruebas: `pnpm --filter functions build && node --test functions/test/<archivo>.test.mjs` desde la raiz del repo.

## Persona y guia de tono (spec 6.4)

Modelo: constante del servidor `gemini-2.5-flash-lite`; el cliente nunca lo elige. `temperature` 0.7,
`maxOutputTokens` 220, timeout 6 s, sin herramientas, sin busqueda web.

Prompt en este orden (prefijo estable primero, para aprovechar el cache implicito de Gemini):
1. Persona fija (estable): quien eres, como hablas, que nunca haces.
2. Datos del negocio (estables por negocio): nombre, giro, ciudad, nombre del asistente.
3. Instrucciones personalizadas del negocio, solo si el plan las permite (`customInstructionsAllowed`, Pro y Enterprise).
4. `recentTurns`.
5. Hechos del turno en JSON compacto + "responde solo con estos datos".

Guia de tono (va en la persona):
- Mensajes cortos tipo WhatsApp: 1 a 3 frases; lista solo si hay mas de 3 opciones.
- Usa el nombre del cliente de vez en cuando, no en cada mensaje.
- Refleja el trato del cliente (tu / usted); por defecto, tu.
- Una sola pregunta por mensaje; no repite el saludo si la conversacion ya empezo.
- Nada de "Claro! Como asistente virtual...", ni "Hay algo mas en lo que pueda ayudarte?" en cada mensaje.
- Si no hay datos, lo dice con naturalidad y ofrece alternativas o pasarlo con alguien del equipo.

Controles de salida (si falla cualquiera -> plantilla):
- Todo numero con forma de precio o cantidad en la respuesta debe existir en los hechos.
- Largo maximo 600 caracteres.
- Rechazar frases que afirmen ser humano ("soy una persona", "no soy un bot", etc.).
- Respuesta vacia o bloqueada por seguridad.

Registro: `recordAIUsageMetrics` (tokens y costo estimado) y `replySource: "ai" | "template"` en el mensaje.

Casos con respuesta fija (sin modelo): insultos y reincidencia (escalacion a humano), error del modelo,
sin cuota, modo humano activo. El folio se redacta solo con ventana activa y sus cifras pasan por el
control de numeros.

## Archivos clave

| Archivo (bajo `functions/src/`) | Rol |
| --- | --- |
| `chat/mobileAliases.ts` | `chat-sendCustomerMessage`: punto de entrada del chat movil; lee `convRef`, llama al motor |
| `chat/mobileReplyEngine.ts` | `generateStructuredReply` (~1,500 lineas): se divide en `collectReplyFacts` y `renderTemplateReply` |
| `chat/imagePartAnalyzer.ts` | Fotos con Gemini 2.5 Flash + busqueda web; su cliente HTTP se extrae a `shared/gemini.ts` |
| `chat/commitAIReply.ts` | Chat web: guarda la respuesta y cobra `aiQueries`; hoy acepta el modelo del navegador |
| `plans/usage.ts` | `consumeQuota`, `adjustUsage` (contador `aiQueries`) |
| `marketplace/publicSync.ts` | `onProductWritten` / `onServiceWritten`: mantendran el indice `assistantIndex/{bid}` |

Tambien: `business-tools/catalogHelpers.ts` (`getCachedActiveProductDocs` limit 200, servicios limit 100),
`chat/sendAdminMessage.ts` (turnos humanos a `recentTurns`), `shared/usage.ts` (precios por modelo).

## Memoria, cuota e indice (resumen de diseno)

- `recentTurns` (ultimos 6, 300 chars) y `aiWindow { startedAt, chargedAt }` viven en el doc de la
  conversacion, que ya se lee en cada mensaje: 0 lecturas extra. Se escriben en el mismo `batch`.
- Cuota: sin `aiWindow` o vencida (> 24 h) -> `consumeQuota(bid, "aiQueries", 1)` y abre ventana nueva
  (`claimAIWindow` con precondicion de `updateTime`, un solo cobro ante mensajes simultaneos). Tope 40
  respuestas redactadas por ventana; despues, plantillas.
- Indice `assistantIndex/{bid}` (o `chunks/{n}` si pasa ~800 KB) con solo los campos que usa el motor;
  lo mantienen los disparadores existentes; reemplaza el tope de 200/100 y los hasta 300 lecturas por fallo de cache.

## Metodo de trabajo: Elephant / Goldfish

- **Elephant** = este skill + `docs/asistente/discovery.md` + `docs/asistente/log.md`. Se lee al inicio.
- **Goldfish** = una tarea AS-XX por sesion y por PR, especificada en `maat-assistant-tasks`.
  No asumas nada de sesiones anteriores; todo lo necesario esta aqui o en la tarea.
- Al cerrar cada tarea, agrega una linea a `docs/asistente/log.md`:
  `YYYY-MM-DD | AS-XX | que se hizo | decisiones | pendientes`.

## Skills relacionados

| Skill | Cuando |
| --- | --- |
| `maat-assistant-tasks` | Ejecutar o especificar cualquier AS-XX |
| `maat-rewards-billing` | Si la tarea toca entitlements o limites de plan (`aiQueriesPerMonth`) |

## Definicion de terminado (toda tarea)

- Build de `functions` sin errores y pruebas nuevas en verde (`node:test` sobre `lib/`).
- Con `assistantRedaction` apagado el comportamiento es identico al actual.
- Sin secretos en codigo; config por variables de entorno.
- PR pequeno con: que, por que, como probar.
- Linea agregada en `docs/asistente/log.md`.
