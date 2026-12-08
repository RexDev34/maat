# Asistente natural del chat de la app — Diseño

Fecha: 2026-12-07 · Rama base sugerida: `feature/asistente-natural` (desde `main`)

## 1. Intención

El chat con clientes de la app móvil es la conversación más importante de MAAT y hoy es la que menos
natural suena. El objetivo es que el cliente sienta que habla con alguien del negocio: respuestas
cortas, cálidas, con contexto de lo que ya se dijo, y siempre con datos reales (catálogo, horarios,
ubicación, folios). Al mismo tiempo, el costo debe bajar o quedar acotado, y las Cloud Functions deben
quedar más eficientes y robustas.

La implementación sigue el método **Elephant / Goldfish** que ya usa Recompensas: un contexto maestro
que se lee al inicio de cada sesión y tareas pequeñas, una por sesión y por PR.

## 2. Situación actual (lo que se encontró)

- **Dos asistentes distintos.**
  - Web (`apps/web/src/lib/ai-logic.ts`): Gemini se llama desde el navegador con Firebase AI Logic y
    herramientas; `commitAIReply` guarda la respuesta.
  - App móvil (`chat-sendCustomerMessage` en `functions/src/chat/mobileAliases.ts`): **no usa IA para
    texto**. `generateStructuredReply` (`functions/src/chat/mobileReplyEngine.ts`, ~1,500 líneas) es un
    motor de reglas y plantillas. Solo las fotos usan Gemini 2.5 Flash con búsqueda web
    (`imagePartAnalyzer.ts`). Por eso suena robótico, pero cuesta casi $0 de modelo.
- **Sin memoria de la conversación** en móvil: solo se leen mensajes previos cuando hay insultos.
- **El asistente solo ve 200 productos y 100 servicios** (`getCachedActiveProductDocs` usa
  `.limit(200)`, servicios `.limit(100)`). Un negocio Starter (hasta 1,000) o Pro (hasta 10,000) tiene
  productos que el asistente "no conoce", y cada fallo de caché cuesta hasta 300 lecturas por instancia
  cada 1-2 minutos.
- **Cuota de IA**: `aiQueriesPerMonth` (Free 10, Starter 100, Pro 500, Enterprise 2,000).
  `docs/planes/decisiones.md` define "consulta de IA = cada respuesta del modelo en el chat con
  clientes". El chat móvil hoy no consume cuota.
- **Fuga de costo en web**: `commitAIReply` acepta el modelo que manda el navegador, incluido
  `gemini-2.5-pro` (~16x el costo de salida de Flash).
- **Script `deploy:ai` desactualizado**: lista funciones que ya se consolidaron en
  `executeBusinessTool` y `adminCopilotAction`.
- **Disparadores dobles por escritura**: un producto escrito dispara `onProductWritten`
  (marketplace) y `plansOnProductCreated/Deleted` (contadores); igual con servicios.

## 3. Metas, no-metas y anti-metas

**Metas**
1. Respuestas del chat móvil naturales, en español de México, con memoria de los últimos turnos.
2. Cero datos inventados: precios, existencias, horarios y folios salen solo de Firestore.
3. Costo de modelo acotado y medible por negocio; menos lecturas de Firestore que hoy por mensaje.
4. El chat nunca se queda sin respuesta: si el modelo falla o no hay cuota, responde la plantilla.
5. Revisión de Cloud Functions con cambios medidos (antes/después).

**No-metas**
- Rehacer el chat web o el copiloto del administrador (solo se tocan las fugas de costo y la nueva
  definición de cuota).
- Cambiar el contrato con la app Flutter: la respuesta sigue siendo `reply.text` + `metadata`.
- Cambios de UI (eso es de Agy, si llegara a hacer falta).

**Anti-metas (sería un fracaso aunque funcione)**
- Que el asistente invente un precio, una existencia o una promesa del negocio.
- Que niegue ser un asistente virtual cuando el cliente lo pregunta directamente.
- Que la latencia percibida pase de ~3 s en el caso normal.
- Que un negocio Free genere costo sin tope.

## 4. Enfoques considerados

