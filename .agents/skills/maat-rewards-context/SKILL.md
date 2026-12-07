---
name: maat-rewards-context
description: Contexto maestro (Elephant) del sistema de Recompensas y Marca de MAAT - logros, trofeos, badges, ranking por ciudad, paletas curadas, planes Free/Starter/Pro/Enterprise y prueba Pro de 14 dias. Cargar SIEMPRE antes de planear, programar o revisar cualquier cosa del modulo de recompensas, paletas, entitlements o tareas RW-XX.
---

# MAAT Rewards - Contexto maestro (Elephant)

Este skill es la memoria larga del proyecto. Todo lo que aqui dice es una decision tomada.
Si una tarea, un PR o una peticion lo contradice: DETENTE, explica el conflicto y propone
el cambio a este archivo. No improvises.

## Que es MAAT

SaaS multi-nicho de administracion de negocios (dashboards KPI, inventario, POS, CRM,
ordenes de servicio, marketplace publico, motor de decisiones con IA). Backend en
Firebase/Firestore + Cloud Functions, TypeScript estricto.

Repo: `Maat Platform` (monorepo pnpm): `apps/web` (Next.js 16), `apps/mobile` (Expo 57),
`functions/` (Cloud Functions v2), `packages/*` (plans, rewards-core, theme, core, types).
`~/Dev/Maat-Mobile` (Flutter) es otra app y NO forma parte de este trabajo.

`docs/rewards/discovery.md` (RW-00, hecho) es la fuente de verdad sobre rutas reales. Leelo antes de tocar codigo.
`docs/planes/decisiones.md` registra las decisiones de planes y como se resolvieron las contradicciones.

## Quien hace que

- **Claude**: orquesta toda la funcionalidad (datos, reglas, functions, API, Stripe, migraciones,
  hooks/providers compartidos, pruebas) y revisa.
- **Agy**: UI/UX (diseno visual de pantallas y componentes) sobre los contratos que publica Claude
  (`usePlan`, `PlanGate`, `UsageMeter`, endpoints). No cambia logica, reglas ni esquemas.

## Que se construye

Modulo **Recompensas y Marca** para el dueno del negocio:
1. **Logros** con hasta 5 niveles (Bronce, Plata, Oro, Platino, Diamante) sobre metricas reales.
2. **Badges** (se gana uno por nivel) y **trofeos** (Platino/Diamante o puesto de ranking).
3. **Ranking mensual e historico por nicho y CIUDAD.**
4. **Paletas curadas** derivadas del color del icono de MAAT; el dueno solo elige.
5. **Vitrina** en dashboard y **badges destacados** en perfil publico del marketplace y tickets.

## Decisiones cerradas (no reabrir sin aprobacion humana)

| Tema | Decision |
| --- | --- |
| Colores | El dueno NO elige colores libres. Elige entre paletas aprobadas por el super-admin, generadas desde el color del icono `#1ABE91` (ver skill `maat-rewards-palettes`). |
| Autor del contenido | SOLO el super-admin crea logros, niveles, trofeos, badges, arte SVG/PNG y paletas. Los tenants NO crean logros ni suben arte. No construyas UI para eso. |
| Consola super-admin | Fuera de este proyecto. Sera una plataforma de control aparte, despues. Hoy el super-admin publica con `rewards:publish` (skill `maat-rewards-catalog`). Dejar contratos listos para esa plataforma. |
| Resenas | Solo usuarios registrados con servicio concluido o compra; una resena por orden. Se cuentan sin filtros anti-fraude extra. |
| Visibilidad | Solo el rol DUENO ve recompensas. Sin logros, progreso ni ranking por empleado. Los empleados no ven el modulo. |
| Ranking | Por nicho + ciudad, mensual (`yyyyMM`) e historico (`all`). |
| Badges en perfil y tickets | Se muestran los principales, con cupo segun el plan. |
| Planes | Free, Starter, Pro, Enterprise. Precios en Stripe (cuenta "Maat Platform"). Limites y funciones por plan SOLO en `packages/plans` (tabla tipada de la especificacion). En codigo solo existe el mapeo `price_id -> planId` por variables de entorno. |
| Prueba | Modal al terminar registro: Pro gratis 14 dias, sin tarjeta, local (sin Stripe). Al terminar, conserva todo y vuelve a Free con solo lectura de lo que exceda. Una prueba POR CUENTA: `users/{uid}.trialUsed`. |
| Limites por plan | DEFINIDOS en `docs/planes/especificacion-planes.md` e implementados en `@maat/plans`. |

