---
name: maat-rewards-palettes
description: Paletas de color curadas de MAAT derivadas del color del icono (OKLCH), contrato de tokens, validacion de contraste WCAG AA, aprobacion del super-admin, catalogo paletteCatalog, pestana Marca y aplicacion del tema en web, movil, perfil publico y tickets. Usar en RW-03, RW-13 o al tocar temas, colores o branding.
---

# MAAT Rewards - Paletas curadas

Carga antes `maat-rewards-context`.

## Decision

El dueno del negocio NO elige colores. Elige una paleta entre las aprobadas por el super-admin
y permitidas por su plan. Todas salen del hex del icono de MAAT para que nada se vea disparejo.
No construyas selector de color, input hex ni "paleta personalizada".

## Como se generan

Script de referencia funcional: `scripts/generate_palettes.mjs` (sin dependencias).

```
node scripts/generate_palettes.mjs --seed "#1ABE91" --out rewards-catalog/palettes
# -> palettes.json + palettes-preview.html ; exit 2 si alguna paleta queda rechazada
```

1. Semilla = color del icono de MAAT **`#1ABE91`** (OKLCH L 0.714, C 0.141, H 167.6), guardado en
   `rewards-catalog/palettes/seed.json`. RW-00 solo verifica que coincida con el archivo del icono.
2. Se convierte a OKLCH. Cada receta mueve tono, croma y luminosidad CERCA de la semilla:
   tono primario +-18 grados (max 40), croma 45%-110%, luminosidad +-0.06.
   El acento puede ser complementario solo con croma <= 0.6.
3. Rampas de 11 tonos (50-950) por color, con croma reducido en extremos y recorte de gamut sRGB
   que conserva tono y luminosidad.
4. **Base compartida identica en todas las paletas**: neutros tenidos con el tono del icono a
   croma casi cero, y estados (success, warning, danger) fijos. Esto da la consistencia.
5. Modo claro y oscuro por paleta.
6. Ajuste automatico de luminosidad para cumplir contraste; si aun falla -> `status: rejected` con motivo.
7. El super-admin revisa `palettes-preview.html` y cambia a `"approved"` las que acepta.
   `rewards:publish` solo sube paletas `approved` a `paletteCatalog`.

## Recetas por defecto

| id | Nombre | Plan minimo | Receta |
| --- | --- | --- | --- |
| original | Original | free | tono y croma del icono |
| suave | Suave | starter | croma 70%, mas clara |
| profunda | Profunda | starter | mas oscura |
| analoga-calida | Analoga calida | pro | tono +18 |
| analoga-fria | Analoga fria | pro | tono -18 |
| niebla | Niebla | pro | croma 60%, secundario muy sobrio |
| contraste | Contraste | pro | croma 110% |
| duotono | Duotono | pro | secundario a +36 con croma completo |
| acento-complementario | Acento complementario | pro | acento a 180 con croma 55% |
| medianoche | Medianoche | pro | pensada para modo oscuro por defecto |
| ejecutiva | Ejecutiva | pro | casi neutra |
| temporada | Temporada | pro | variacion temporal (draft hasta que el super-admin la active) |

`minPlan` sigue la tabla de planes: Free 1 paleta (Original), Starter 3 (Original, Suave, Profunda),
Pro y Enterprise todas. Fuente: `packages/theme/src/generate.ts` (`DEFAULT_RECIPES`).
El plan minimo de cada paleta se compara contra `getRewardsEntitlements(planId).rewards_palette_tier` (`@maat/plans`)
(orden: free < starter < pro < enterprise). Puedes mover paletas de plan editando `minPlan` y publicando.

## Paletas ya generadas con #1ABE91

`assets/palettes.json` (12 paletas, todas pasan AA en claro y oscuro, estado `pending_review`) y
`assets/palettes-preview.html`. Copialos a `rewards-catalog/palettes/` en RW-13; el super-admin
marca `approved` las que acepte.

| id | primary claro | secondary claro | accent claro | primary oscuro |
| --- | --- | --- | --- | --- |
| original | `#008262` | `#008076` | `#0098A3` | `#32BB91` |
| suave | `#318D6F` | `#408980` | `#3B9AA3` | `#70C1A2` |
| profunda | `#006F52` | `#296E3C` | `#008683` | `#08A87F` |
| analoga-calida | `#008076` | `#007E87` | `#459B5B` | `#00BAAD` |
| analoga-fria | `#18843E` | `#587B36` | `#009B8F` | `#5FB874` |
| niebla | `#337D64` | `#5F7C70` | `#519B93` | `#75B89E` |
| contraste | `#007C5D` | `#007780` | `#61912D` | `#00B68A` |
| duotono | `#008262` | `#007E87` | `#0098A3` | `#32BB91` |
| acento-complementario | `#008262` | `#008076` | `#A9738F` | `#32BB91` |
| medianoche | `#007A4E` | `#00766F` | `#008E9C` | `#4CAE7E` |
| ejecutiva | `#3C6F5C` | `#596761` | `#51867F` | `#71A18E` |
| temporada | `#007F82` | `#007B98` | `#4A9A58` | `#00B8BC` |

Nota: el icono `#1ABE91` es claro (L 0.71); con texto blanco no llega a 4.5:1, por eso el
primario en modo claro es un tono mas profundo (`#008262`) y en modo oscuro uno muy cercano al icono
(`#32BB91`). Usa el icono tal cual en marca, ilustraciones y acentos, no como fondo de texto blanco.
El verde de `success` es cercano a la marca: los estados siempre llevan icono y texto, no solo color.

## Contrato de tokens (lo unico que consumen las apps)

Comunes (iguales en todas): `background, surface, surfaceVariant, border, text, textMuted, success, warning, danger`.
Por paleta: `primary, primaryHover, onPrimary, primaryContainer, onPrimaryContainer, secondary,
secondaryHover, onSecondary, accent, onAccent`.
Fijos fuera de paletas: radios, tipografia, espaciado (del design system actual).

Pares que DEBEN cumplir (validados por el script y por pruebas):
onPrimary/primary 4.5, primary/background 3, primary/surface 3, onPrimaryContainer/primaryContainer 4.5,
secondary/background 3, onSecondary/secondary 4.5, accent/background 3, text/background 4.5,
text/surface 4.5, textMuted/surface 4.5, textMuted/background 4.5.

## Esquema en Firestore

```
paletteCatalog/{paletteId}
  name, minPlan, defaultMode, status: approved|retired, version,
  light: {token: hex}, dark: {token: hex}, publishedAt
tenants/{t}/settings/branding
  paletteId            // eleccion del dueno (validada por reglas)
  mode: light|dark|system
```

`effectivePaletteId` = paletteId si sigue permitida por el plan, si no `original`.
Se calcula en cliente y servidor con la misma funcion de rewards-core; nunca se borra `paletteId`.

## Aplicacion del tema

- Web: el layout del dueno y su perfil publico inyectan CSS variables (`--maat-primary`, ...)
  desde `toCssVars(tokens)`. SSR para el perfil publico (sin parpadeo).
- Movil: `toNativeTheme(tokens)` en el ThemeProvider; cache local para arranque sin red.
- Tickets: usar `primary` y `text` solamente (impresion termica puede ser monocroma: degradar a negro).
- Panel interno de MAAT (navegacion global, marca MAAT) NO cambia con la paleta del negocio.

## Pestana Marca (RW-13)

Grid de tarjetas con vista previa real (boton, chip de logro, barra de progreso) en claro y oscuro.
Paletas de plan superior: visibles con candado y "Disponible en Pro". Al elegir: vista previa en vivo,
luego "Aplicar". Sin inputs de color.
