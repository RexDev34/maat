# PROMPT PARA CLAUDE (Claude Code) — Implementar planes, límites y suscripciones de MAAT

<contexto>
MAAT es una plataforma SaaS de administración de negocios: POS, inventario, CRM con fiado, órdenes de servicio, dashboards KPI, marketplace público, motor de decisiones con IA y un módulo de logros/trofeos. Su público va desde vendedores ambulantes hasta negocios establecidos en local, plaza o edificio, y cadenas.

Stack: monorepo con web en Next.js y móvil en Expo/React Native; backend en Firebase (Firestore, Cloud Functions, Auth, Storage); cobros con Stripe (cuenta "Maat Platform"). Color de marca: #1ABE91.

Otro agente (Agy) también trabaja en este repo. Respeta las convenciones que ya existan y no reescribas código fuera del alcance de esta tarea.
</contexto>

<tarea>
Implementa el sistema de planes Free, Starter, Pro y Enterprise: entitlements por plan, validación de límites en servidor, integración con Stripe (suscripciones y add-ons), prueba gratis de Pro y la interfaz de planes y avisos en web y móvil, según la especificación de abajo.
</tarea>

<forma_de_trabajar>
1. Empieza en modo plan. Explora el repo y antes de editar nada entrégame:
   - Mapa del monorepo (apps, paquetes compartidos, functions).
   - Dónde están hoy el modelo de tenant/negocio, usuarios, sucursales, productos, clientes, órdenes de servicio, ventas y cualquier código de Stripe.
   - Plan de cambios por fase con los archivos a crear o modificar.
   - Conflictos entre esta especificación y el código actual, como preguntas concretas.
   Espera mi aprobación.
2. Crea la rama `feature/planes-entitlements`.
3. Usa TDD para la lógica de límites: escribe primero los tests de `getEffectiveLimits` y de las validaciones, luego la implementación.
4. Al cerrar cada fase corre lint, typecheck y tests y dime qué pasó. No digas que algo funciona sin haberlo verificado.
5. Usa los nombres de colecciones y rutas que ya existen; no inventes un esquema paralelo.
6. Nunca borres datos. Las migraciones son scripts idempotentes probados en el emulador de Firebase antes de cualquier otro entorno.
7. Sin secretos en código: llaves de Stripe y `price_id` en variables de entorno / secretos de Functions.
8. Haz commits pequeños por fase. No hagas push ni abras PR hasta que yo lo pida.
9. Todo texto de interfaz en español de México.
</forma_de_trabajar>

<principios_no_negociables>
- Las ventas y cobros nunca se limitan. Ninguna ruta del POS consulta límites para registrar una venta o un cobro, ni siquiera con el catálogo o los clientes al tope.
- Free debe permitir operar de verdad: POS en celular, modo sin internet, fiado, catálogo básico y perfil en el marketplace.
- Un límite solo bloquea la creación del registro que lo excede (producto, usuario, sucursal, orden de servicio, cliente, consulta de IA, archivo).
- Bajar de plan nunca borra datos; lo que excede queda en solo lectura.
- La validación vive en el servidor (Cloud Functions + reglas de Firestore). El cliente solo muestra avisos y barreras.
</principios_no_negociables>

<especificacion>

<precios>
Los precios se leen de Stripe; en código solo existe el mapeo `price_id → planId`.

| Plan | Mensual (MXN + IVA) | Anual (MXN/mes) |
| --- | --- | --- |
| Free | $0 | $0 |
| Starter | $149 | $119 |
| Pro | $349 | $279 |
| Enterprise | Desde $899 (cotización) | Negociado |
</precios>

<entitlements>
`-1` = ilimitado. Enterprise admite `limitOverrides` por tenant, editables solo por el super-admin.

