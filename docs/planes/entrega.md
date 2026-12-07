# Planes MAAT - entrega (rama `feature/planes-entitlements`)

Especificacion: `especificacion-planes.md`. Decisiones y contradicciones resueltas: `decisiones.md`.

## Commits por fase

| Commit | Fase |
| --- | --- |
| `feat(plans): paquete @maat/plans y reconstruccion de rewards-core y theme` | 1 - modelo y configuracion |
| `docs(planes): resolver contradicciones entre especificacion, skills y codigo` | skills y docs |
| `feat(plans): validacion de limites en servidor (reglas + Cloud Functions)` | 2 - servidor |
| `feat(billing): Stripe unificado, prueba Pro, sucursales y migracion` | 3 - Stripe |
| `feat(plans-ui): usePlan, barreras, avisos y Mi plan en web y movil` | 4 - interfaz |

## Donde vive cada cosa

| Pieza | Ruta |
| --- | --- |
| Tabla de planes, add-ons, `getEffectiveLimits`, funciones por plan, vista `usePlan` | `packages/plans/src` (copia generada en `functions/src/shared/plans`) |
| Contadores, propagacion a sucursales, overLimit, job diario, migracion | `functions/src/plans/*` |
| Cuota de IA | `functions/src/security/entitlements.ts` |
| Reglas | `firestore/firestore.rules`, `storage.rules` |
| API web | `apps/web/src/app/api/{plan,branches,billing/*,webhooks/stripe}` |
| Servidor web (auth, tenant, Stripe) | `apps/web/src/lib/server/*` |
| UI web (contratos para Agy) | `apps/web/src/context/PlanContext.tsx`, `apps/web/src/components/plan/*`, `apps/web/src/app/admin/plan/page.tsx` |
| UI movil (contratos para Agy) | `apps/mobile/src/plan/*` |
| Pruebas de emulador | `packages/rules-tests` |

## Variables de entorno nuevas (web / App Hosting)

`STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_STARTER_MONTHLY`, `STRIPE_PRICE_STARTER_ANNUAL`, `STRIPE_PRICE_PRO_MONTHLY`,
`STRIPE_PRICE_PRO_ANNUAL`, `STRIPE_PRICE_ENTERPRISE_MONTHLY`, `STRIPE_PRICE_ENTERPRISE_ANNUAL` (opcional),
`STRIPE_PRICE_ADDON_USER`, `STRIPE_PRICE_ADDON_BRANCH`, `STRIPE_PRICE_ADDON_AI200`, `STRIPE_PRICE_ADDON_STORAGE10GB`,
`STRIPE_TAX_RATE_IVA`, `STRIPE_PORTAL_CONFIGURATION_ID`, `STRIPE_PRICE_LEGACY_MAP` (opcional, suscripciones viejas).
Eliminadas: `NEXT_PUBLIC_STRIPE_{STARTER,PRO,ENTERPRISE}_PRICE_ID`. Plantilla: `apps/web/.env.example`.
Los `price_id`, IVA y portal van como valores en `apps/web/apphosting.yaml` (no son secretos; hoy apuntan al
sandbox). `STRIPE_SECRET_KEY` y `STRIPE_WEBHOOK_SECRET` son secretos de App Hosting; crear el segundo antes de desplegar:

```bash
firebase apphosting:secrets:set STRIPE_WEBHOOK_SECRET
```

## Configurar Stripe en modo prueba

Ya ejecutado en el sandbox "Entorno de prueba de Maat Platform" el 2026-12-07 (IDs en `.env.local` y `apphosting.yaml`).

1. Crear productos, precios, IVA y portal (idempotente; no toca precios existentes):

```bash
cd apps/web && STRIPE_SECRET_KEY=sk_test_... node scripts/setup-stripe-plans.mjs
```

2. Copiar las variables impresas a `apps/web/.env.local`.
3. Reenviar webhooks al servidor local y copiar el `whsec_...` que imprime a `STRIPE_WEBHOOK_SECRET`:

```bash
stripe listen --forward-to localhost:3000/api/webhooks/stripe
```

4. Disparar eventos de prueba:

```bash
stripe trigger checkout.session.completed
```

```bash
stripe trigger invoice.payment_failed
```

Tarjetas de prueba: `4242 4242 4242 4242` (exito), `4000 0000 0000 0341` (falla al cobrar despues).

## Migracion (siempre primero en el emulador)

```bash
pnpm --filter functions build
```

```bash
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 GCLOUD_PROJECT=demo-maat node functions/scripts/migrate-plans.cjs --dry-run
```

Contra el proyecto real exige `--project` explicito y credenciales de administrador; correr primero con `--dry-run`
y revisar la lista `reviews`. Es idempotente y nunca borra datos.

## Pruebas

```bash
pnpm --filter @maat/plans test
```

```bash
pnpm --filter @maat/rules-tests test
```

La segunda levanta los emuladores de Firestore y Storage (requiere JDK 21+; en esta Mac sirve el de Android Studio:
`JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home"`) y necesita `pnpm --filter functions build`.

## Orden de despliegue (revisado el 2026-12-07)

El orden importa: la web va despues de las funciones y ANTES de las reglas (la web vieja crea negocios desde
el navegador y las reglas nuevas lo bloquean). Cada paso se hace desde la raiz del repo salvo que se indique.

