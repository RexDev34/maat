---
name: maat-modelo-datos
description: Modelo de datos de MAAT en Firestore — colecciones multi-tenant, esquema de productos con atributos flexibles por nicho, plantillas de tipo de negocio, ventas, clientes, órdenes de servicio, conversaciones del chatbot, agregados de KPIs y Security Rules. Consulta esta skill SIEMPRE que vayas a crear/leer/escribir datos, definir tipos, diseñar consultas, escribir reglas de seguridad o índices. Es la fuente de verdad del esquema. No inventes campos fuera de aquí sin anotarlo en docs/DATA_MODEL.md.
---

# MAAT — Modelo de datos (Firestore)

Principio rector: **multi-tenant** (todo cuelga del negocio) + **multi-nicho** (productos con atributos flexibles, sembrados por plantillas de tipo de negocio). Fechas como `Timestamp`. Dinero en **enteros de centavos** (evitar floats).

## Mapa de colecciones
```
users/{userId}                         # cuenta a nivel plataforma (clientes y dueños)
businessTypes/{typeId}                 # plantillas de nicho (categorías/atributos/servicios sugeridos)
businesses/{businessId}                # perfil, config, branding, ubicación, horarios
  members/{userId}                     # rol y permisos dentro del negocio
  categories/{categoryId}              # taxonomía de productos del negocio
  products/{productId}                 # inventario con atributos flexibles
  services/{serviceId}                 # servicios que ofrece el negocio
  customers/{customerId}               # CRM del negocio
  sales/{saleId}                       # ventas del POS (con line items embebidos)
  serviceOrders/{orderId}              # órdenes de servicio / notas de remisión
  conversations/{conversationId}       # hilos del chatbot
    messages/{messageId}               # mensajes del hilo
  stats/{period}                       # agregados/rollups de KPIs (daily/monthly/…)
marketplaceIndex/{businessId}          # proyección pública para el buscador (denormalizada)
```

## Esquemas (campos clave; en TypeScript viven en packages/types)

### businessTypes/{typeId}  — plantilla de nicho
```ts
{
  id: string;                 // "celulares", "abarrotes", "estetica"
  name: string;               // "Celulares y reparación"
  suggestedCategories: string[];
  productAttributeSchema: AttributeDef[];  // define atributos y su tipo
  suggestedServices: { name: string; defaultPrice?: number }[];
}
// AttributeDef: { key, label, type: 'text'|'number'|'select'|'boolean', options?: string[], required?: boolean }
```
Ejemplo (celulares) de `productAttributeSchema`: modelo comercial (text), nomenclatura secundaria (text), calidad (select: Incell/OLED/Original), con marco (boolean), tipo de pieza (select: pantalla/batería/flex/centro de carga/…).

### businesses/{businessId}
```ts
{
  id, ownerId,
  name, logoUrl,
  businessTypeId,             // referencia a la plantilla de nicho
  location: { address, lat, lng, city, state },
  hours: { [day]: { open, close, closed } },
  contact: { phones: string[], whatsapp, email },
  chatbotConfig: { greeting, tone, extraInfo, enabled },
  isPublic: boolean,          // si aparece en el marketplace
  createdAt, updatedAt
}
```

### businesses/{businessId}/members/{userId}
```ts
{ userId, role: 'owner'|'staff', permissions: string[], createdAt }
```

### businesses/{businessId}/products/{productId}  — atributos flexibles
```ts
{
  id, sku, name,
  categoryId,
  attributes: Record<string, string|number|boolean>,  // según el schema del nicho
  cost: number,              // centavos
  price: number,             // centavos
  stock: number,
  lowStockThreshold: number,
  supplier?: string,
  barcode: string,           // valor del código de barras / QR
  imageUrls: string[],
  isActive: boolean,
  createdAt, updatedAt
}
```
> El buscador del chatbot y del POS usa `attributes` + `name` + `barcode`. No añadir columnas fijas por nicho; todo lo específico del giro va en `attributes`.