```json
{
  "free":       { "users": 1,  "branches": 1,  "activeDevices": 1,  "catalogItems": 100,   "photosPerItem": 1,  "serviceOrdersPerMonth": 20,  "crmContacts": 200,  "reportHistoryDays": 30,  "aiQueriesPerMonth": 10,   "storageMB": 200,   "web": false, "export": "none", "customRoles": false, "palettes": 1,  "marketplace": "basic",    "brandingWatermark": true },
  "starter":    { "users": 3,  "branches": 1,  "activeDevices": 2,  "catalogItems": 1000,  "photosPerItem": 3,  "serviceOrdersPerMonth": 200, "crmContacts": 2000, "reportHistoryDays": 365, "aiQueriesPerMonth": 100,  "storageMB": 2048,  "web": true,  "export": "csv",  "customRoles": false, "palettes": 3,  "marketplace": "orders",   "brandingWatermark": false },
  "pro":        { "users": 10, "branches": 3,  "activeDevices": 6,  "catalogItems": 10000, "photosPerItem": 7,  "serviceOrdersPerMonth": -1,  "crmContacts": -1,   "reportHistoryDays": -1,  "aiQueriesPerMonth": 500,  "storageMB": 10240, "web": true,  "export": "xlsx", "customRoles": true,  "palettes": -1, "marketplace": "featured", "brandingWatermark": false },
  "enterprise": { "users": 25, "branches": 10, "activeDevices": -1, "catalogItems": -1,    "photosPerItem": 10, "serviceOrdersPerMonth": -1,  "crmContacts": -1,   "reportHistoryDays": -1,  "aiQueriesPerMonth": 2000, "storageMB": 51200, "web": true,  "export": "api",  "customRoles": true,  "palettes": -1, "marketplace": "brand",    "brandingWatermark": false }
}
```
</entitlements>

<funciones_por_plan>
Cada celda describe lo que se suma respecto al plan anterior.

| Módulo | Free | Starter | Pro | Enterprise |
| --- | --- | --- | --- | --- |
| POS | Venta rápida, efectivo/tarjeta/transferencia, ticket digital, modo sin internet | + corte de caja, descuentos, ticket impreso, lector de código de barras | + varias cajas, cambios y devoluciones, propinas, apartados | + listas de precios por sucursal, reglas de precio |
| Inventario | Existencias y alerta de stock bajo | + variantes, unidades (kg, litro), entradas, proveedores | + compras, traspasos entre sucursales, kardex, conteos físicos | + lotes y números de serie (IMEI), multialmacén avanzado |
| Órdenes de servicio | Alta, estados y aviso al cliente | + checklist de recepción, fotos del equipo, firma del cliente | + asignación a técnicos, garantías, refacciones vinculadas a inventario | + flujos y estados personalizados por sucursal |
| CRM y fiado | Fiado y cuentas por cobrar, historial del cliente | + recordatorios de cobro por WhatsApp | + segmentos, lealtad, campañas | + CRM multisucursal |
| Gastos y finanzas | Registro de gastos | + gastos recurrentes, flujo de caja | + utilidad por producto y sucursal | + centros de costo |
| Dashboard KPI | Resumen del día | Dashboard estándar | Completo + comparativo entre sucursales | Personalizados |
| Marketplace | Perfil básico + catálogo por link | + pedidos en línea y reseñas | + destacado en su ciudad, promociones | + página de marca con todas las sucursales |
| IA de decisiones | Consejos básicos | + sugerencias de compra y precio | + pronósticos y alertas | + modelos por sucursal |
| Logros/trofeos | Insignias básicas en perfil | + trofeos visibles en perfil público | Todos + ranking por ciudad | Todos + logros por sucursal |
| Paletas curadas por super-admin | Paleta MAAT por defecto | 3 paletas | Todas | Todas + logo en tickets y perfil |
| Roles y permisos | Solo dueño | Dueño y cajero | Roles personalizados | + bitácora de auditoría |
| Exportación | — | CSV | CSV y Excel | + API y exportación programada |
| Marca "Hecho con MAAT" | Sí | No | No | No |
| Soporte | Centro de ayuda | Chat | Chat prioritario + WhatsApp | Ejecutivo dedicado |

Free es solo app móvil. En web, un tenant Free ve una pantalla "Disponible desde Starter" con botón para mejorar plan; la app móvil sigue funcionando.
</funciones_por_plan>

<add_ons>
Productos de Stripe agregados como items de la misma suscripción; la cantidad multiplica el efecto.

| Add-on | MXN/mes | Planes | Efecto por unidad |
| --- | --- | --- | --- |
| Usuario adicional | $39 | Starter, Pro | users +1 |
| Sucursal adicional | $149 | Pro, Enterprise | branches +1, activeDevices +2 |
| 200 consultas de IA | $49 | Starter, Pro | aiQueriesPerMonth +200 |
| 10 GB de almacenamiento | $39 | Starter, Pro, Enterprise | storageMB +10240 |

Starter no puede comprar sucursales; para una segunda sucursal debe subir a Pro.
</add_ons>

