# Bitacora del Asistente MAAT

fecha | tarea | que se hizo | decisiones | pendientes
--- | --- | --- | --- | ---
2026-12-07 | AS-00 | skills maat-assistant-context y maat-assistant-tasks (.claude y .agents), discovery.md, log.md; nueva definicion de consulta de IA en decisiones.md | consulta de IA = ventana de 24 h por conversacion, tope 40 respuestas; copiloto sigue por solicitud | implementacion en AS-01 a AS-09
2026-12-07 | AS-01 | memoria de los ultimos turnos: functions/src/chat/conversationMemory.ts, conectado en mobileAliases y sendAdminMessage | sin lecturas extra de Firestore | ninguno
2026-12-07 | AS-02 | el motor de respuestas (mobileReplyEngine, imagePartAnalyzer) expone intencion y datos de cada respuesta; fixture reply-parity | sin cambio visible en las respuestas por plantilla | ninguno
2026-12-07 | AS-03 | cliente de Gemini compartido functions/src/shared/gemini.ts (imagePartAnalyzer lo usa) | refactor sin cambio de comportamiento | ninguno
2026-12-07 | AS-04 | redactor con persona y controles de salida: replyRedactor.ts, assistantPersona.ts, golden-run.mjs y golden-conversations.json; control de numeros no acepta precios propuestos por el cliente | el redactor valida la salida antes de enviarla | golden run necesita GEMINI_API_KEY (lo corre el usuario)
2026-12-07 | AS-05 | functions/src/chat/aiWindow.ts (decideAIWindow, claimAIWindow, releaseOpenedWindow, bumpWindowReplies) + pruebas puras y de emulador | abrir ventana = update con precondicion lastUpdateTime; quien pierde relee y usa sin cobrar; doc inexistente via transaccion con set merge; sin cuota se borra aiWindow | conectar en chat (AS-06) y commit web (AS-07); el emulador necesita JDK 21+
2026-12-07 | AS-06 | chooseReply.ts (eleccion IA/plantilla inyectable) conectado en chatSendCustomerMessage tras AIConfig.assistantRedaction; fotos con ventana (sin cuota: texto fijo y pasa a persona); releaseOpenedWindow condicional (startedAt + replies 0) en transaccion; replies con increment; set de conversacion nueva con merge; updateAIConfig acepta assistantRedaction; prueba de emulador del callable completo con Gemini simulado | timeout 45 s solo en chatSendCustomerMessage (no en CALLABLE_OPTIONS compartido); folio no abre ventana nueva (spec 6.6); fallo de vision devuelve la ventana; replySource solo con interruptor encendido | prueba manual con GEMINI_API_KEY real (5 mensajes + foto) pendiente para el usuario; chatStartConversation sigue con plantillas; commit web (AS-07)
2026-12-07 | AS-07 | commitAIReply cobra por ventana de 24 h con claimAIWindow (replies con increment en el mismo update) y libera con releaseOpenedWindow solo si esta llamada abrio la ventana; clampCustomerModel (solo flash-lite se respeta, resto flash) en functions y ai-logic.ts; prueba pura + emulador | sin cuota o ventana topada = mismo resource-exhausted PLAN_LIMIT_REACHED; un convRef.get() extra antes del claim (verifyConversationAccess no expone el snapshot); sin interruptor assistantRedaction (el commit web siempre cobra por ventana) | pnpm --filter web build falla en este worktree por @maat/plans sin resolver (ajeno); mensaje de limite en tope de 40 dice limite del plan
2026-12-07 | AS-08 | assistantIndex/{bid}/chunks/{n} mantenido por onProductWritten/onServiceWritten; getCachedActiveProductDocs/PublicServiceDocs leen el indice y conservan la consulta 200/100 como respaldo; backfill-assistant-index.mjs (--dry-run, --business); regla deny-all; fieldOverrides sin indices en chunks.products/services (limite de 40,000 entradas por doc) | indice listo solo con meta.ready; fallo de escritura en trigger => ready=false (lectores caen al respaldo); el trigger nunca rellena ni lee el catalogo; chunkCount=max(4,ceil(items/800)) fijado en el relleno; lectura solo acepta items en su chunk de origen; los escritores leen el meta sin cache; el relleno termina con una reconciliacion por articulo (la comparacion en bloque solo propone candidatos; cada uno se decide en una transaccion que lee el documento fuente y su chunk), por lo que es seguro con trafico en vivo | orden de despliegue: indexes -> functions -> backfill --dry-run -> backfill; correr el relleno en produccion; ventas de POS escriben el chunk (stock)
2026-12-07 | AS-09 | script deploy:ai de functions/package.json reducido a funciones que existen en functions/lib/index.js (verificado tras build); se quitaron searchProducts, getProductDetails, checkStock, getProductPrice, checkCompatibility, searchServices, checkServiceAvailability, getBusinessInfo, summarizeConversation, suggestResponse, analyzeCustomerRequest, registerDeviceToken, checkPdfRetention (checkPdfRetention sigue exportada pero es una programacion de retencion de PDF, no una funcion del asistente; registerDeviceToken no se exporta; las otras 11 ya no se exportan); se agregaron executeBusinessTool, adminCopilotAction, chat (grupo), onProductWritten, onServiceWritten | el grupo `chat` se despliega como functions:chat; la medicion de disparadores no se corrio (esta sesion no consulta produccion) | medicion de disparadores y orden de despliegue (secciones de abajo)

