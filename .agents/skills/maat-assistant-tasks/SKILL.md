---
name: maat-assistant-tasks
description: Ejecutor de tareas Goldfish AS-00 a AS-09 del asistente natural del chat de la app de MAAT. Usar cuando pidan "haz AS-XX", "siguiente tarea del asistente" o al continuar el roadmap del redactor, memoria de turnos, cuota por conversacion, indice del asistente o ahorro en Cloud Functions. Contiene el flujo de trabajo y la tabla de dependencias.
---

# MAAT Asistente - Tareas Goldfish

Una tarea = una sesion limpia = un PR. Antes de escribir codigo:

1. Carga el skill `maat-assistant-context` (Elephant) completo.
2. Lee `docs/asistente/discovery.md` y las ultimas 10 lineas de `docs/asistente/log.md`.
3. Abre `docs/superpowers/plans/2026-12-07-asistente-natural.md` y lee SOLO la tarea pedida (y sus dependencias).
4. Verifica que las dependencias esten marcadas como hechas en el log (tabla de abajo). Si no, detente y dilo.

## Flujo de ejecucion

1. **Plan corto** (5-10 lineas): archivos a tocar, enfoque, riesgos. Si la tarea es ambigua o
   choca con el Elephant, pregunta antes de programar.
2. **Pruebas primero** cuando la tarea tenga logica (hechos, plantilla, controles, ventana de cuota, prompt).
3. **Implementa** solo dentro de los archivos que la tarea permite. Si necesitas tocar otro, explica por que.
4. **Verifica**: `pnpm --filter functions build && node --test functions/test/<archivo>.test.mjs`. Pega el resumen.
5. **Cierra**: linea en `docs/asistente/log.md`, descripcion del PR, dudas para el humano.

## Plantilla para pedir una tarea (copiar al chat del agente)

```markdown
Carga los skills maat-assistant-context y maat-assistant-tasks.
Ejecuta la tarea AS-XX tal como esta en docs/superpowers/plans/2026-12-07-asistente-natural.md.
Restricciones extra (opcional): <...>
Al terminar: resultados de pruebas, archivos cambiados, decisiones, dudas.
```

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

Despliegue: despues de AS-06, desplegar con el interruptor apagado (sin cambio visible), encenderlo en un
negocio de prueba, revisar 1 semana `replySource` y costo en `aiUsage`, y despues ampliar.

## Reglas

- No mezcles tareas. Si descubres trabajo extra, anotalo en "pendientes" del log.
- Si una tarea excede ~400 lineas, dividela (AS-XXa, AS-XXb) y avisa.
- Nunca: UI (es de Agy), cambiar el contrato `reply.text` + `metadata`, dejar que el cliente elija el
  modelo, ni que el modelo produzca la `metadata` (sale siempre de los hechos).