<reglas_de_suscripcion>
1. Prueba de Pro: 14 días, sin tarjeta, una sola vez por cuenta (no por negocio); marcar `trialUsed: true` en el usuario dueño. Al vencer sin plan elegido → Free. Avisos el día 10 y el día 13.
2. Avisos: al 80% de un límite, aviso no bloqueante; al 100%, se bloquea solo la creación, con mensaje y botón de mejorar plan.
3. Subir de plan: inmediato, con prorrateo de Stripe.
4. Bajar de plan: al final del periodo. Lo que excede se marca `overLimit: true` (solo lectura), empezando por los registros más recientes. El dueño y la sucursal principal nunca quedan en solo lectura.
5. Falta de pago: 7 días de gracia con el plan activo; después pasa a Free con la regla de solo lectura.
6. Contadores mensuales (órdenes de servicio, consultas IA) se reinician en la fecha de corte; en Free, el día 1 de cada mes (America/Mexico_City).
7. Historial: las consultas de reportes se recortan a `reportHistoryDays`; los datos viejos se conservan, solo se ocultan.
</reglas_de_suscripcion>

</especificacion>

<fases>

<fase n="1" nombre="Modelo y configuración">
- En el paquete compartido: tipos `PlanId`, `Entitlements`, `AddOnId`; la tabla de entitlements como constante tipada; `getEffectiveLimits(planId, addOns, limitOverrides)` pura y con tests.
- Campos en el tenant: `planId`, `subscriptionStatus` (`trialing | active | past_due | canceled | free`), `trialEndsAt`, `currentPeriodEnd`, `stripeCustomerId`, `stripeSubscriptionId`, `addOns`, `effectiveLimits`, `limitOverrides`.
- Documento de uso por tenant con contadores (usuarios, sucursales, dispositivos activos, productos, clientes, órdenes del mes, consultas IA del mes, almacenamiento).
- Script de migración idempotente: tenants existentes sin plan → `free`, o prueba de Pro si se registraron hace menos de 14 días y su cuenta no usó la prueba.
</fase>

<fase n="2" nombre="Validación en servidor">
- Validar en Cloud Functions/triggers antes de crear: usuario, sucursal, producto y sus fotos, cliente, orden de servicio, consulta de IA, archivo en Storage.
- Contadores con `FieldValue.increment` y transacciones donde haya condiciones de carrera.
- Control de sesiones de caja activas contra `activeDevices`.
- Reglas de Firestore que impidan al cliente escribir `planId`, `subscriptionStatus`, `effectiveLimits`, `limitOverrides`, `trialUsed` y contadores.
- Revisar explícitamente que venta y cobro no pasan por ninguna validación de límites.
</fase>

<fase n="3" nombre="Stripe">
- Mapeos `price_id → planId` y `price_id → addOnId` desde variables de entorno.
- Endpoints para Checkout y Customer Portal.
- Webhook con verificación de firma e idempotencia por `event.id`: `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `customer.subscription.trial_will_end`, `invoice.paid`, `invoice.payment_failed`.
- Cada evento recalcula `effectiveLimits` y aplica las reglas de subir, bajar y falta de pago.
- Job programado diario: vencimiento de prueba, fin de gracia, reinicio de contadores, marcado de `overLimit`.
</fase>

<fase n="4" nombre="Interfaz web y móvil">
- Hook/provider compartido `usePlan()` con plan, límites efectivos, uso, `can(feature)` y `remaining(limit)`.
- Componente de barrera para funciones fuera del plan, que indique el plan mínimo y lleve a mejorar.
- Barras de uso y avisos al 80% y 100%.
- Pantalla "Mi plan": plan actual, uso, comparativa, add-ons y acceso al Customer Portal.
- Banner de prueba de Pro con días restantes.
- Marca "Hecho con MAAT" solo con `brandingWatermark: true`.
- Registros `overLimit` visibles pero deshabilitados, con la razón.
</fase>

<fase n="5" nombre="Pruebas">
- Unitarias: `getEffectiveLimits` con cada plan, add-ons, overrides e ilimitados.
- Emulador: el registro N+1 de cada límite se rechaza; vender con catálogo y clientes al tope funciona; el downgrade marca `overLimit` sin borrar; la prueba no se repite en la misma cuenta; el cliente no puede escribir campos de plan.
- Webhook con eventos de prueba (`stripe trigger`) en modo test.
</fase>

</fases>

<fuera_de_alcance>
- Facturación CFDI (decisión pendiente).
- Pago en OXXO (pendiente de validar en Stripe).
- Plataforma de control del super-admin (solo deja listo `limitOverrides`).
</fuera_de_alcance>

<entrega_final>
Al terminar, dame: resumen de cambios por fase, archivos tocados, variables de entorno nuevas, cómo correr la migración, cómo probar con Stripe en modo test, resultados de tests y una lista de pendientes o decisiones que tomaste por tu cuenta.
</entrega_final>
