# Especificacion de tareas RW-00 a RW-17

Rutas logicas. `@platform` = `apps/web` + `functions/` de este monorepo, `@mobile` = `apps/mobile` (Expo).
Las rutas reales estan en `docs/rewards/discovery.md`. Tenant = `businesses/{bid}`; cuenta = `users/{uid}`.
Estado: RW-00, RW-02, RW-03, RW-11 y RW-12 quedaron cubiertos por `feature/planes-entitlements` (ver docs/rewards/log.md).
Las rutas exactas las fija `docs/rewards/discovery.md` (RW-00).

---

## FASE 0 - Fundaciones

### RW-00 - Descubrimiento de los repos
Skill tematico: ninguno (solo context)
Depende de: -
Repo(s): ambos (solo lectura, salvo el archivo de salida)
Objetivo: documentar la realidad del codigo para que todas las tareas usen rutas y patrones reales.
Archivos permitidos: `@platform/docs/rewards/discovery.md`
Salidas: `discovery.md` con estas secciones:
- Estructura: frameworks y versiones (Next.js, Expo, React Native, Firebase SDK, Node de functions),
  gestor de paquetes, si hay monorepo/workspaces, ubicacion de `functions/`, de reglas y de pruebas.
- Como compartir codigo con movil: opciones viables (workspace, paquete privado, copia generada
  verificada en CI) y recomendacion.
- Icono: ruta del archivo del icono (web y movil). El color oficial ya es `#1ABE91`; verificar que
  coincide con el archivo y reportar cualquier diferencia. Si hay tema actual, listar sus colores.
- Auth y roles: como se identifica al dueno vs empleado, custom claims existentes, si existe
  `role: superadmin`.
- Flujos de negocio: archivos/funciones donde se concluye un servicio, se entrega una orden,
  se cobra una venta POS o marketplace, se crea un cliente, se ajusta inventario, se crea una
  resena. Indicar coleccion y campo de estado de cada uno.
- Datos del tenant: donde viven nicho y ciudad (o que falta para tenerlos).
- Stripe: SDK instalado, webhooks existentes, como se guarda el plan hoy, IDs de productos si estan en config.
- Notificaciones: sistema actual de notificaciones in-app y push (FCM/Expo).
- Riesgos detectados y preguntas para el humano.
Criterios de aceptacion:
- [ ] Cada afirmacion cita la ruta de archivo donde se verifico.
- [ ] Confirmado si el archivo del icono usa `#1ABE91` (o reportada la diferencia).
- [ ] No se modifico ningun otro archivo.

### RW-01 - Instalacion de skills y bitacora
Depende de: RW-00
Repo(s): ambos
Objetivo: dejar los skills disponibles para Agy y Claude y crear la bitacora.
Archivos permitidos: `.agent/skills/maat-rewards-*/**`, `.claude/skills/maat-rewards-*/**`,
`docs/rewards/log.md`, `AGENTS.md`/`CLAUDE.md` (solo agregar una seccion corta que apunte a los skills).
Criterios de aceptacion:
- [ ] Los 7 skills estan en ambas rutas en ambos repos (o en el repo raiz si es monorepo).
- [ ] `docs/rewards/log.md` existe con encabezado y la linea de RW-00 y RW-01.
- [ ] `AGENTS.md` y `CLAUDE.md` indican: "Para recompensas, carga maat-rewards-context primero".

### RW-02 - Paquete rewards-core
Skill tematico: maat-rewards-engine
Depende de: RW-00
Objetivo: logica pura y tipada de recompensas, sin dependencias de Firebase.
Archivos permitidos: `@platform/packages/rewards-core/**` (o la ruta acordada en discovery)
Salidas:
- `schemas.ts`: Zod para AchievementDefinition, Tier, RewardAsset, PaletteCatalogEntry,
  RankingConfig, AchievementProgress, DomainEvent, Entitlements, Showcase, Branding.