## Planes y entitlements

- Fuente unica: `@maat/plans` (`PLAN_ENTITLEMENTS`, `getEffectiveLimits`, `hasFeature`, `getRewardsEntitlements`).
- El tenant guarda `planId`, `subscriptionStatus`, `effectiveLimits` (ya con add-ons y overrides); el servidor
  los replica en cada sucursal. Uso en `businesses/{tenantId}/usage/current`.
- Claves de Recompensas (`rewards_palette_tier`, `rewards_featured_badges`, `rewards_ticket_badges`,
  `rewards_ranking_trophy`, `rewards_share_unbranded`) se derivan con `getRewardsEntitlements(planId)`.
- Cupos de badges y `minPlan` de paletas: ver `docs/planes/decisiones.md`.

Logros, vitrina y participacion en ranking: TODOS los planes.

## Identidad visual

Color del icono de MAAT: `#1ABE91` (OKLCH L 0.714, C 0.141, H 167.6). Es la semilla de todas las paletas.

## Modelo de datos (Firestore)

```
achievementDefinitions/{defId}     superadmin: key, category, metric, aggregation(count|ratio|streak|rank),
                                   tiers[{level, threshold, assetId}], isTrophy, status(draft|active|retired),
                                   version, season?
rewardAssets/{assetId}             superadmin: storagePath, kind(svg|png), sha256, sizes
paletteCatalog/{paletteId}         superadmin: name, minPlan, light{}, dark{}, status(approved|retired)
rankingConfig/current              superadmin: pesos, minimos, nichos

users/{uid}                        cuenta del dueno: trialUsed, trial{planId, startedAt, endsAt, businessId} (solo servidor)
businesses/{bid}                   tenant (o sucursal con tenantId): ownerId, planId, subscriptionStatus, effectiveLimits,
                                   trialEndsAt, nicheId/industry, city (solo servidor escribe plan y limites)
  usage/current                    contadores de plan (solo servidor)
  domainEvents/{eventId}           entrada unica de eventos (solo servidor)
  rewardLedger/{eventId}           idempotencia, TTL 30 dias (solo servidor)
  metrics/{key}, {key}_{yyyyMM}    contadores agregados (solo servidor)
  achievements/{defId}             progreso: value, tier, unlocked[{level, at, defVersion}] (solo servidor)
  settings/branding                paletteId, lastAllowedPaletteId (dueno escribe paletteId)
  settings/showcase                featured[] ordenado (dueno escribe)

leaderboards/{niche}_{citySlug}_{period}/entries/{bid}   top 50 (solo servidor)
publicProfiles/{slug}              perfil publico existente; el servidor agrega `rewards{badges, trophy, paletteId}`
rewardsStats/{yyyyMMdd}            agregados globales para la plataforma futura (solo servidor)
```

## Invariantes (si un cambio rompe uno, es bloqueante)

1. Solo el servidor (Admin SDK) escribe metrics, achievements, leaderboards, publicProfiles,
   rewardsStats, domainEvents, rewardLedger, usage y los campos de plan del negocio
   (`planId`, `subscriptionStatus`, `effectiveLimits`, `limitOverrides`, `addOns`, `trialEndsAt`) y `users/{uid}.trialUsed`.
