# Bitacora del Asistente MAAT

fecha | tarea | que se hizo | decisiones | pendientes
--- | --- | --- | --- | ---
2026-12-07 | AS-00 | skills maat-assistant-context y maat-assistant-tasks (.claude y .agents), discovery.md, log.md; nueva definicion de consulta de IA en decisiones.md | consulta de IA = ventana de 24 h por conversacion, tope 40 respuestas; copiloto sigue por solicitud | implementacion en AS-01 a AS-09
2026-12-07 | AS-05 | functions/src/chat/aiWindow.ts (decideAIWindow, claimAIWindow, releaseOpenedWindow, bumpWindowReplies) + pruebas puras y de emulador | abrir ventana = update con precondicion lastUpdateTime; quien pierde relee y usa sin cobrar; doc inexistente via transaccion con set merge; sin cuota se borra aiWindow | conectar en chat (AS-06) y commit web (AS-07); el emulador necesita JDK 21+