- `metrics.ts`: tabla tipada `eventType -> [{metricKey, delta}]` (ver engine skill).
- `evaluate.ts`: `evaluate(def, value, progress) -> {newTiers: Level[], progress}` para count, ratio, streak.
- `ranking.ts`: `bayesianRating(avg, n, priorMean, priorWeight)` y `score(breakdown, weights)`.
- `entitlements.ts`: `parseEntitlements(metadata) -> Entitlements` con defaults seguros (los de Free).
- `index.ts` exportando todo.
Criterios de aceptacion:
- [ ] Cobertura >= 90% en evaluate, ranking y entitlements.
- [ ] Un salto de valor que cruza varios umbrales devuelve todos los niveles nuevos en orden.
- [ ] Nunca devuelve niveles ya desbloqueados.
- [ ] `parseEntitlements` con metadata vacia o invalida devuelve Free.
Pruebas obligatorias: umbral exacto, salto multiple, valor que baja (no revoca), ratio con minimo
de muestras no alcanzado, streak que se rompe y reinicia, bayesiano 3x5.0 < 300x4.8.

### RW-03 - Paquete theme y generador de paletas
Skill tematico: maat-rewards-palettes
Depende de: RW-00
Archivos permitidos: `@platform/packages/theme/**`
Salidas:
- `oklch.ts` (conversion hex <-> OKLCH, gamut clamp), `contrast.ts` (WCAG 2.x),
  `generate.ts` (recetas -> paletas light/dark), `tokens.ts` (contrato de tokens),
  `toCssVars.ts`, `toNativeTheme.ts`.
- `scripts/generate-palettes.ts`: lee `rewards-catalog/palettes/seed.json`, escribe
  `palettes.json` y `palettes-preview.html`.
