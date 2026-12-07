# RW-00 - Descubrimiento del repo Maat Platform

Fecha: 2026-12-06. Autor: Claude (orquestador de funcionalidad). Fuente de verdad de rutas reales para
todas las tareas RW-XX y para el sistema de planes. Si algo aqui contradice un skill, gana este archivo
y se corrige el skill.

## Estructura

| Pieza | Ruta | Versiones |
| --- | --- | --- |
| Monorepo pnpm + Turborepo | `pnpm-workspace.yaml`, `turbo.json` | pnpm 11.13, turbo 2.10 |
| Web (panel del negocio, API, webhooks) | `apps/web` | Next.js 16.2 (App Router), React 19.2, firebase 11, firebase-admin 14, stripe 22.3 |
| Movil | `apps/mobile` | Expo 57, React Native 0.86 (esqueleto: habla con la API web por HTTPS) |
| Cloud Functions | `functions/` | Node 22, firebase-functions 4.6 (v2 API), firebase-admin 12, stripe 22 |
| Reglas | `firestore/firestore.rules`, `firestore/firestore.indexes.json`, `storage.rules` | |
| Pruebas de reglas (emulador) | `packages/rules-tests` (`pnpm --filter @maat/rules-tests test`, requiere JDK 21+) | @firebase/rules-unit-testing 5 |
| Paquetes compartidos | `packages/types`, `packages/core`, `packages/firebase`, `packages/ui-tokens`, `packages/plans`, `packages/rewards-core`, `packages/theme` | TypeScript 5.9, vitest 5 |

`~/Dev/Maat-Mobile` (Flutter) es otra app y **no** forma parte de este repo ni de estas tareas.
`@platform` y `@mobile` en `maat-rewards-tasks` significan `apps/web` + `functions` y `apps/mobile`.

## Como compartir codigo con movil y Functions

- Web y movil: dependencia de workspace (`"@maat/plans": "workspace:*"`). Recomendado.
- Functions: se despliega sin workspaces, asi que usa una **copia generada y verificada**:
  `pnpm --filter @maat/plans sync:functions` escribe `functions/src/shared/plans/`; la prueba
  `packages/plans/src/sync.test.ts` falla si la copia esta desactualizada.

## Icono y tema

- Web: `apps/web/public/logo-icon.png`, `logo-full.png`. Movil: `apps/mobile/assets/icon.png` y variantes Android.
- Color oficial `#1ABE91` (OKLCH L 0.714, C 0.141, H 167.6, verificado en `packages/theme/src/theme.test.ts`).
  El PNG se ve de la misma familia; el valor exacto del pixel no se midio (no hay PIL en la maquina).
- Paletas: `packages/theme` (12 recetas, Free 1, Starter 3, Pro/Enterprise todas).

## Auth y roles

- Tenant = `businesses/{bid}` con `ownerId`. Miembros en `businessMembers/{bid}_{uid}` (`role`: OWNER, ADMIN, MANAGER, CASHIER, STAFF; `status`).
- Custom claims `tenants: { [bid]: role }` sincronizados por `functions/src/security/customClaims.ts`.
- Super-admin: claim `superAdmin`/`role: SUPER_ADMIN` o `superAdmins/{uid}` (`scripts/grant-super-admin.mjs`).
- Perfil de usuario: `users/{uid}` (aqui vive `trialUsed`, la prueba es por cuenta).

## Sucursales

Una sucursal es otro `businesses/{bid}` del mismo dueno con `tenantId` = negocio principal.
El principal tiene `tenantId == bid` e `isMainBranch: true`. Plan, limites y uso viven en el principal y
el servidor replica `planId`, `subscriptionStatus` y `effectiveLimits` en cada sucursal para que las
reglas lean un solo documento. Alta de sucursal: `POST /api/branches` (servidor).

## Flujos de negocio

| Flujo | Archivo | Coleccion / estado |
| --- | --- | --- |
| Venta POS | `apps/web/src/lib/sales.ts` (`runTransaction`) | `businesses/{bid}/sales`, descuenta `products.stock` |
| Venta sin internet | `apps/web/src/lib/sales.ts` (`syncOfflineSales`) | igual |
| Corte de caja | `apps/web/src/lib/cash-shifts.ts` | `businesses/{bid}/cashShifts` `status: OPEN/CLOSED` |
| Orden de servicio | `apps/web/src/lib/service-orders.ts` | `businesses/{bid}/serviceOrders` `status: RECIBIDO ... LISTO, ENTREGADO, CANCELADO` |
| Cliente | `apps/web/src/lib/customers.ts` | `businesses/{bid}/customers` |
| Producto / servicio | `apps/web/src/lib/inventory.ts`, `services.ts` | `businesses/{bid}/products`, `services` (`imageUrls[]`) |
| Resena | `functions/src/reviews/reviews.ts` | `businesses/{bid}/reviews` |
| Invitacion de personal | `apps/web/src/lib/staff.ts` + `functions/src/staff/acceptInvite.ts` | `invites`, `businessMembers` |
| Consultas de IA | `functions/src/security/entitlements.ts` | `businesses/{bid}/aiUsage/{yyyyMM}` + `usage/current.aiQueries` |

Nicho y ciudad: `businesses/{bid}.nicheId` / `industry`, `city`, `country` (estado: pendiente de normalizar para ranking, RW-15).

## Stripe

- SDK `stripe` 22.3 en web y functions, `apiVersion: '2026-06-24.dahlia'`.
- Webhook unico: `apps/web/src/app/api/webhooks/stripe/route.ts` (se elimino el alias `api/webhook/stripe`).
- Checkout `POST /api/billing/checkout`, cambio de plan/add-ons `POST /api/billing/subscription`, portal
  `POST /api/billing/portal`, prueba `POST /api/billing/trial`, precios `GET /api/billing/prices`,
  estado del plan `GET /api/plan`, sucursales `POST /api/branches`.
- Hallazgo (sandbox, 2026-12-06): no habia webhook endpoint registrado y `STRIPE_WEBHOOK_SECRET` no estaba en
  `apphosting.yaml`, asi que el webhook anterior no podia funcionar en produccion.
- `price_id -> planId/addOnId` desde variables de entorno (`STRIPE_PRICE_*`, ver `apps/web/.env.example`).

## Notificaciones

- In-app: `businesses/{bid}/notifications` y `users/{uid}/notifications`.
- Push: FCM (`functions/src/notifications/fcm.ts`, `apps/web/public/firebase-messaging-sw.js`).

## Riesgos y preguntas abiertas

1. El modelo anterior guardaba `plan` por negocio; la migracion agrupa los negocios de un dueno en un tenant.
   Si un dueno tenia dos suscripciones de pago en negocios distintos, la migracion lo reporta para revision manual.
2. `apps/mobile` aun no tiene autenticacion; `usePlan` movil recibe un `getIdToken` inyectable.
