---
name: maat-rewards-billing
description: Planes de MAAT (Free, Starter, Pro, Enterprise) con Stripe de la cuenta Maat Platform - tabla de entitlements en @maat/plans, mapeo price_id por variables de entorno, webhook a effectiveLimits, add-ons, prueba Pro de 14 dias por cuenta, gracia de 7 dias, degradacion a solo lectura sin perdida de datos y cupos de badges. Usar en RW-11, RW-12, RW-14 o al tocar suscripciones, limites por plan o la prueba gratuita.
---

# MAAT - Planes, Stripe y prueba Pro

Carga antes `maat-rewards-context`. Especificacion: `docs/planes/especificacion-planes.md`.
Decisiones: `docs/planes/decisiones.md`. Implementado en la rama `feature/planes-entitlements`.

## Fuente de verdad

- Limites, add-ons y funciones por plan: SOLO `packages/plans` (copia generada en
  `functions/src/shared/plans`, verificada por prueba). Nadie mas define numeros de limites.
- Precios (montos): Stripe. En codigo solo existe `price_id -> planId/addOnId` desde variables de entorno
  `STRIPE_PRICE_{STARTER,PRO,ENTERPRISE}_{MONTHLY,ANNUAL}` y `STRIPE_PRICE_ADDON_{USER,BRANCH,AI200,STORAGE10GB}`.
- El tenant (`businesses/{bid}` principal) guarda `planId`, `subscriptionStatus`, `effectiveLimits`,
  `addOns`, `limitOverrides` (solo Enterprise, solo super-admin), `trialEndsAt`, `currentPeriodStart/End`,
  `graceEndsAt`, `stripeCustomerId`, `stripeSubscriptionId`. Solo el servidor los escribe y los replica a sucursales.
- UI, reglas y funciones leen `effectiveLimits` y `hasFeature(planId, feature)`.

## Webhook (`apps/web/src/app/api/webhooks/stripe/route.ts`)

- Firma con `STRIPE_WEBHOOK_SECRET`; sin firma -> 400.
- Idempotente por `stripeWebhookEvents/{event.id}` (creado en transaccion; si falla el proceso se libera
  para que Stripe reintente).
- Eventos: `checkout.session.completed`, `customer.subscription.created|updated|deleted`,
  `customer.subscription.trial_will_end`, `invoice.paid`, `invoice.payment_failed`.
- Cada evento vuelve a leer la suscripcion en Stripe (no confia en el payload), calcula plan y add-ons con
  `buildPriceCatalog().parseItems`, aplica `resolveSubscriptionState` y escribe con `applyTenantPlan`.

## Reglas de suscripcion

1. Subir: inmediato con prorrateo (`proration_behavior: 'create_prorations'`).
2. Bajar: al final del periodo (Customer Portal o `schedule`); al aplicarse se marca `overLimit: true` en lo que
   exceda, empezando por lo mas reciente. Dueno y sucursal principal nunca.
3. Falta de pago: 7 dias de gracia con el plan activo; despues Free con solo lectura.
4. Contadores mensuales (ordenes de servicio, consultas IA): reinicio en la fecha de corte; Free el dia 1 (CDMX).

## Prueba Pro de 14 dias (local, sin tarjeta)

1. Al terminar el registro se ofrece el modal. `POST /api/billing/trial` (transaccion):
   rechaza si `users/{uid}.trialUsed`; si no, `planId: pro`, `subscriptionStatus: trialing`, `trialEndsAt`,
   y `users/{uid}.trialUsed = true`.
2. Job diario: avisos dia 10 y dia 13; al vencer sin plan pagado -> Free + `overLimit`.
3. Si paga durante la prueba, Checkout usa `subscription_data.trial_end = trialEndsAt` (no pierde dias).
4. Una prueba POR CUENTA del dueno, no por negocio.

## Degradacion (fin de prueba, baja de plan, gracia vencida) - nunca borrar

| Elemento | Comportamiento |
| --- | --- |
| Productos/servicios, clientes, usuarios, sucursales que excedan | `overLimit: true` (visibles, solo lectura); stock por venta sigue funcionando |
| Paleta | Si `minPlan` > plan: se aplica `original`; `paletteId` se conserva |
| Badges destacados / en ticket | Se muestran los primeros N; el arreglo completo se conserva |
| Trofeo de ranking | Oculto sin `rewards_ranking_trophy`; el logro sigue ganado |
| Logros, historial, ranking | Siempre se conservan; reportes se recortan a `reportHistoryDays` (solo se ocultan) |

## Pruebas obligatorias

Firma invalida rechazada; evento repetido sin efecto; upgrade y downgrade cambian `effectiveLimits`;
gracia de 7 dias; prueba no se repite en la misma cuenta; registro N+1 rechazado; venta con catalogo al tope funciona;
downgrade marca `overLimit` sin borrar; el cliente no puede escribir campos de plan.
