# Planes MAAT - decisiones y contradicciones resueltas

Especificacion: `docs/planes/especificacion-planes.md`. Este archivo registra como se resolvio cada
choque entre esa especificacion, los skills `maat-rewards-*` y el codigo existente. Fecha: 2026-12-06.

## Roles de los agentes

- **Claude** orquesta toda la funcionalidad de web y movil: modelo de datos, reglas, Cloud Functions,
  API, Stripe, migraciones, hooks/providers compartidos y pruebas.
- **Agy** se encarga de UI/UX: diseno visual de pantallas y componentes. Consume los contratos de Claude
  (`usePlan`, `PlanGate`, `UsageMeter`, endpoints) sin cambiar su logica.

## Contradicciones resueltas

| # | Choque | Decision |
| --- | --- | --- |
| 1 | El skill decia "limites PENDIENTES de RexDev, nunca en codigo, viven en metadata de Stripe"; la especificacion trae la tabla y pide una constante tipada. | La tabla vive **solo** en `packages/plans/src/plans.ts`. Stripe guarda precios; el codigo solo mapea `price_id -> planId` por variables de entorno. Ya no se usa metadata de Product. |
| 2 | Prueba por cuenta en `accounts/{uid}.trial.used` (skill) vs `trialUsed: true` en el usuario dueno (especificacion). | `users/{uid}.trialUsed` (coleccion existente) + `users/{uid}.trial {planId, startedAt, endsAt, businessId}`. Solo el servidor los escribe. |
| 3 | Skill usa `tenants/{t}`, `publicProfiles/{t}`; el repo usa `businesses/{bid}` y `publicProfiles/{slug}`. | Se usan las colecciones reales. Mapeo en `docs/rewards/discovery.md`. |
| 4 | Skill: Stripe crea la suscripcion de prueba sin tarjeta. Especificacion: job diario vence la prueba. | Prueba **local** (sin llamar a Stripe): `planId: pro`, `subscriptionStatus: trialing`, `trialEndsAt`. El job diario la vence a Free. Si el dueno paga durante la prueba, Checkout respeta los dias restantes con `trial_end`. |
| 5 | Dos webhooks: `api/webhook/stripe` y `api/webhooks/stripe`. | Se conserva `api/webhooks/stripe` (el funcional: firma + idempotencia). Se elimina el alias. |
| 6 | Planes viejos en codigo (`PLAN_LIMITS` en web, `PLAN_AI_LIMITS` en functions, `TRIAL` de 7 dias, `price_` en duro). | Eliminados. Todo lee `effectiveLimits` del tenant calculado con `getEffectiveLimits`. `plan` (mayusculas) se mantiene solo como espejo legado. |
| 7 | Movil: la especificacion dice Expo; `~/Dev/Maat-Mobile` es Flutter. | Este trabajo aplica a `apps/mobile` (Expo) del monorepo. Maat-Mobile no se toca. |
| 8 | "Sucursal" no existia como entidad. | Sucursal = `businesses/{bid}` con `tenantId` del negocio principal (ver discovery). |

## Decisiones propias (ajustables)

- **Catalogo** = productos + servicios del tenant (todas las sucursales).
- **Usuarios** = dueno + membresias activas no-dueno en todas las sucursales.
- **Dispositivos activos** = cajas (`cashShifts`) con `status: OPEN`.
- **Starter "dueno y cajero"**: sin `customRoles` solo se pueden agregar miembros con rol `CASHIER`.
- **Almacenamiento**: al llegar al 100% el servidor marca `storageBlocked` en cada sucursal y Storage
  rechaza nuevas subidas. Puede excederse por un archivo (max. 15 MB) por concurrencia.
- **Cupos de badges** (no venian en la especificacion): Free 3/0, Starter 5/1, Pro 8/3, Enterprise 12/3
  (destacados / en ticket). Trofeo de ranking desde Pro. Marca "Hecho con MAAT" solo en Free.
- **Paletas**: Free = Original; Starter = Original, Suave, Profunda; Pro y Enterprise = todas.
- **Overrides de Enterprise**: reemplazan el valor base; los add-ons se suman encima.
- **Registros en solo lectura** (`overLimit: true`) siguen pudiendo: descontar stock por venta y borrarse
  si el dueno decide liberar espacio.
- **Prueba**: el modal se ofrece al terminar el registro; "Ahora no" no consume la prueba.
- **Consulta de IA (chat con clientes)** = una ventana de 24 h por conversacion desde la primera respuesta cobrada;
  hasta 40 respuestas redactadas por ventana. Copiloto: una consulta por solicitud. Fecha 2026-12-07. La IA de
  decisiones es por reglas (no llama al modelo) y no consume cuota.
- **Una cuenta = un tenant**: un dueno que ya tiene negocio no puede crear otro tenant por onboarding; los
  negocios adicionales son sucursales (`POST /api/branches`) y cuentan contra `branches`.
- **Avisos persistentes**: los limites de una sola unidad (el dueno, la sucursal principal, una caja en Free) no
  generan banner fijo; se avisa al intentar crear.
- **Historial de reportes**: el generador de reportes recorta el rango a `reportHistoryDays` y lo avisa.
- **Precios en Stripe (sandbox, 2026-12-07)**: creados con `scripts/setup-stripe-plans.mjs` segun la especificacion
  (Starter $149 / $1,428 anual, Pro $349 / $3,348 anual, Enterprise desde $899, add-ons $39/$149/$49/$39; MXN + IVA 16%).
  Los anteriores de MAAT ($199/$549/$1,199) quedaron archivados (Stripe no permite borrar precios ni productos con
  precios); no habia suscripciones de MAAT sobre ellos. Los productos de Personal Coach no se tocaron.
- **Precios en la web**: landing y Mi plan leen `GET /api/billing/prices` (Stripe); los textos de cada plan salen de
  `planHighlights` (tabla de limites). No hay montos escritos a mano en la UI ni en `locales`.
- **Establecimientos**: el limite `branches` es el numero de negocios/establecimientos (principal + sucursales) que
  puede tener una cuenta: Free 1, Starter 1, Pro 3, Enterprise 10 (+1 por add-on de sucursal en Pro/Enterprise).
  Se valida en onboarding (una cuenta = un negocio principal), en `POST /api/branches` (cuenta real de
  establecimientos), en reglas (el cliente no crea negocios) y al bajar de plan (los excedentes quedan en solo lectura).
- **Negocios sin migrar** no se limitan (reglas, contadores, IA e invitaciones) hasta pasar la migracion.
- **Establecimiento excedente**: solo lectura para catalogo, clientes y ordenes nuevas; vender y cobrar siguen.
- **Mover colaboradores** entre sucursales del mismo negocio no consume un lugar del plan.
- **Consultas de IA**: una respuesta que no se publica no consume cuota. La generacion del chat ocurre en el
  navegador (Firebase AI Logic): el servidor controla lo que se publica, no la llamada al modelo.
- **Web en Free** (`NEXT_PUBLIC_FREE_WEB_ACCESS=true` en `apphosting.yaml`, decision del dueno 2026-12-07): la web
  queda abierta para Free porque ninguna app movil permite aun dar de alta productos ni clientes. Quitar la variable
  para cumplir "Free solo app movil".