| Enfoque | Qué es | Costo aprox. por mensaje | Veredicto |
|---|---|---|---|
| **A. El motor busca, la IA redacta** | El motor actual reúne los datos; Gemini Flash-Lite los convierte en una respuesta natural en una sola llamada, sin herramientas. Plantilla como respaldo. | ~$0.0002 | **Elegido** por el usuario |
| B. La IA conduce con herramientas | Gemini Flash con function calling decide qué buscar | 5-8x A, más lento | Descartado: costo, latencia, riesgo de salirse del guion |
| C. Plantillas humanizadas | Variaciones de texto sin modelo | $0 | Descartado: sigue sonando a menú ante preguntas abiertas |

## 5. Decisiones tomadas por el usuario

1. Prioridad: **chat de la app móvil**.
2. Enfoque: **A** (motor busca, IA redacta).
3. Cuota: **opción 3 — una consulta de IA = una conversación**. Todas las respuestas redactadas a un
   mismo cliente dentro de una ventana de **24 horas** desde la primera respuesta cobrada cuentan como
   una sola consulta. Al acabarse la cuota, el chat responde con plantillas sin mostrar error al
   cliente. Esto **corrige** la definición en `docs/planes/decisiones.md` y aplica también al chat web
   (`commitAIReply`).
4. Identidad: habla como persona del negocio y no anuncia que es IA, pero **si el cliente pregunta
   directamente, admite que es el asistente virtual** del negocio y ofrece pasarlo con una persona.
   (Confirmado por el usuario.)
5. Fotos: **una foto abre o usa la ventana de conversación**, igual que el texto, y cuenta como una
   respuesta dentro del tope de 40. Sin cuota disponible: no se analiza; se responde con texto fijo
   ("Recibí tu foto, alguien del equipo te cotiza en un momento") y la conversación pasa a
   `HUMAN_ACTIVE` con notificación al equipo. El tope diario por cliente (`reserveDailyImageQuota`)
   se conserva. Con el interruptor `assistantRedaction` apagado, las fotos se comportan como hoy.

## 6. Diseño

### 6.1 Flujo por mensaje (modo `AI_ACTIVE`, sin imágenes)

```
mensaje del cliente
  └─ collectReplyFacts()          ← motor actual, separado en "hechos"
        intención, productos/servicios encontrados, horario, ubicación, folio,
        acciones (garantía, pedir humano), escalar sí/no, metadata
  ├─ ¿insulto / folio / escalación?  → plantilla fija (no gasta modelo)        [ver 6.6]
  ├─ ¿hay ventana de conversación o cuota para abrir una?  no → plantilla
  └─ redactReply(hechos, últimos turnos, persona)  → Gemini 2.5 Flash-Lite
        ├─ pasa los controles (6.4) → se publica
        └─ falla / timeout 6 s / no pasa controles → plantilla (renderTemplateReply)
```

- `generateStructuredReply` se divide en dos capas puras y probadas:
  `collectReplyFacts(params) → ReplyFacts` y `renderTemplateReply(facts) → string` (el texto actual,
  sin cambios de comportamiento). Las pruebas existentes deben seguir pasando contra la composición.
- La `metadata` (ubicación, acciones, fuentes) sale siempre de los hechos, nunca del modelo.
- Las fotos siguen por `analyzePartImagesAndQuote`; se ajusta para que consuma cuota con la misma
  ventana de conversación (6.3) y, sin cuota, pase a una persona (decisión 5).

### 6.2 Memoria sin lecturas extra

El documento de la conversación ya se lee en cada mensaje (`convRef.get()`). Se le agrega:

- `recentTurns`: arreglo de los últimos **6** turnos `{ role: "customer" | "assistant", text, at }`,
  cada texto recortado a 300 caracteres. Se actualiza en el mismo `batch` que ya escribe el mensaje.
- `aiWindow`: `{ startedAt, chargedAt }` para la cuota por conversación.

Resultado: memoria de contexto con **0 lecturas adicionales** (hoy se hacen hasta 12 cuando hay
insultos; también se elimina esa consulta). Los turnos escritos por un humano del negocio
(`sendAdminMessage`) también se agregan a `recentTurns` para que la IA retome bien después.

### 6.3 Cuota por conversación (opción 3)

- Si `aiWindow` no existe o `now - aiWindow.startedAt > 24 h` → `consumeQuota(bid, "aiQueries", 1)`
  (función existente) y se abre una ventana nueva. Si no hay cuota → plantillas para esa conversación
  hasta que pueda abrirse otra ventana.
