---
name: maat-rewards-catalog
description: Catalogo oficial de logros, niveles, trofeos y badges de MAAT y su arte SVG/PNG, publicado solo por el super-admin con rewards:publish; formato JSON, requisitos de arte, sanitizacion, Storage, estados visuales y contrato con la futura plataforma de control. Usar en RW-07, RW-09, RW-17 o al agregar o cambiar logros, arte o temporadas.
---

# MAAT Rewards - Catalogo y arte (super-admin)

Carga antes `maat-rewards-context`.

## Reglas

- Solo el super-admin crea o cambia logros, niveles, trofeos, badges, arte y temporadas.
- Los tenants NO crean logros ni suben arte. No existe UI para eso en MAAT.
- Hoy se publica desde el repo con `rewards:publish`. Despues, una plataforma de control aparte
  escribira las MISMAS colecciones con los MISMOS esquemas Zod de rewards-core. No inventes
  otro formato.

## Estructura en el repo

```
rewards-catalog/
  achievements/<key>.json
  art/<key>/<level>.svg|png        level = bronze|silver|gold|platinum|diamond
  palettes/seed.json               { "iconHex": "#1ABE91" }
  palettes/palettes.json           generado; el super-admin marca "approved"
  ranking.json                     pesos y minimos
```

## Formato de un logro

```json
{
  "key": "services-completed",
  "name": "Servicios entregados",
  "description": "Servicios concluidos y entregados a tus clientes",
  "category": "operacion",
  "metric": "services_completed",
  "aggregation": "count",
  "tiers": [
    { "level": "bronze",   "threshold": 25 },
    { "level": "silver",   "threshold": 100 },
    { "level": "gold",     "threshold": 500 },
    { "level": "platinum", "threshold": 2000 },
    { "level": "diamond",  "threshold": 10000 }
  ],
  "trophyLevels": ["platinum", "diamond"],
  "status": "active",
  "season": null
}
```

`ratio` agrega `denominatorMetric` y `minSamples`; `streak` usa metrica de dias; `rank` usa
`rankTargets: [10, 3, 1]`. `version` NO va en el JSON: la calcula `rewards:publish`.

## Catalogo inicial (13)

| key | metric / aggregation | Umbrales |
| --- | --- | --- |
| reviews-count | reviews_count / count | 10, 50, 200, 500, 1000 |
| rating-excellence | reviews_rating_sum / ratio sobre reviews_count >= 4.7 | minSamples 25, 50, 100 |
| services-completed | services_completed / count | 25, 100, 500, 2000, 10000 |
| on-time-delivery | on_time_deliveries / ratio sobre deliveries_total mensual | 0.90, 0.95, 0.99 |
| customers-unique | customers_unique / count | 50, 250, 1000, 5000 |
| customers-recurring | customers_recurring / count | 10, 100, 500 |
| products-sold | products_sold / count | 100, 1000, 10000 |
| inventory-active | products_in_stock / count (valor actual) | 50, 250, 1000 |
| no-stockouts | meses sin quiebre / streak mensual | 1, 3, 6 |
| city-ranking | rank mensual por nicho y ciudad | top 10, top 3, #1 |
| activity-streak | streak_days / streak | 7, 30, 100, 365 |
| modules-configured | modules_configured / count | 1, 3, todos |
| season-* | definido por temporada | definido por el super-admin |

Inventario premia volumen util y cero quiebres, nunca stock acumulado.

## Requisitos del arte

- SVG <= 200 KB, viewBox cuadrado; o PNG cuadrado >= 256x256 (ideal 1024).
- Un archivo por nivel. Los estados bloqueado y en progreso se derivan en UI (escala de grises,
  opacidad), no se suben archivos extra.
- Fondo transparente; el arte debe verse bien sobre fondos claros y oscuros.

## rewards:publish

```
pnpm rewards:publish --env staging            # dry-run: valida y muestra diff
pnpm rewards:publish --env production --apply # aplica
```

1. Valida JSON con Zod; falla con ruta y mensaje claros.
2. Verifica arte por cada nivel y requisitos de tamano.
3. SVG: sanitizar con DOMPurify (perfil svg, svgFilters) sobre jsdom + SVGO. Rechazar si tenia
   `<script>`, `on*=`, `<foreignObject>`, `href` externos o `url(` externo; no "arreglar en silencio".
4. PNG: re-codificar con sharp (sin metadatos) a WebP 64, 128, 256 px.
5. Diff vs Firestore: nuevo, cambio de umbral (version + 1), arte cambiado (por sha256), retirado.
6. `--apply`: Storage `rewards/official/{key}/{level}.{sha8}.{ext}` con
   `Cache-Control: public, max-age=31536000, immutable`; escribir `rewardAssets`,
   `achievementDefinitions`, `paletteCatalog` (solo approved) y `rankingConfig/current`.
7. Credenciales por `GOOGLE_APPLICATION_CREDENTIALS`; nunca en el repo.

Retirar un logro = `status: retired`: deja de evaluarse y de mostrarse como bloqueado,
pero los ya ganados siguen visibles.

## UI de logros (RW-09/RW-10)

- Ganado: arte a color; al desbloquear, animacion breve una sola vez.
- En progreso: arte en gris + barra + "te faltan N".
- Bloqueado: silueta gris al 40%, nombre visible, umbral del primer nivel.
- Siempre `<img>`/next/image o `Image` de Expo con alt "Nombre - Nivel". Nunca SVG inline.

## Contrato para la plataforma de control (futura)

- Escribe: achievementDefinitions, rewardAssets, paletteCatalog, rankingConfig (mismos esquemas).
- Lee: rewardsStats/{yyyyMMdd} (RW-17), leaderboards.
- Autenticacion: custom claim `role: superadmin` en el mismo proyecto Firebase.
- Cualquier cambio de esquema se hace en rewards-core y se versiona; nunca romper compatibilidad.