### businesses/{businessId}/services/{serviceId}
```ts
{ id, name, description, price, durationMin?, isPublic, imageUrl?, createdAt }
```

### businesses/{businessId}/customers/{customerId}
```ts
{ id, name, phone, whatsapp?, email?, notes?, linkedUserId?, createdAt }
// linkedUserId conecta con users/{userId} si el cliente tiene cuenta.
```

### businesses/{businessId}/sales/{saleId}
```ts
{
  id,                         // idempotente (permite POS offline)
  items: [{ productId, name, qty, unitPrice, attributesSnapshot }],
  subtotal, discount, total,  // centavos
  paymentMethod, amountPaid, change,
  cashierId,
  createdAt,
  syncedFrom?: 'offline'
}
```
> Al crear una venta, un trigger de Functions decrementa `stock` de cada producto y actualiza `stats` y "más vendidos".

### businesses/{businessId}/serviceOrders/{orderId}
```ts
{
  id, customerId,
  items: [{ description, deviceInfo?, serviceId?, price }],
  status: 'recibido'|'en_proceso'|'listo'|'entregado'|'cancelado',
  statusHistory: [{ status, at, byUserId }],
  total, notes,
  remissionPdfUrl?,          // se llena al generar el PDF
  createdAt, updatedAt
}
```
> Cambiar `status` dispara notificación automática (push + WhatsApp/email) al cliente vía Functions.

### businesses/{businessId}/conversations/{conversationId} (+ messages)
```ts
// conversation
{ id, customerUserId?, channel: 'web'|'app', status: 'bot'|'handoff'|'closed', lastMessageAt }
// messages/{messageId}
{ id, role: 'user'|'bot'|'staff', text, meta?, createdAt }
```

### businesses/{businessId}/stats/{period}  — rollups de KPIs
```ts
{
  period,                    // 'day:2026-07-08', 'month:2026-07', 'year:2026'
  salesCount, salesTotal, expensesTotal, profit,
  topProducts: [{ productId, name, qty }],
  updatedAt
}
```
> Se actualizan por triggers/programadas. El dashboard **lee estos documentos**, no barre `sales`.

### marketplaceIndex/{businessId}  — proyección pública
```ts
{ businessId, name, businessTypeId, city, state, lat, lng, logoUrl,
  keywords: string[], services: string[], isPublic, updatedAt }
```
> Se mantiene con un trigger cuando cambia el negocio o sus servicios. El buscador consulta esto (o el motor de búsqueda elegido), no las subcolecciones privadas.

## Security Rules (patrón obligatorio)
Regla base: un usuario solo accede a datos de un negocio si es **miembro** de ese negocio; las escrituras sensibles verifican **rol/permiso**.
```
function isMember(bid) {
  return exists(/databases/$(database)/documents/businesses/$(bid)/members/$(request.auth.uid));
}
function memberRole(bid) {
  return get(/databases/$(database)/documents/businesses/$(bid)/members/$(request.auth.uid)).data.role;
}
match /businesses/{bid}/{document=**} {
  allow read: if request.auth != null && isMember(bid);
  allow write: if request.auth != null && isMember(bid);   // refinar por rol/permiso por colección
}
match /marketplaceIndex/{bid} {
  allow read: if true;                                     // público (solo proyección segura)
  allow write: if false;                                   // solo Functions
}
```
Refinar por colección: p. ej. borrar productos o ver reportes financieros puede requerir `role == 'owner'` o un permiso específico. Probar todas las reglas con el emulador (`@firebase/rules-unit-testing`).

## Convenciones
- IDs de venta y notificaciones **idempotentes**.
- Dinero en **centavos** (int).
- Snapshots embebidos (`attributesSnapshot`, line items) para que el histórico no dependa de datos que cambian después.
- Documentar cualquier campo nuevo en `docs/DATA_MODEL.md`.