## Orden de despliegue de la rama

1. Indices de Firestore (`firebase deploy --only firestore:indexes`).
2. Reglas de Firestore (`firebase deploy --only firestore:rules`).
3. Funciones (`pnpm --filter functions deploy:ai`).
4. `backfill-assistant-index.mjs --dry-run` y revisar el resultado (detalle en la linea AS-08).
5. `backfill-assistant-index.mjs` real.
6. Poner `assistantRedaction: true` en la configuracion de IA de un negocio de prueba; revisar 1 semana `replySource` y costo en `aiUsage` antes de ampliar.
7. `golden-run.mjs` con `GEMINI_API_KEY` y revisar las respuestas.

## Medicion pendiente (AS-09 paso 2)

Esta sesion no tiene permiso de consultar produccion; la corre el usuario.

- Funciones: `onProductWritten`, `onServiceWritten`, `plansOnProductCreated`, `plansOnProductDeleted`, `plansOnServiceCreated`, `plansOnServiceDeleted`.
- Donde: consola de Firebase, Functions, Usage; o Cloud Monitoring con la metrica `cloudfunctions.googleapis.com/function/execution_count` (para 2nd gen, `run.googleapis.com/request_count` filtrado por servicio).
- Ventana: ultimos 30 dias. Sumar las invocaciones de las seis funciones.
- Regla: si suman menos de 2 millones al mes (cuota gratuita), anotar aqui "no vale la pena unirlos" y terminar. Si no, abrir la tarea AS-10 para unir los disparadores de productos y de servicios.
- Resultado: pendiente.

## Notas de despliegue

Con el interruptor `assistantRedaction` apagado, esto cambia igual para todos los negocios al desplegar:

- `chatSendCustomerMessage` baja su tiempo limite de 60 s a 45 s (solo esa funcion; `CALLABLE_OPTIONS` compartido sigue en 60 s).
- `recentTurns` (ultimos 6 turnos) se escribe siempre en el doc de la conversacion: en cada mensaje de `chatSendCustomerMessage` y tambien en el primer mensaje de `chatStartConversation`.
- La escalacion por insultos ahora cuenta con los 6 turnos guardados en `recentTurns`, no con los mensajes previos leidos de la coleccion. Las conversaciones que ya existen empiezan sin turnos guardados, asi que justo despues del despliegue un tercer insulto puede no escalar a una persona una vez, hasta que se junten turnos nuevos.

Con el interruptor encendido (revision final): cada llamada a Gemini dentro de una ventana suma `aiWindow.attempts` (tope 60, despues plantilla); una ventana recien abierta cuya respuesta cae a plantilla se reembolsa a lo mas una vez cada 24 h por conversacion (`aiRefundAt`); si ya hubo reembolso, la ventana queda abierta y cobrada. El mismo limite de un reembolso cada 24 h aplica cuando `commitAIReply` (web) no guarda nada nuevo.