- Dentro de la ventana, cada respuesta redactada no consume más.
- Si la primera respuesta de la ventana termina publicándose como plantilla (falló el modelo), se
  devuelve la unidad con `adjustUsage(..., -1)` y no se abre la ventana (regla existente: "una
  respuesta que no se publica no consume cuota").
- Tope técnico interno por conversación: **40 respuestas redactadas por ventana**; después, plantillas.
  Evita que una sola conversación abusiva genere costo.
- `commitAIReply` (web) adopta la misma ventana: comparte el helper. *(Decisión del asistente:* en web
  el navegador llama al modelo antes de cobrar, igual que hoy; mover esa llamada al servidor o agregar
  una verificación previa queda como tarea aparte, fuera de este alcance. La ventana en web solo
  reduce cobros respecto a hoy, así que se libera para todos, sin interruptor.)
- **La ventana es por conversación** (`aiWindow` en el documento de la conversación), no por cliente:
  no requiere lecturas extra. El abuso de abrir muchas conversaciones lo frenan los límites de
  frecuencia existentes. *(Decisión del asistente.)*
- **La nueva definición aplica solo al chat con clientes** (móvil y web). El copiloto del
  administrador sigue cobrando por solicitud. *(Decisión del asistente.)*
- Con el interruptor `assistantRedaction` apagado, el chat móvil se comporta exactamente como hoy: no
  abre ventanas ni cobra. *(Decisión del asistente.)*
- `docs/planes/decisiones.md` se actualiza con la nueva definición y la fecha.

### 6.4 Redacción y controles

- **Modelo**: constante del servidor `gemini-2.5-flash-lite`; el cliente nunca lo elige.
  `temperature` 0.7, `maxOutputTokens` 220, timeout 6 s, sin herramientas, sin búsqueda web.
- **Cliente HTTP**: se extrae el código de `imagePartAnalyzer.ts` (API key de Gemini con respaldo a
  Vertex por ADC) a `functions/src/shared/gemini.ts` y lo usan ambos.
- **Prompt** en este orden (el prefijo estable primero, para aprovechar el caché implícito de Gemini
  cuando aplique):
  1. Persona fija (estable): quién eres, cómo hablas, qué nunca haces.
  2. Datos del negocio (estables por negocio): nombre, giro, ciudad, nombre del asistente.
  3. Instrucciones personalizadas del negocio, solo si el plan las permite
     (`customInstructionsAllowed`, Pro y Enterprise).
  4. `recentTurns`.
  5. Hechos del turno en JSON compacto + "responde solo con estos datos".
- **Guía de tono** (va en la persona):
  - Mensajes cortos tipo WhatsApp: 1 a 3 frases; lista solo si hay más de 3 opciones.
  - Usa el nombre del cliente de vez en cuando, no en cada mensaje.
  - Refleja el trato del cliente (tú / usted); por defecto, tú.
  - Una sola pregunta por mensaje; no repite el saludo si la conversación ya empezó.
  - Nada de "¡Claro! Como asistente virtual...", ni "¿Hay algo más en lo que pueda ayudarte?" en cada
    mensaje.
  - Si no hay datos, lo dice con naturalidad y ofrece alternativas o pasarlo con alguien del equipo.
- **Controles de salida** (si falla cualquiera → plantilla):
  - Todo número con forma de precio o cantidad en la respuesta debe existir en los hechos.
  - Largo máximo 600 caracteres.
  - Rechazar frases que afirmen ser humano ("soy una persona", "no soy un bot", etc.).
  - Respuesta vacía o bloqueada por seguridad.
- Registro con `recordAIUsageMetrics` (tokens y costo estimado) y un campo `replySource:
  "ai" | "template"` en el mensaje para medir.

### 6.5 Catálogo para el asistente (menos lecturas, sin tope de 200)

- Índice compacto por negocio `assistantIndex/{bid}` (o en partes `assistantIndex/{bid}/chunks/{n}` si
  pasa de ~800 KB): solo los campos que usa el motor (id, nombre, sku, categoría, precio, existencia,
  activo, garantía, atributos visibles).
- Lo mantienen los disparadores que **ya existen** `onProductWritten` y `onServiceWritten`
  (`marketplace/publicSync.ts`), sin crear funciones nuevas.
- `getCachedActiveProductDocs` / `getCachedPublicServiceDocs` leen el índice (1 a N lecturas en lugar
  de hasta 300). Se conserva el caché en memoria de la instancia.
- Script de relleno inicial para negocios existentes.

### 6.6 Casos que siguen con respuesta fija

- Insultos y reincidencia (escalación a humano): texto fijo, por seguridad y consistencia.
- Consulta de folio: la plantilla actual ya es precisa; **se redacta** solo si hay ventana activa,
  pero los datos del folio (estado, fechas, montos) siguen pasando por el control de números.
- Error del modelo, sin cuota, o modo humano activo.

### 6.7 Cloud Functions: revisión y ahorro

Cada punto es una tarea Goldfish con medición antes y después (invocaciones, lecturas y latencia en
Cloud Monitoring / consola de Firebase):

1. **Índice del asistente** (6.5): de hasta 300 lecturas por fallo de caché a 1-N, y se arregla el
   tope de 200 productos.
2. **Modelo fijo en web**: `commitAIReply` y `ai-logic.ts` usan el modelo de `AIConfig` del negocio,
   restringido a Flash / Flash-Lite. `gemini-2.5-pro` queda bloqueado por ahora; no se agrega campo de
   plan. *(Decisión del asistente.)*
3. **Script `deploy:ai`**: se actualiza con los nombres reales de las funciones exportadas.
4. **Disparadores dobles** (producto y servicio): medir invocaciones; si el volumen lo justifica,
   unir contadores de planes + sincronización del marketplace en un solo disparador por colección.
   Si no lo justifica, se documenta y no se toca.
5. **Opciones por función del chat**: `timeoutSeconds` ajustado (p. ej. 20 s) para que un cuelgue del
   modelo no cobre 60 s; el constructor revisa en la documentación vigente de Firebase si conviene
   otro ajuste de CPU/memoria para callables ligeros.

## 7. Estructura Elephant / Goldfish

- **Elephant** (contexto maestro, se lee siempre al inicio):
  - Skill `maat-assistant-context` en `.claude/skills/` y copia en `.agents/skills/` (igual que
    Recompensas): qué es el asistente, decisiones de este documento, persona y tono, reglas de datos,
    reglas de cuota, archivos clave.
  - `docs/asistente/discovery.md`: lo encontrado en la sección 2, con rutas.
  - `docs/asistente/log.md`: una línea por tarea cerrada
    `YYYY-MM-DD | AS-XX | qué se hizo | decisiones | pendientes`.
- **Goldfish**: skill `maat-assistant-tasks` con las tareas `AS-XX`, una por sesión y por PR, cada una
  con archivos permitidos, dependencias, pruebas y criterio de terminado. El orden lo define el plan.

## 8. Pruebas y verificación

- Pruebas unitarias de `collectReplyFacts`, `renderTemplateReply` (paridad con el comportamiento
  actual), controles de salida, ventana de cuota y armado del prompt.
- **Conjunto dorado**: ~30 conversaciones de ejemplo (horario, ubicación, producto existente,
  producto inexistente, comparación de precios, folio, insulto, "¿eres un bot?", cambio de tema,
  seguimiento "¿y en azul?"). Se revisan a mano las salidas del modelo antes de publicar y se guardan
  como referencia.
- Emuladores para el flujo completo; despliegue gradual con un interruptor `assistantRedaction` en
  `AIConfig` (por negocio) para encender primero en negocios de prueba.

## 9. Lo que queda al constructor

- Nombres exactos de tipos y archivos nuevos, siempre que respeten la estructura de arriba.
- Redacción final de la persona dentro de la guía de tono (se revisa con el conjunto dorado).
- Formato exacto del índice del asistente y el umbral para partirlo en chunks.
- Expresión exacta del control de números (normalización de "$1,250", "1250 pesos", etc.).
- Si la tarea 6.7-4 se hace o se documenta como "no vale la pena", según la medición.
- El chat móvil hoy no lee `aiConfig`; conectar el interruptor y las instrucciones personalizadas es
  cableado nuevo (leer `getCachedAIConfig`, ya en caché).
