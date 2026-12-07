# Bitacora de Recompensas MAAT

fecha | tarea | que se hizo | decisiones | pendientes
--- | --- | --- | --- | ---
2026-12-06 | RW-00 | discovery.md con rutas reales del monorepo | tenant=businesses/{bid}, cuenta=users/{uid}, movil=apps/mobile (Expo) | normalizar ciudad/estado para RW-15
2026-12-06 | RW-02/RW-03 | rewards-core y theme reconstruidos (fuentes borradas); tsconfig de theme corregido | DEFAULT_FREE y minPlan de paletas salen de @maat/plans | -
2026-12-06 | RW-11/RW-12 | Planes, limites, Stripe y prueba Pro implementados (feature/planes-entitlements) | ver docs/planes/decisiones.md | UI final de planes: Agy
2026-12-06 | PLANES | Fases 1-5 de planes (feature/planes-entitlements): @maat/plans, reglas, functions, Stripe, UI web/movil, migracion | Claude orquesta funcionalidad; Agy UI/UX | crear precios en Stripe, secretos de App Hosting, migracion en prod, UI final (Agy)
2026-12-07 | PLANES | Precios nuevos en Stripe sandbox, viejos archivados; web lee precios de Stripe; limite de establecimientos validado en onboarding, /api/branches y reglas; onboarding pasa por servidor | ver docs/planes/decisiones.md | precios live, webhook de produccion
2026-12-07 | PLANES | E2E Stripe sandbox completo (checkout, upgrade, downgrade, corte, pago fallido, gracia, cancelacion, idempotencia) | corregidos bucle de trigger y reinicio de gracia | borrar datos de prueba del sandbox cuando se quiera
2026-12-07 | PLANES | Preparacion de produccion: indices fusionados, migracion CLI reparada con vista previa, trigger de Storage en us-east1, sin reintentos, guardas para negocios sin migrar, huecos de limites cerrados, dry-run de despliegue OK | web antes que reglas | decidir modo Stripe y web en Free; desplegar
2026-12-07 | PLANES | Publicados indices y funciones en maat-business-platform (38 actualizadas, 15 nuevas) | web abierta para Free | ensayo y migracion, webhook, web, reglas; politica de limpieza us-east1
2026-12-07 | PLANES | Migracion aplicada en produccion (1 negocio, prueba Pro, 0 en solo lectura) | - | webhook, web, reglas
2026-12-07 | PLANES | Produccion en modo prueba: webhook, web y reglas publicados y verificados | webhook ignora negocios inexistentes | prueba manual, rotar clave sk_test, modo live, UI Agy, push/PR
