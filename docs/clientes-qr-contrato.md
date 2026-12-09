# Clientes por QR — contrato para Maat-Mobile (Flutter)

Fuente de verdad del contrato: `packages/client-qr/src/contract.ts`. Región de las funciones: `us-central1`.
Todo (excepto `ensureMyClientQr` y `unlinkBusiness`) está detrás del flag `clientQrEnabled`; apagado responde
`failed-precondition` con `details.code = "FEATURE_DISABLED"`.

## Códigos QR

| Tipo | URL del QR | Token | Quién lo genera |
|---|---|---|---|
| Cliente | `{APP_URL}/c/{token}` | ≥128 bits base64url (22 chars) + código corto de 8 caracteres (`23456789ABCDEFGHJKMNPQRSTUVWXYZ`) | servidor, al crear la cuenta en Maat-Mobile |
| Ticket | `{APP_URL}/t/{token}` | 128 bits, generado en el dispositivo al vender | caja (web) |
| Sucursal | `{APP_URL}/b/{token}` | 128 bits | servidor, al crear la sucursal |

Para leer un QR, usar la misma lógica que `parseQrValue` (acepta la URL completa o el token suelto). Escanear con la
cámara normal abre una página mínima "Abre este ticket en la app MAAT" sin datos.

## Funciones (callables, nombre = `clientQr-<fn>`)

| Función | Quién | Entrada | Salida |
|---|---|---|---|
| `ensureMyClientQr` | cuenta autenticada | `{}` | `{token, shortCode}` (idempotente; llamarla al registrarse y como respaldo si falta) |
| `previewClientByQr` | personal del negocio | `{businessId, token \| shortCode}` | `{displayName, photoURL, phoneMasked, alreadyClient, customerId}` |
| `addClientByQr` | personal del negocio | igual | `{customerId, customerName, status: created \| linked \| existing}` |
| `unlinkBusiness` | el cliente | `{tenantId}` | `{unlinkedCustomers}` |
| `getTicket` | cualquier cuenta | `{token}` | `{available:false}` · `{available:true, kind:'staff', businessId, saleId}` · `{available:true, kind:'customer', ticket:{…}}` |
| `resolveBranchQr` | cualquier cuenta | `{token}` | `{businessId, name, slug \| null}` (si no hay app, abrir `/store/{slug}`) |

### Errores (`error.code` de Firebase + `details.code`)

| Situación | code | details.code |
|---|---|---|
| Código inexistente o mal formado | `not-found` | — (mensaje "Código no válido") |
| Límite de clientes del plan | `resource-exhausted` | `PLAN_LIMIT_REACHED` |
| 5 códigos cortos inválidos seguidos (bloqueo 15 min) | `resource-exhausted` | `QR_LOCKED` |
| Más de 30 consultas por minuto | `resource-exhausted` | — |
| Sucursal en exceso del plan (solo lectura) | `failed-precondition` | `BRANCH_OVER_LIMIT` |
| Flag apagado | `failed-precondition` | `FEATURE_DISABLED` |

`getTicket` nunca distingue entre "no existe" y "no es tuyo": ambos dan `{available:false}`. La nota del cliente
caduca a los 30 días (`expiresAt`); el personal puede abrir la venta siempre (solo de su negocio).

## Datos en Firestore

| Ruta | Contenido | Acceso |
|---|---|---|
| `users/{uid}/clientQr/current` | `{token, shortCode}` | dueño lee; nadie escribe |
| `users/{uid}/clientSettings/sharing` | `{sharePhone (def. true), shareEmail (def. false)}` | dueño lee/escribe |
| `users/{uid}/purchases/{bid}_{saleId}` | resumen + nota (sin costos), `noteExpiresAt`, `noteRetiredAt`, `status` | dueño lee |
| `users/{uid}/businessLinks/{tenantId}` | `{businessName, branches:{bid:customerId}}` | dueño lee |
| `users/{uid}/notifications/*` | "{Negocio} te agregó como cliente" (solo en la app, sin push) | dueño |
| `clientQrTokens`, `clientQrShortCodes`, `branchQrTokens`, `ticketQrTokens` | índices | cerrados a clientes |
| `businesses/{bid}/qr/current` | `{token}` de la sucursal | miembros leen |
| `businesses/{bid}/customers/*` | `linkedUserId`, `source:'qr'`, `linkedAt`, `unlinkedAt` | solo servidor |
| `businesses/{bid}/sales/*` | `ticketToken`, `pendingClientQrToken`, `clientQrStatus` | solo al crear |

## Operación

- **Backfill** (idempotente, no modifica negocio): `pnpm --filter functions build`, luego
  `node functions/scripts/backfill-client-qr.mjs --dry-run` y después sin `--dry-run`. Opciones: `--only businesses|users`,
  `--include-business-users`. Por defecto omite usuarios con negocio.
- **Flag**: Remote Config `clientQrEnabled` (servidor, caché 60 s) o variable `CLIENT_QR_ENABLED=true|false` (emulador).
  Web: `NEXT_PUBLIC_CLIENT_QR_ENABLED=true` en el build.
- **Función programada** `clientQr-dailyRetention` (04:00 America/Mexico_City): retira notas vencidas, nunca toca ventas.
  Probarla en emulador con `retention.runRetention({now})` (ver `functions/test/clientQrSales.emulator.test.mjs`).
- **Pruebas**: `firebase emulators:exec --only firestore --project demo-maat "node --test functions/test/*.emulator.test.mjs"`
  (requiere JDK 21+) y `pnpm --filter @maat/rules-tests test`.

## Riesgos y pendientes

- Maat-Mobile tiene su propia carpeta `functions`: desplegarla desde ahí podría pisar estas funciones. Desplegar siempre desde este repo.
- Orden de despliegue antes de encender el flag: funciones, reglas e índice (`purchases.noteExpiresAt`), luego backfill, luego flag.
- Textos solo en español; falta el inglés.
