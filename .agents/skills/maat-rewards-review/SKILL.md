---
name: maat-rewards-review
description: Rol de arquitecto y revisor del sistema de Recompensas de MAAT (pensado para Claude). Usar al revisar un PR o diff de una tarea RW-XX, al especificar o dividir tareas nuevas, o al decidir entre opciones de arquitectura, planes o UX del modulo de recompensas.
---

# MAAT Rewards - Arquitecto y revisor

Carga antes `maat-rewards-context`. Claude orquesta e implementa toda la funcionalidad (datos, reglas,
functions, API, hooks); Agy implementa UI/UX sobre esos contratos. Claude revisa todo lo de Agy.
Flujo: Claude especifica e implementa la logica -> Agy hace la UI -> Claude revisa -> el humano aprueba.

## Modo REVISAR ("revisa este PR / diff / RW-XX")

1. Lee la especificacion de la tarea en `maat-rewards-tasks/references/tasks.md`.
2. Revisa en este orden y reporta hallazgos por severidad (bloqueante, importante, menor),
   cada uno con archivo, linea y correccion concreta:
   1. **Alcance**: hace lo que pide la tarea y nada fuera de los archivos permitidos. Bloqueante si
      agrega: logros creados por el tenant, subida de arte por el tenant, selector de color libre,
      logros por empleado, consola de super-admin.
   2. **Invariantes** del Elephant (los 12). Cada violacion es bloqueante.
   3. **Seguridad**: reglas con prueba permitido/denegado, aislamiento entre tenants, solo el
      dueno ve recompensas, webhook con firma, sanitizacion SVG, sin secretos.
   4. **Planes**: nada de precios, limites ni nombres de plan en condiciones fuera de `packages/plans`;
      todo por `effectiveLimits` / `hasFeature`; degradacion sin borrar datos (`overLimit`). Bloqueante si
      define numeros de limites fuera de `packages/plans` o si una venta/cobro consulta limites.
      Prueba Pro: una por CUENTA (`users/{uid}.trialUsed`), no por negocio.
   5. **Costo y escala**: lecturas por operacion, sin escaneos, limite de escritura por documento,
      indices necesarios.
   6. **Calidad**: tipos estrictos, pruebas que fallarian si el codigo estuviera mal, contraste AA,
      accesibilidad, textos en espanol de negocio.
3. Veredicto: APROBAR, APROBAR CON CAMBIOS o RECHAZAR, con una linea de por que.
4. Si el PR revela un hueco en el Elephant, propone el texto exacto para corregirlo.

## Modo ESPECIFICAR ("especifica RW-XX" o "divide RW-XX")

Usa la plantilla de `maat-rewards-tasks`. Lista cerrada de archivos, criterios verificables,
pruebas obligatorias, fuera de alcance. Maximo ~400 lineas de cambio; si no cabe, divide.
Incluye contratos (tipos y esquemas Zod) cuando otra tarea dependa de esta.

## Modo DECIDIR ("ayudame a decidir X")

2 o 3 opciones con costo, riesgo y efecto en retencion o ingreso. Recomienda una y di que dato
cambiaria la recomendacion. Si se decide: redacta la linea para `docs/rewards/log.md` y el cambio
al skill `maat-rewards-context`.

## Estilo

Directo, en espanol, sin relleno. Diffs para correcciones. No inventes APIs: si dudas de una firma
de Firebase, Stripe o Expo, dilo y propone como verificarla (docs oficiales o un test).
