---
name: maat-rewards-engine
description: Motor de logros de MAAT - eventos de dominio, idempotencia con rewardLedger, contadores agregados, evaluacion de reglas, notificaciones al dueno, backfill, ranking por nicho y ciudad, reglas de seguridad y rewardsStats. Usar en RW-02, RW-04, RW-05, RW-06, RW-08, RW-15 o al depurar conteos, desbloqueos o ranking.
---

# MAAT Rewards - Motor de logros y ranking

Carga antes `maat-rewards-context`. Este skill define COMO funciona el motor.

## Flujo

```
Flujo de negocio existente (servicio concluido, venta, resena...)
  -> emitDomainEvent()  escribe businesses/{bid}/domainEvents/{eventId}
  -> trigger onCreate
       TRANSACCION:
         si rewardLedger/{eventId} existe -> salir
         crear rewardLedger/{eventId} (expiresAt +30d para TTL)
         para cada {metricKey, delta} del evento:
           metrics/{metricKey}            += delta
           metrics/{metricKey}_{yyyyMM}   += delta   (mes de occurredAt, zona America/Tijuana o la del tenant)
         para cada definicion activa que usa esas metricas:
           evaluate(def, nuevoValor, progreso) -> niveles nuevos
           achievements/{defId} actualizar value, tier, unlocked[]
       FUERA de la transaccion (idempotente por eventId):
         notificaciones al dueno, recalculo de publicProfiles
```

## Tabla de eventos -> metricas (fuente en rewards-core/metrics.ts)

| Evento | Metricas (delta) |
| --- | --- |
| `service.completed` | `services_completed` +1; `on_time_deliveries` +1 si entrego antes de la fecha prometida; `deliveries_total` +1 |
| `order.delivered` | `orders_delivered` +1 |
| `sale.completed` | `products_sold` +cantidad; `sales_count` +1 |
| `customer.created` | `customers_unique` +1 |
| `customer.returned` | `customers_recurring` +1 (solo la primera vez que un cliente llega a 2 compras) |
| `review.created` | `reviews_count` +1; `reviews_rating_sum` +rating |
| `inventory.adjusted` | recalcula `products_in_stock` (valor absoluto, no delta) y `stockout_days_{yyyyMM}` |
| `module.configured` | `modules_configured` +1 (una vez por modulo) |
| `order.cancelled` | revierte los deltas del evento original (no revoca logros) |
| `activity.day` | `streak_days` (lo emite un job diario si hubo al menos un evento real ese dia) |

Las resenas solo existen si un usuario registrado concluyo un servicio o compra: no agregar filtros
anti-fraude de resenas. Si validar: una resena por orden (`eventId = review.created:{orderId}`).

## Agregaciones

- `count`: valor = metrica acumulada. Umbral >= threshold.
- `ratio`: numerador/denominador de dos metricas con `minSamples`. Ej. calificacion = rating_sum/reviews_count >= 4.7 con reviews_count >= 25.
- `streak`: dias consecutivos; se rompe si un dia no hubo actividad real.
- `rank`: lo evalua el job de ranking al cerrar el mes, no el trigger.

Reglas del evaluador:
- Devuelve todos los niveles cruzados en orden; nunca uno ya desbloqueado.
- Si el valor baja, no revoca.
- Guarda `defVersion` con cada desbloqueo; cambiar umbrales no afecta lo ganado.

## Indice metrica -> definiciones

Cargar `achievementDefinitions` con status `active` en memoria por instancia, cache 5 min,
construir `Map<metricKey, Definition[]>`. Nunca consultar todas las definiciones por evento.

## Escala y costos

- Un evento = 1 lectura de ledger + N lecturas de metricas/progreso + escrituras. Sin escaneos.
- Firestore sostiene ~1 escritura/seg por documento. Si un tenant supera eso en un contador,
  usar contador distribuido (`metrics/{key}/shards/{0..9}`) solo para ese tenant (flag en tenant).
- Triggers con reintento activado; la transaccion con ledger hace seguro el reintento.

## Notificaciones

- Solo al rol dueno del tenant. Nunca a empleados.
- In-app: un documento por desbloqueo con `seenAt` (para la celebracion de una sola vez).
- Push: agrupar desbloqueos de los ultimos 10 min en una sola notificacion.

## Ranking por ciudad

- `citySlug` = ciudad normalizada sin acentos + estado (`tijuana-bc`), guardada en el tenant.
- Score (pesos en `rankingConfig/current`):
  `score = w1*bayes(rating) + w2*norm(services_completed_mes) + w3*on_time_ratio + w4*norm(customers_recurring_mes)`
  - `bayes(avg, n) = (C*m + n*avg) / (C + n)`, con m = promedio del nicho en la ciudad y C = 20 (configurable).
  - `norm` = valor / maximo del grupo (0..1).
- Elegibilidad: >= 10 resenas y >= 20 servicios en el periodo; ciudad con >= 5 negocios elegibles.
- Anti-abuso: tope diario de `services_completed` que suma al ranking (configurable, ej. 200/dia);
  picos > 10x el promedio diario de 30 dias quedan en `rankingReview` y no suman hasta aprobarse.
- Job horario escribe top 50 en `leaderboards/{niche}_{citySlug}_{yyyyMM}/entries` y un doc resumen
  con la posicion de todos los elegibles (solo rango aproximado para fuera del top 50).
- Cierre de mes (job del dia 1, 00:30 hora local): fija el ranking del mes anterior y desbloquea
  logros `rank` (Top 10, Top 3, #1).

## Backfill

Script reanudable por tenant con checkpoint. Reproduce el historial como eventos en memoria,
usa el mismo evaluador, guarda `at` = fecha real del cruce, y envia UNA notificacion resumen.

## rewardsStats (contrato para la plataforma de control futura)

Job diario -> `rewardsStats/{yyyyMMdd}`: unlocksByDefAndLevel, activeOwnersInModule, tenantsByPlan,
trialAccepted, trialConverted, citiesWithRanking. Solo agregados, sin datos personales.

## Pruebas que no pueden faltar

Idempotencia (mismo evento 3 veces), salto multiple de niveles, cancelacion, aislamiento entre
tenants, empleado sin acceso, ciudad con < 5 negocios no publica ranking, pico anomalo en cuarentena.