- Puedes portar a TS el script de referencia `generate_palettes.mjs` del skill de paletas.
Criterios de aceptacion:
- [ ] Todas las paletas generadas pasan AA en los pares definidos en el skill.
- [ ] Los tokens neutros y de estado son identicos en todas las paletas.
- [ ] Una paleta que no pasa AA tras el ajuste automatico se marca `status: rejected` con motivo.
Pruebas: conversion ida y vuelta con error < 1/255, contraste de pares conocidos (#000/#fff = 21),
cada receta produce hue dentro de +-40 grados del semilla (excepto `accent` complementario).

### RW-04 - Reglas de Firestore y Storage
Skill tematico: maat-rewards-engine
Depende de: RW-02
Archivos permitidos: archivos de reglas y su suite de pruebas con el emulador.
Criterios de aceptacion (cada uno con prueba permitido/denegado):
- [ ] Cliente no puede escribir: domainEvents, rewardLedger, metrics, achievements, leaderboards,
      publicProfiles, rewardsStats, ni los campos de plan de `businesses/{bid}` ni `users/{uid}.trialUsed`.
- [ ] Catalogo solo escribible con claim `role == 'superadmin'`; lectura para autenticados.
- [ ] Dueno de T lee achievements/metrics de T; empleado de T NO; dueno de otro tenant NO.
- [ ] Dueno escribe `settings/branding.paletteId` solo si la paleta existe, esta `approved` y su
      `minPlan` <= `entitlements.rewards_palette_tier`.
- [ ] Dueno escribe `settings/showcase.featured` solo con largo <= `rewards_featured_badges` y
      con defIds que tenga desbloqueados.
- [ ] `publicProfiles` y `leaderboards` legibles por cualquiera (son publicos).
- [ ] Storage: `rewards/official/**` lectura publica, escritura solo superadmin/Admin SDK.

---

## FASE 1 - Motor

### RW-05 - Eventos de dominio
Skill tematico: maat-rewards-engine
Depende de: RW-02, RW-04
Objetivo: los flujos que ya existen emiten eventos en `businesses/{bid}/domainEvents`.
Archivos permitidos: las funciones/servicios identificados en discovery que cierran servicios,
entregan ordenes, cobran ventas, crean clientes, ajustan inventario, crean resenas, cancelan
ordenes y marcan modulos configurados; mas un helper `emitDomainEvent`.
Criterios de aceptacion:
- [ ] `eventId` deterministico (`{type}:{sourceId}:{version}`), para que reintentos no dupliquen.
- [ ] Evento escrito en la misma transaccion/batch que el cambio de estado original cuando sea posible.
- [ ] Payload minimo validado con Zod; sin datos personales del cliente final.
- [ ] Ningun flujo existente cambia de comportamiento (pruebas existentes en verde).

### RW-06 - Motor de logros
Skill tematico: maat-rewards-engine
Depende de: RW-05
Archivos permitidos: `functions/src/rewards/engine.ts`, `triggers.ts`, `notify.ts`, pruebas.
Criterios de aceptacion:
- [ ] Trigger onCreate de domainEvents; transaccion con rewardLedger; incrementa `metrics/{key}`
      y `metrics/{key}_{yyyyMM}`; evalua solo definiciones activas que usan esas metricas.
- [ ] Desbloqueos guardan `{level, at, defVersion}`; crea notificacion in-app y push SOLO al dueno.
- [ ] `order.cancelled` resta metricas, no revoca.
- [ ] Recalcula `publicProfiles/{t}` si cambian badges elegibles.
- [ ] Logs estructurados: tenantId, eventId, metricas, desbloqueos, ms.
Pruebas (emulador): evento x3 cuenta 1; 24->25 desbloquea Bronce con 1 notificacion;
0->120 desbloquea Bronce y Plata; cancelacion conserva logro; tenant A no toca a B;
empleado no recibe notificacion.

### RW-07 - Catalogo inicial y rewards:publish
Skill tematico: maat-rewards-catalog
Depende de: RW-02, RW-04
Archivos permitidos: `rewards-catalog/**`, `scripts/rewards/publish.ts`, script en package.json.
Criterios de aceptacion:
- [ ] Las 13 definiciones del catalogo inicial (ver catalog skill) como JSON validos.
- [ ] Arte provisional SVG por nivel (formas simples con el color del nivel), reemplazable.
- [ ] `rewards:publish` por defecto en dry-run con diff; `--apply` sube y escribe; `--env` elige proyecto.
- [ ] Rechaza: JSON invalido, nivel sin arte, SVG con script/handlers/href externos, PNG no cuadrado o < 256 px.
- [ ] Cambiar umbrales incrementa `version`.

### RW-08 - Backfill
Skill tematico: maat-rewards-engine
Depende de: RW-06, RW-07
Archivos permitidos: `scripts/rewards/backfill.ts`.
Criterios de aceptacion:
- [ ] Recalcula metricas desde el historial por tenant, en lotes, reanudable (checkpoint).
- [ ] Desbloquea niveles con `at` = fecha del evento que cruzo el umbral; NO envia push masivo
      (una sola notificacion resumen por tenant: "Ya ganaste N logros").
- [ ] `--dry-run` reporta por tenant que se desbloquearia.

---

## FASE 2 - Experiencia del dueno

### RW-09 - Web: Resumen, Vitrina, widget
Skill tematico: maat-rewards-catalog (para estados del arte)
Depende de: RW-06
Criterios de aceptacion:
- [ ] Item "Recompensas" solo visible para el dueno; ruta protegida en servidor.
- [ ] Resumen: proximo logro mas cercano (% y faltante), ultimos 5 desbloqueos, posicion en ranking
      (si RW-15 no existe aun, placeholder "Ranking disponible pronto").
- [ ] Vitrina: por categoria; estados ganado / en progreso (barra) / bloqueado (silueta gris).
- [ ] Widget en el dashboard principal con la barra del proximo logro.
- [ ] Celebracion una sola vez por desbloqueo (marcar `seenAt`), con boton Compartir (deshabilitado hasta RW-16).
- [ ] Arte con `<img>`/next/image, nunca SVG inline. Accesible (alt con nombre y nivel).

### RW-10 - Movil: Resumen, Vitrina, push
Depende de: RW-06
Criterios de aceptacion:
- [ ] Pantallas Resumen y Vitrina equivalentes a web, solo para el dueno.
- [ ] Push agrupado: varios desbloqueos en 10 minutos -> una notificacion.
- [ ] Tocar la push abre el logro.

---

## FASE 3 - Planes y marca

### RW-11 - Stripe y entitlements (HECHO en feature/planes-entitlements)
Skill tematico: billing
Resultado: webhook unico `apps/web/src/app/api/webhooks/stripe/route.ts`, checkout `/api/billing/checkout`,
portal `/api/billing/portal`, mapeo `price_id -> planId/addOnId` por variables de entorno, `effectiveLimits`
recalculado en cada evento, job diario `plansDailyMaintenance`. Ya no se usa metadata de Product.

### RW-12 - Prueba Pro de 14 dias (HECHO en feature/planes-entitlements)
Skill tematico: billing
Resultado: `POST /api/billing/trial`, una prueba por cuenta con `users/{uid}.trialUsed`, banner con dias
restantes en `usePlan().trial`, avisos dia 10 y 13 por el job diario. UI del modal: tarea de Agy.

### RW-13 - Paletas y pestana Marca
Skill tematico: maat-rewards-palettes
Depende de: RW-03, RW-07, RW-11
Criterios de aceptacion:
- [ ] `seed.json` con `#1ABE91`; `palettes.json` desde `maat-rewards-palettes/assets/` (o regenerado); preview HTML.
- [ ] `rewards:publish` publica solo paletas `approved` a `paletteCatalog`.
- [ ] Pestana Marca: grid de paletas con vista previa; las de plan superior con candado y CTA de mejora.
- [ ] Tema aplicado: CSS variables en web (layout del dueno y perfil publico), tema RN en movil, tickets.
- [ ] Degradacion por plan aplica "original" y conserva `lastAllowedPaletteId`/eleccion.

### RW-14 - Perfil publico y tickets
Skill tematico: maat-rewards-billing
Depende de: RW-06, RW-11
Criterios de aceptacion:
- [ ] Pestana Perfil publico: elegir y ordenar badges ganados hasta el cupo; vista previa de ficha y ticket.
- [ ] `publicProfiles/{t}` recalculado por servidor al cambiar showcase, entitlements o desbloqueos.
- [ ] Marketplace muestra badges destacados (SSR/cache) y trofeo de ranking si `rewards_ranking_trophy`.
- [ ] Tickets muestran los primeros `rewards_ticket_badges` badges.

---

## FASE 4 - Ranking y datos

### RW-15 - Ranking por ciudad
Skill tematico: maat-rewards-engine
Depende de: RW-06
Criterios de aceptacion:
- [ ] Job cada hora: por nicho+ciudad lee buckets mensuales, calcula score con `rankingConfig`,
      escribe top 50 en `leaderboards/{niche}_{citySlug}_{yyyyMM}` y `_all`.
- [ ] Minimos de elegibilidad y minimo de 5 negocios elegibles por ciudad; si no, no publica.
- [ ] Tope diario de eventos que suman al ranking y cuarentena de picos > 10x el promedio de 30 dias.
- [ ] Pestana Ranking en web y movil; fuera del top 50 muestra rango aproximado.
- [ ] Al cerrar el mes, desbloquea logros de ranking (Top 10, Top 3, #1).

### RW-16 - Trofeos de ranking e imagen compartible
Depende de: RW-15
Criterios de aceptacion:
- [ ] Imagen 1080x1080 y 1200x630 generada en servidor (logro, nivel, negocio, ciudad, mes).
- [ ] Marca MAAT visible salvo `rewards_share_unbranded`.
- [ ] Boton Compartir habilitado en web y movil.

### RW-17 - rewardsStats para la plataforma de control
Skill tematico: maat-rewards-catalog
Depende de: RW-06, RW-15
Criterios de aceptacion:
- [ ] Job diario escribe `rewardsStats/{yyyyMMdd}`: desbloqueos por logro y nivel, tenants activos
      en el modulo, distribucion por plan, aceptacion y conversion de la prueba, ciudades con ranking.
- [ ] Esquema Zod publicado en rewards-core (contrato para la plataforma futura).
- [ ] Ningun dato personal; solo agregados.
