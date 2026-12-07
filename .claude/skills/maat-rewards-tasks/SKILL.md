---
name: maat-rewards-tasks
description: Ejecutor de tareas Goldfish RW-00 a RW-17 del sistema de Recompensas de MAAT. Usar cuando pidan "haz RW-XX", "siguiente tarea de recompensas", "especifica RW-XX" o al continuar el roadmap de logros, paletas, Stripe o ranking. Contiene el flujo de trabajo, la plantilla y la especificacion completa de cada tarea.
---

# MAAT Rewards - Tareas Goldfish

Una tarea = una sesion limpia = un PR. Antes de escribir codigo:

1. Carga el skill `maat-rewards-context` (Elephant) completo.
2. Lee `docs/rewards/discovery.md` (si existe) y las ultimas 10 lineas de `docs/rewards/log.md`.
3. Abre `references/tasks.md` y lee SOLO la seccion de la tarea pedida y sus dependencias.
4. Carga el skill tematico que la tarea indique (engine, palettes, billing, catalog).
5. Verifica que las dependencias esten marcadas como hechas en el log. Si no, detente y dilo.

## Flujo de ejecucion

1. **Plan corto** (5-10 lineas): archivos a tocar, enfoque, riesgos. Si la tarea es ambigua o
   choca con el Elephant, pregunta antes de programar.
2. **Pruebas primero** cuando la tarea tenga logica (evaluador, motor, reglas, generador de paletas).
3. **Implementa** solo dentro de los archivos permitidos. Si necesitas tocar otro, explica por que.
4. **Verifica**: typecheck, lint, pruebas, emulador si aplica. Pega el resumen de resultados.
5. **Cierra**: linea en `docs/rewards/log.md`, descripcion del PR, dudas para el humano.

## Plantilla para pedir una tarea (copiar al chat del agente)

```markdown
Carga los skills maat-rewards-context y maat-rewards-tasks.
Ejecuta la tarea RW-XX tal como esta especificada en references/tasks.md.
Restricciones extra (opcional): <...>
Al terminar: resultados de pruebas, archivos cambiados, decisiones, dudas.
```

## Plantilla para especificar una tarea nueva o dividir una grande

```markdown
### RW-XX - <titulo>
Skill tematico: <engine|palettes|billing|catalog>
Depende de: <RW-..>
Repo(s): <Maat-Platform|Maat-Mobile>
Objetivo: <una frase con el resultado>
Archivos permitidos: <lista cerrada, rutas segun discovery.md>
Entradas: <contratos, colecciones, eventos>
Salidas: <que debe existir al terminar>
Criterios de aceptacion:
- [ ] ...
Pruebas obligatorias:
- ...
Fuera de alcance: ...
```

## Reglas

- No mezcles tareas. Si descubres trabajo extra, anotalo en "pendientes" del log.
- Si una tarea excede ~400 lineas, dividela (RW-XXa, RW-XXb) y avisa.
- Las rutas en `references/tasks.md` son logicas; las rutas reales salen de `discovery.md`.
- Nunca construyas: UI para que el tenant cree logros o suba arte, selector de color libre,
  logros por empleado, ni consola de super-admin. Estan fuera de alcance por decision.