0. **Decidir el modo de Stripe.** Hoy `apphosting.yaml` apunta al sandbox. Para cobrar de verdad:
   `cd apps/web && STRIPE_SECRET_KEY=sk_live_... node scripts/setup-stripe-plans.mjs --live --write-apphosting`
   y actualizar el secreto con `firebase apphosting:secrets:set STRIPE_SECRET_KEY`.
1. Indices (incluye los 26 que ya existian en produccion):
   `firebase deploy --only firestore:indexes --project maat-business-platform`
2. Funciones (los negocios sin migrar no se limitan ni se modifican):
   `firebase deploy --only functions --project maat-business-platform`
3. Migracion. Requiere credenciales de administrador (`gcloud auth application-default login`). Primero el ensayo,
   que imprime cuantos registros quedarian en solo lectura:
   `pnpm --filter functions build`
   `cd functions && node scripts/migrate-plans.cjs --project maat-business-platform --dry-run`
   `cd functions && node scripts/migrate-plans.cjs --project maat-business-platform --bucket maat-business-platform.firebasestorage.app`
4. Webhook de Stripe (guarda `STRIPE_WEBHOOK_SECRET` sin mostrarlo). Desde `apps/web`:
   `STRIPE_SECRET_KEY=... node scripts/register-stripe-webhook.mjs --url https://maat-web--maat-business-platform.us-central1.hosted.app/api/webhooks/stripe`
5. Web: `firebase deploy --only apphosting --project maat-business-platform`
6. Reglas: `firebase deploy --only firestore:rules,storage --project maat-business-platform`
7. Comprobar: registro de una cuenta nueva, "Mi plan", un pago de prueba, una venta desde la app Flutter y los
   logs de `onBusinessPlanWritten` (no debe repetirse en bucle).

**Estado (2026-12-07):** pasos 1 (indices) y 2 (funciones: 38 actualizadas, 15 nuevas, ninguna eliminada)
publicados desde la rama `feature/planes-entitlements`. Paso 3 (migracion) aplicado: 1 negocio con prueba de Pro, nada en solo lectura, sin errores ni
repeticiones en los registros.
Pasos 4 a 6 hechos el 2026-12-07: webhook `we_1UkAYi5OwJhTlNBlMTSU0V6T` (sandbox), web publicada en App Hosting
(precios y limites verificados; aviso real de Stripe entregado) y reglas de Firestore/Storage publicadas.
Pendiente: paso 7 (prueba manual), rotar la clave de prueba de Stripe, modo live.
Para quitar las funciones nuevas: `firebase functions:delete <nombre>`; para volver a las anteriores, desplegar desde `main`.

**Marcha atras:** las reglas anteriores son las de `main` (identicas a las que hoy estan en produccion); la web se
revierte desde App Hosting (rollout anterior). La migracion solo agrega campos: no borra ni cambia datos existentes.

**Otros repos:** `~/Dev/Maat-Platform` y `~/Dev/Maat-Mobile/functions` apuntan al mismo proyecto de Firebase.
Desplegar desde ellos sobrescribiria reglas o funciones.

## Pendientes para Agy (UI/UX)

Diseno visual de `/admin/plan`, `UpgradeModal`, `PlanGate`, `UsageMeter`, `TrialBanner`, `WebAccessGate` y el
modal de prueba al terminar el registro (llama `startProTrial`). En movil, integrar `PlanProvider` cuando exista
autenticacion en `apps/mobile`. No cambiar la logica: los contratos estan en `@maat/plans` (`PlanStatus`, `PlanView`).

## Prueba E2E con Stripe (sandbox, 2026-12-07)

Entorno: emuladores de Auth/Firestore/Functions/Storage, web con `next start`, `stripe listen` reenviando al webhook,
Checkout real con tarjeta de prueba y test clocks de Stripe para adelantar el tiempo.

| Escenario | Resultado |
| --- | --- |
| Checkout Starter ($149 + IVA = $172.84) | Webhooks 200; plan Starter, limites correctos; 50 productos overLimit liberados |
| Subir a Pro + 2 usuarios | Inmediato; 12 usuarios; Stripe cobro prorrateo $322.48 (diferencia + complementos + IVA) |
| Bajar a Starter | Programado con Subscription Schedule; sigue Pro hasta el corte |
| Corte del periodo (test clock +31 d) | Pasa solo a Starter; 500 de 1,500 productos en solo lectura, nada borrado |
| Pago fallido | `past_due` con el plan activo; gracia 7 dias desde la primera falla; job diario lo pasa a Free (200 de 300 productos en solo lectura) |
| Reintentos agotados / cancelacion | Free con `canceled`, datos conservados |
| Evento repetido (`stripe events resend`) | 200 sin reprocesar |

Errores encontrados y corregidos por la prueba:
1. `onBusinessPlanWritten` entraba en bucle infinito (comparaba mapas con `JSON.stringify`; Firestore devuelve otro
   orden de claves). Ahora usa comparacion estable (`rootPlanPatch`) con prueba de regresion.
2. Cada reintento de cobro reiniciaba la fecha de la primera falla y alargaba la gracia; ahora `firstPaymentFailure`.
3. `pendingPlanId` no se limpiaba al aplicarse el cambio programado.
4. `appOrigin` rechazaba `http://localhost` con `next start`.

Datos de prueba que quedaron en el sandbox: clientes y suscripciones de `dueno2..5@prueba.test` y 3 test clocks
"MAAT E2E ...". Se pueden borrar desde el Dashboard (Billing > Test clocks) cuando quieras.
