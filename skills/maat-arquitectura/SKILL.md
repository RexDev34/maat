---
name: maat-arquitectura
description: Arquitectura técnica de MAAT — stack, estructura del monorepo, organización de código web/móvil/backend, seguridad multi-tenant, offline, integraciones externas (WhatsApp/email/PDF/IA) y control de costos. Consulta esta skill SIEMPRE que vayas a crear estructura de carpetas, elegir librerías, configurar Firebase, escribir Cloud Functions, definir Security Rules o resolver dudas de rendimiento, escalabilidad o costo. Es la fuente de verdad de las convenciones técnicas.
---

# MAAT — Arquitectura

Backend confirmado: **Firebase**. La arquitectura maximiza reutilización web↔móvil, aislamiento multi-tenant y control de costos.

## Stack
- **Monorepo:** Turborepo + pnpm workspaces.
- **Web:** Next.js (App Router) + TypeScript. Contiene **panel Admin** y **storefront/marketplace público** (pueden ser dos áreas de la misma app o dos apps que comparten paquetes; decidir y anotar en `docs/DECISIONS.md`).
- **Móvil:** Expo (React Native) + TypeScript.
- **Backend:** Firebase → Auth, Firestore, Cloud Functions (2nd gen), Cloud Storage, Cloud Messaging (FCM), App Check.
- **IA:** API de Anthropic (Claude) invocada solo desde Cloud Functions.
- **Datos en cliente:** React Query + listeners de Firestore; persistencia offline para POS.
- **Mensajería:** WhatsApp Cloud API (o Twilio); email transaccional (Resend/SendGrid).
- **Búsqueda del marketplace:** extensión de búsqueda de Firestore o Typesense/Algolia (justificar por costo).

## Estructura del monorepo (propuesta base)
```
maat/
├── apps/
│   ├── web/                 # Next.js: admin + storefront público
│   └── mobile/              # Expo: app admin y/o cliente
├── packages/
│   ├── core/                # lógica de dominio pura (ventas, KPIs, stock) — sin UI, sin Firebase
│   ├── types/               # tipos/DTOs compartidos (Business, Product, Sale, ServiceOrder…)
│   ├── firebase/            # cliente Firebase + repos/queries tipadas
│   ├── ui-tokens/           # design tokens (color, tipografía, espaciado)
│   └── ui/                  # componentes compartidos donde aplique
├── functions/               # Cloud Functions (2nd gen)
│   ├── src/
│   │   ├── ai/              # chatbot + insights (única capa que llama a la API de IA)
│   │   ├── pdf/             # generación de notas de remisión / tickets
│   │   ├── messaging/       # WhatsApp + email + push
│   │   ├── aggregations/    # rollups de KPIs (triggers + programadas)
│   │   └── http/            # endpoints callable/https
├── firestore/
│   ├── firestore.rules
│   └── firestore.indexes.json
├── docs/                    # DECISIONS.md, DATA_MODEL.md, etc.
└── firebase.json / turbo.json / pnpm-workspace.yaml
```

**Regla de dependencias:** `core` y `types` no dependen de Firebase ni de UI. `firebase` depende de `types`. Las apps dependen de todo. Esto mantiene la lógica de negocio testeable y portable.

## Multi-tenancy (aislamiento por negocio)
- Todo dato operativo cuelga de `businesses/{businessId}/...`.
- La pertenencia se modela en `businesses/{businessId}/members/{userId}` con `role` y `permissions`.
- **Security Rules** autorizan según membresía y rol. Nunca confiar en el cliente.
- Las **Cloud Functions** revalidan pertenencia y permisos antes de cualquier escritura sensible.
- Habilitar **App Check** para bloquear clientes no legítimos.
- Detalle de colecciones y ejemplos de rules: skill `maat-modelo-datos`.

## Rendimiento y costo (Firestore/Storage)
- **KPIs por agregación, no por barrido.** Mantener documentos de rollup (`stats/daily`, `stats/monthly`, contadores de stock, top vendidos) actualizados por triggers de Functions al crear/editar ventas o productos. El dashboard lee agregados, no colecciones completas.
- **Paginar** siempre listas largas (inventario, ventas, conversaciones). Usar cursores.
- **Índices compuestos** declarados en `firestore.indexes.json`.
- **Media:** subir imágenes comprimidas (redimensionar en cliente o con extensión Resize Images), servir por CDN, usar `cacheControl`. **Preferir embeds de video de terceros** en lugar de alojar video (el egress es caro).
- **Idempotencia:** las escrituras que pueden reintentarse (ventas offline, notificaciones) usan IDs deterministas para no duplicar.

## Offline-first (POS)
- Activar persistencia offline de Firestore en el cliente del POS.
- Encolar ventas con ID local idempotente; sincronizar al reconectar; nunca perder ni duplicar una venta.
- Los totales/tickets se calculan localmente con la lógica de `packages/core` para que funcionen sin red.

## Integraciones externas (todas server-side)
- **IA (Claude):** solo desde `functions/src/ai`. Prompt del chatbot arma el contexto con datos del negocio + resultados de inventario. Ver skill `maat-ia`.
- **PDF:** `functions/src/pdf` genera notas de remisión y tickets; guarda en Storage y devuelve URL firmada.
- **WhatsApp/email/push:** `functions/src/messaging`. Disparados por cambios de estado de órdenes u otros eventos.
- Secretos vía variables de entorno/secret manager de Functions. Nunca en el repo ni en el cliente.

## Entornos y DX
- **Emuladores de Firebase** para desarrollo local (Auth, Firestore, Functions, Storage). Ningún dev toca producción.
- Tipado estricto (`strict: true`), ESLint + Prettier, CI que corre lint + typecheck + tests.
- Tests: unit de `packages/core`; reglas de Firestore con `@firebase/rules-unit-testing`; smoke de flujos críticos.
- Scripts de *seed* para crear un negocio demo con la plantilla de celulares.

## i18n
- Español por defecto; estructura de mensajes lista para inglés desde el inicio. No hardcodear textos en componentes.