2. El catalogo (achievementDefinitions, rewardAssets, paletteCatalog, rankingConfig) solo lo
   escribe Admin SDK o un usuario con custom claim `role == 'superadmin'`.
3. El dueno solo escribe `settings/branding.paletteId` (paleta permitida por su plan) y
   `settings/showcase.featured` (largo <= `entitlements.rewards_featured_badges`, solo badges ganados).
4. Cada evento se procesa en UNA transaccion junto con `rewardLedger/{eventId}`. Cero doble conteo.
5. Evaluar un logro lee contadores agregados; nunca escanea colecciones.
6. Lo desbloqueado nunca se revoca: ni por cambio de umbrales (versionado), ni por cancelaciones,
   ni por bajar de plan.
7. UI, reglas y funciones leen `effectiveLimits` / `hasFeature` de `@maat/plans`. Nunca condiciones por nombre de
   plan, precios ni limites fuera de `packages/plans`.
8. Bajar de plan o terminar la prueba no borra datos: paleta no permitida -> se aplica "original"
   y se guarda la eleccion; badges destacados de mas -> se muestran los primeros N.
9. Arte SVG/PNG se sanitiza al publicar y se sirve SIEMPRE como imagen (`<img>`/`Image`), nunca inline.
10. Ninguna paleta llega a `paletteCatalog` sin pasar contraste WCAG AA y sin `approved` del super-admin.
11. Tenants aislados: ningun query ni regla permite leer datos privados de otro tenant.
12. Textos de UI en espanol, tono de negocio ("500 servicios entregados", no "Nivel 7"), listos para i18n.

## Metodo de trabajo: Elephant / Goldfish

- **Elephant** = este skill + `docs/rewards/discovery.md` + `docs/rewards/log.md`. Se lee al inicio.
- **Goldfish** = una tarea RW-XX por sesion y por PR, especificada en `maat-rewards-tasks`.
  No asumas nada de sesiones anteriores; todo lo necesario esta aqui o en la tarea.
- Al cerrar cada tarea, agrega una linea a `docs/rewards/log.md`:
  `YYYY-MM-DD | RW-XX | que se hizo | decisiones | pendientes`.

## Skills relacionados (cargar segun la tarea)

| Skill | Cuando |
| --- | --- |
| `maat-rewards-tasks` | Ejecutar o especificar cualquier RW-XX |
| `maat-rewards-engine` | Eventos, motor, metricas, ranking por ciudad, backfill, stats |
| `maat-rewards-palettes` | Paletas, tokens, tema web/movil/tickets, pestana Marca |
| `maat-rewards-billing` | Stripe, entitlements, prueba Pro 14 dias por cuenta, limites por plan |
| `maat-rewards-catalog` | Catalogo de logros, arte, `rewards:publish`, contrato con plataforma futura |
| `maat-rewards-review` | Revisar PRs o tomar decisiones de arquitectura (rol de Claude) |

## Roadmap (detalle en `maat-rewards-tasks`)

- F0 Fundaciones: RW-00 descubrimiento, RW-01 instalacion, RW-02 rewards-core, RW-03 theme, RW-04 reglas
- F1 Motor: RW-05 eventos, RW-06 motor, RW-07 catalogo + publish, RW-08 backfill
- F2 Experiencia del dueno: RW-09 web, RW-10 movil
- F3 Planes y marca: RW-11 Stripe, RW-12 prueba Pro, RW-13 paletas, RW-14 perfil publico y tickets
- F4 Ranking y datos: RW-15 ranking por ciudad, RW-16 trofeos e imagen compartible, RW-17 rewardsStats

## Definicion de terminado (toda tarea)

- Typecheck sin errores, lint limpio, pruebas nuevas en verde (unitarias + emulador cuando aplique).
- Reglas de seguridad probadas en caso permitido y denegado.
- Sin secretos en codigo; config por variables de entorno.
- PR < ~400 lineas con: que, por que, como probar, capturas si hay UI.
- Linea agregada en `docs/rewards/log.md`.
