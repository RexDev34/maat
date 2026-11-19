---
name: maat-modulos
description: Especificación funcional detallada de cada módulo de MAAT (Dashboard, Inventario, Etiquetas QR/código de barras, Punto de Venta, Chatbot, Servicios, Clientes/CRM, Órdenes de servicio y notas de remisión, Marketplace/buscador, IA de decisiones). Consulta esta skill SIEMPRE que vayas a implementar, diseñar o modificar cualquier módulo, o cuando dudes qué debe hacer una pantalla, qué campos lleva un flujo o cuáles son los criterios de aceptación. Es la fuente de verdad del comportamiento de cada módulo.
---

# MAAT — Especificación de módulos

Para cada módulo: **qué hace**, **flujos clave** y **criterios de aceptación (DoD)**. El esquema de datos vive en `maat-modelo-datos`; convenciones técnicas en `maat-arquitectura`.

## 1. Dashboard (Admin)
**Qué:** vista de control del negocio con KPIs y alertas accionables.
**Muestra:** ventas y utilidad (día/semana/mes/año) con comparativas vs. periodo anterior; gastos; total de mercancía; productos con **stock bajo**; **más vendidos**; rotación.
**Flujos:** filtrar por periodo; tocar una alerta de stock bajo lleva al producto en inventario.
**DoD:** lee documentos de `stats` (agregados), no barre `sales`; comparativas correctas; carga rápida; estados vacíos claros cuando aún no hay datos.

## 2. Inventario (Admin)
**Qué:** alta/edición/baja de productos con **atributos flexibles por nicho**.
**Flujos:** crear producto eligiendo categoría; el formulario muestra los atributos definidos por el `businessTypeId` (ej. celulares: pieza, modelo comercial, nomenclatura secundaria, calidad Incell/OLED, con/sin marco). Definir costo, precio, stock, umbral de stock bajo, proveedor, imágenes. Buscar/filtrar por nombre, atributos o código.
**DoD:** los atributos se guardan en `product.attributes` según el schema; búsqueda funciona por nombre/atributo/código; alertas de stock bajo se reflejan en dashboard; nada de campos hardcodeados por giro.

## 3. Etiquetas QR / código de barras (Admin)
**Qué:** generar e imprimir etiquetas por producto para escanear en el POS.
**Flujos:** desde un producto (o selección múltiple) generar etiqueta con **QR y/o código de barras** que codifica `barcode`/`productId`; vista de impresión en hoja de etiquetas; escaneo desde POS con cámara (web: lib de escaneo; móvil: cámara nativa).
**DoD:** el código escaneado resuelve al producto correcto del negocio; imprime en formato de etiquetas; funciona en web y móvil.

## 4. Punto de venta — POS (Admin/Staff)
**Qué:** registrar ventas rápido, como una tiendita/abarrotes.
**Flujos:** agregar ítems por **escaneo** o búsqueda; carrito con cantidades; descuento; total y **cambio**; seleccionar método de pago; cobrar; emitir **ticket/comprobante (impresión y/o PDF)**. Historial de ventas con detalle. **Funciona offline** y sincroniza al reconectar.
**DoD:** venta idempotente (sin duplicados al sincronizar); descuenta stock; alimenta `stats` y "más vendidos"; ticket correcto; cálculos hechos con `packages/core` para operar sin red.

## 5. Chatbot con IA (Usuario ↔ Negocio)
**Qué:** responde automáticamente consultas sobre inventario y datos del negocio; escala a humano cuando no puede.
**Flujos:** el usuario pregunta en el perfil del negocio; el bot consulta inventario (existencia, stock, precio, variante/calidad) y `chatbotConfig` (horarios, ubicación, nombre, teléfonos); responde en lenguaje natural. Ejemplo: *"Sí, contamos con display para Samsung A55 5G (A556U) en Incell u OLED con marco, en $590."* Si no resuelve, marca **handoff** y notifica al staff, que responde en vivo en el mismo hilo.
**DoD:** respuestas basadas en datos reales del inventario (no alucinadas); maneja "no hay stock"/"no manejamos eso"; handoff funciona; toda llamada a IA es server-side. Detalle de prompting en `maat-ia`.

## 6. Servicios (Admin → perfil público)
**Qué:** catálogo de servicios que ofrece el negocio, visible en su tienda pública.
**Flujos:** crear servicio (nombre, descripción, precio, duración, visibilidad, imagen); se listan en el storefront.
**DoD:** los servicios públicos aparecen en el perfil del negocio y son buscables en el marketplace.

## 7. Clientes / CRM (Admin)
**Qué:** registro de clientes del negocio, base para órdenes y notificaciones.
**Flujos:** crear/editar cliente (nombre, teléfono, whatsapp, email, notas); vincular a `users` si el cliente tiene cuenta.
**DoD:** datos reutilizables al crear órdenes de servicio; contacto disponible para notificaciones.

## 8. Órdenes de servicio y notas de remisión (Admin)
**Qué:** tomar un trabajo, darle seguimiento por estados y emitir nota de remisión.
**Flujos:** crear orden desde un cliente; describir activo/servicio (ej. "celular para cambio de pantalla"); avanzar estado (recibido → en proceso → listo → entregado). **Cada cambio de estado dispara notificación automática** al cliente (push + WhatsApp/email). Generar **nota de remisión en PDF** con **logo**, datos del cliente y del servicio; enviarla por WhatsApp y/o email.
**DoD:** historial de estados; notificación real al cambiar estado; PDF correcto con branding; envío por los canales; enlaces/URLs firmadas.

## 9. Marketplace / buscador (Usuario)
**Qué:** descubrir negocios y su oferta.
**Flujos:** buscar por nombre, giro, ubicación, producto o servicio; ver **perfil público** del negocio (tienda con productos/servicios públicos, horarios, contacto, botón de chat).
**DoD:** el buscador consulta `marketplaceIndex`/motor de búsqueda (no subcolecciones privadas); resultados relevantes por cercanía y texto; perfil público no expone datos internos (costos, márgenes, clientes).

## 10. IA de decisiones (Admin)
**Qué:** recomendaciones para crecer, **agnósticas al nicho**.
**Flujos:** sugerir reabasto de productos muy demandados/vendidos; detectar tendencias y baja rotación; sugerir precios; resumen accionable en el dashboard.
**DoD:** recomendaciones basadas en datos reales (ventas, stock, tendencias) computadas server-side; explicables ("por qué se recomienda"); no dependen del giro. Detalle en `maat-ia`.

---
## Matriz módulo × rol (referencia rápida)
- **Owner:** todo.
- **Staff:** según permisos (típico: inventario, POS, órdenes, chat; sin reportes financieros ni gestión de miembros salvo permiso).
- **Customer:** marketplace, perfil público, chat, ver estado de sus órdenes/pedidos y recibir notificaciones.
