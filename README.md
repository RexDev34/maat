# MAAT

Plataforma SaaS multi-tenant de administración de negocios, adaptable a cualquier nicho (primer nicho: celulares), con panel web y apps móviles.

- **Alcance y fases:** [`PROMPT_MAESTRO_MAAT.md`](PROMPT_MAESTRO_MAAT.md)
- **Convenciones técnicas:** [`skills/`](skills/README.md)
- **Decisiones de arquitectura:** [`docs/DECISIONS.md`](docs/DECISIONS.md)
- **Modelo de datos:** [`docs/DATA_MODEL.md`](docs/DATA_MODEL.md)

## Estructura del monorepo

```
apps/
  web/        Next.js (App Router) — panel Admin + storefront/marketplace público
  mobile/     Expo (React Native) — app única con cambio de rol Admin/Cliente
packages/
  types/      Tipos de dominio compartidos (sin Firebase, sin UI)
  core/       Lógica de dominio pura (dinero, ventas, stock) — testeada con vitest
  firebase/   Cliente Firebase tipado (Auth/Firestore/Storage) + seeds
  ui-tokens/  Design tokens compartidos web↔móvil
functions/    Cloud Functions (2nd gen): ai/, pdf/, messaging/, aggregations/, http/
firestore/    firestore.rules, firestore.indexes.json, storage.rules
docs/         DECISIONS.md, DATA_MODEL.md
```

## Requisitos

- Node.js ≥ 20, pnpm ≥ 9
- Firebase CLI (`npm i -g firebase-tools`) — usado solo para los emuladores locales

## Arranque local (todo contra emuladores, sin proyecto Firebase real)

```bash
pnpm install

# Terminal 1 — emuladores de Firebase (Auth, Firestore, Functions, Storage)
pnpm emulators

# Terminal 2 — sembrar datos base (businessType "celulares")
pnpm seed

# Terminal 3 — web (panel Admin + marketplace)
pnpm --filter @maat/web dev
```

Abre `http://localhost:3000`, crea una cuenta y da de alta un negocio desde `/onboarding`. La UI de emuladores vive en `http://localhost:4000`.

`apps/web` necesita un `.env.local` (copia `apps/web/.env.example`) — los valores de ejemplo funcionan tal cual porque el proyecto de desarrollo corre en **modo demo** (`demo-maat`, ver `docs/DECISIONS.md`).

### Móvil

```bash
pnpm --filter @maat/mobile dev
```

Scaffold de navegación (Fase 0); el flujo de Auth contra Firebase se conecta en el siguiente incremento.

## Tests y calidad

```bash
pnpm --filter @maat/core test   # unit tests de la lógica de dominio compartida
pnpm typecheck                  # TypeScript estricto en todo el monorepo
pnpm test:rules                 # Security Rules, con su propio emulador de Firestore (arranca y apaga solo)
```

Si ya tienes `pnpm emulators` corriendo en otra terminal, usa en su lugar
`pnpm --filter @maat/firebase run test:rules` (reutiliza ese emulador en vez de
intentar levantar uno nuevo en el mismo puerto).
