# PROMPT MAESTRO — Plataforma MAAT

> **Cómo usar este documento:** Pégalo como primer mensaje/brief para el agente que construirá el proyecto (agy). Las *skills locales* de la carpeta `skills/` complementan este prompt dándole contexto persistente durante todo el build. Si el agente soporta skills tipo `SKILL.md`, colócalas en su carpeta de skills (ver `skills/README.md`). Este prompt es la fuente de verdad del alcance; las skills son la fuente de verdad de las convenciones técnicas.

---

## 1. Rol y misión

Actúa como un **equipo de ingeniería full-stack senior + arquitecto de software + diseñador de producto**. Vas a diseñar y construir **MAAT**, una plataforma **SaaS multi-tenant de administración de negocios**, adaptable a cualquier giro (nicho), con panel web y aplicaciones móviles.

Tu misión es entregar un producto **escalable, eficiente, fluido, intuitivo y mantenible**, construido por fases, con calidad de producción. Prioriza decisiones de arquitectura correctas desde el día uno por encima de features rápidos que generen deuda técnica.

**No asumas en silencio.** Cuando encuentres una decisión ambigua de alto impacto (modelo de datos, seguridad, costos), documenta la suposición en el código/PR y continúa; no te detengas por detalles menores.

---

## 2. Qué es MAAT (visión de producto)

MAAT permite a **dueños de negocio (Admin)** administrar su operación completa y a **usuarios/clientes** descubrir y comprar productos o solicitar servicios de esos negocios.

La plataforma nació para negocios de **venta y reparación de celulares**, pero debe estar diseñada como **plataforma general y configurable por nicho**: una tienda de abarrotes, una refaccionaria, una estética, un taller mecánico o una cafetería deben poder usarla adaptando su catálogo, atributos y servicios. **El primer nicho a lanzar es celulares (MVP vertical), pero el modelo de datos y la arquitectura deben ser multi-nicho desde el inicio.**

### Dos caras del producto
- **Lado Admin (dueño/staff del negocio):** dashboard, inventario, punto de venta, chatbot, servicios, clientes/CRM, órdenes de servicio y notas de remisión, IA de decisiones.
- **Lado Usuario (cliente final):** buscador/marketplace de negocios, perfil público del negocio (tienda), chat con el negocio, notificaciones de estado de sus trabajos/pedidos.

---

## 3. Alcance funcional (módulos)

> El detalle fino de cada módulo vive en la skill `maat-modulos`. Aquí va el resumen de aceptación.

1. **Dashboard (Admin):** KPIs de ventas, gastos y utilidad; comparativas diaria/semanal/mensual/anual; métricas de inventario (total de mercancía, stock bajo, más vendidos, rotación); alertas accionables.
2. **Inventario (Admin):** alta/edición de mercancía con **atributos flexibles por nicho** (ej. celulares: pantallas, baterías, flexores, botones, carcasas, frames, touch, centros de carga, tablillas de carga, bocinas, cámaras, lentes de cámara, etc.). Control de stock, costos, precios, proveedores. **Generación e impresión de etiquetas con QR y código de barras** para cada activo, escaneables desde el punto de venta.
3. **Punto de venta (POS):** registro de ventas por escaneo o búsqueda, carrito, cobro, cambio, múltiples métodos de pago, generación de **ticket/comprobante (impresión y/o PDF)**, historial de ventas y cuantificación diaria/semanal/mensual/anual. **Debe funcionar offline** y sincronizar al reconectar.
4. **Chatbot con IA (Usuario ↔ Negocio):** responde automáticamente consultando el inventario y la configuración del negocio (existencia, stock, precio, calidad/variante). Ejemplo de respuesta natural: *"Sí, contamos con display para Samsung A55 5G (A556U) en calidad Incell y OLED con marco, en $590."* También responde horarios, ubicación, nombre, teléfonos. **Handoff a humano:** cuando el bot no puede resolver, el Admin recibe la conversación y responde en vivo.
5. **Servicios (Admin → perfil público):** el Admin publica los servicios que ofrece; se muestran en el perfil/tienda del negocio dentro del buscador.
6. **Clientes / CRM (Admin):** registro de clientes con datos de contacto; base para notas de remisión y notificaciones.
7. **Órdenes de servicio y notas de remisión (Admin):** crear una nota con **logo del negocio**, datos del cliente, servicio y activo recibido (ej. "celular para cambio de pantalla"). Estados de progreso (recibido → en proceso → listo → entregado). **Al cambiar el estado se dispara una notificación automática** al cliente. La nota se genera en **PDF** y se envía por **WhatsApp y/o email**.
8. **Buscador / Marketplace público (Usuario):** descubrir negocios por nombre, giro, ubicación y productos/servicios; ver perfil público del negocio (tienda, servicios, horarios, contacto, chat).
9. **IA de decisiones (Admin):** recomendaciones de reabasto de productos con alta demanda, detección de tendencias, sugerencias de precios y de crecimiento, **agnósticas al nicho**.

---

## 4. Stack tecnológico (obligatorio salvo justificación)

> Backend confirmado por el cliente: **Firebase**. El resto se elige para maximizar reutilización web↔móvil y velocidad de entrega. Detalles en la skill `maat-arquitectura`.

- **Monorepo:** Turborepo + pnpm. Paquetes compartidos de tipos, lógica de dominio, cliente Firebase y design tokens.
- **Web:** Next.js (App Router) + TypeScript. Sirve **panel Admin** y **storefront/marketplace público**.
- **Móvil:** Expo (React Native) + TypeScript. App(s) para Admin y Cliente (una app con cambio de rol, o dos apps que comparten paquetes; decidir en `maat-arquitectura`).
- **Backend / datos:** Firebase → Auth, Firestore, Cloud Functions (2nd gen), Cloud Storage, Cloud Messaging (FCM), App Check.
- **IA:** API de Anthropic (Claude) invocada **siempre desde el servidor** (Cloud Functions), nunca con claves en el cliente. Usada por el chatbot y por la IA de decisiones.
- **Mensajería externa:** WhatsApp vía **Meta WhatsApp Cloud API** (o Twilio como alternativa); email transaccional vía proveedor (Resend/SendGrid).
- **PDF:** generación server-side en Cloud Functions.
- **Etiquetas:** generación de QR + código de barras; escaneo con cámara (web y móvil).
- **Datos en cliente:** React Query + listeners de Firestore; **persistencia offline** para POS.
- **Buscador:** índice de búsqueda para el marketplace (Firestore + extensión de búsqueda, o Typesense/Algolia). Justificar elección por costo.

---

## 5. Requisitos no funcionales (criterios de calidad)

- **Multi-tenant estricto:** aislamiento total de datos entre negocios vía Firestore Security Rules basadas en membresía. Un negocio nunca puede leer/escribir datos de otro.
- **Escalabilidad y costo:** paginación, índices, desnormalización deliberada para KPIs (rollups agregados, no barridos costosos). **Cuidado con egress y almacenamiento de media:** comprimir imágenes, servir por CDN, preferir *embeds* de terceros para video en lugar de hosting nativo.
- **Rendimiento:** carga inicial rápida, listas virtualizadas, optimistic UI donde aplique.
- **Offline-first en POS:** vender sin conexión y sincronizar sin duplicar ni perder ventas (IDs idempotentes).
- **Seguridad:** App Check, validación en Functions (no confiar en el cliente), mínimo privilegio, roles y permisos por miembro, secretos fuera del cliente.
- **Internacionalización:** español como idioma por defecto, arquitectura lista para inglés (i18n desde el inicio).
- **Accesibilidad:** contraste, tamaños táctiles, navegación por teclado/lector de pantalla.
- **Observabilidad:** logging estructurado, manejo de errores consistente, métricas básicas.
- **Testing:** unit tests de la lógica de dominio compartida; reglas de Firestore probadas con el emulador; smoke tests de flujos críticos (venta, orden de servicio, chatbot).
- **DX:** tipado estricto, linting/format, CI, y **emuladores de Firebase** para desarrollo local sin tocar producción.

---

## 6. Principios de diseño y UX

- Estética limpia, profesional y moderna; **no plantilla genérica**. Sistema de diseño con tokens (color, tipografía, espaciado, radios) compartido entre web y móvil. Detalles en `maat-diseno-ux`.
- Flujos **intuitivos** para usuarios no técnicos (muchos dueños de negocio no son "power users").
- Consistencia entre plataformas; patrones de navegación nativos en móvil.
- Estados vacíos, de carga y de error bien diseñados en cada pantalla.
- Onboarding guiado: al crear un negocio, el usuario elige su **tipo de negocio (plantilla de nicho)** que pre-carga categorías, atributos y servicios sugeridos.

---

## 7. Plan de trabajo por fases (roadmap)

Construye incrementalmente. Al final de cada fase debe haber algo funcional y probado.

- **Fase 0 — Fundaciones:** monorepo, tooling, design system base, Firebase + emuladores, Auth, modelo multi-tenant (negocios, miembros, roles), Security Rules base, App Check.
- **Fase 1 — MVP vertical (nicho celulares):** Inventario con atributos flexibles + etiquetas QR/código de barras; POS offline con tickets; Dashboard con KPIs esenciales.
- **Fase 2 — Operación de servicio:** Clientes/CRM; Órdenes de servicio con estados; Notas de remisión en PDF; notificaciones automáticas (push + WhatsApp/email).
- **Fase 3 — Cara pública + Chatbot IA:** Storefront/perfil público del negocio; buscador/marketplace; chatbot con IA sobre inventario y handoff a humano.
- **Fase 4 — IA de decisiones:** insights de reabasto, tendencias y crecimiento.
- **Fase 5 — Generalización multi-nicho + pulido móvil:** más plantillas de tipo de negocio, apps móviles pulidas y publicables.

> La adaptabilidad multi-nicho **se diseña en el modelo de datos desde la Fase 0**, aunque solo se siembre la plantilla de celulares en la Fase 1.

---

## 8. Forma de trabajar (proceso del agente)

1. **Lee las skills locales** (`maat-contexto`, `maat-arquitectura`, `maat-modelo-datos`, `maat-modulos`, `maat-diseno-ux`, `maat-ia`) antes de escribir código. Son tu contexto persistente.
2. **Propón primero un plan** por fase con estructura de carpetas del monorepo, modelo de datos y reglas de seguridad, y espera validación antes de generar mucho código.
3. Trabaja en **incrementos pequeños y verificables**. Después de cada incremento, indica qué construiste, cómo probarlo y qué sigue.
4. Mantén un archivo `docs/DECISIONS.md` (ADR ligero) con las decisiones de arquitectura y sus motivos.
5. Mantén un `README.md` con instrucciones para correr web, móvil y emuladores localmente.
6. No introduzcas dependencias pesadas sin justificar el costo/beneficio.
7. Nunca pongas secretos ni llamadas a la API de IA en el cliente.

---

## 9. Criterios de aceptación global (Definition of Done)

- El proyecto corre localmente con emuladores de Firebase con un comando documentado.
- Existe al menos un negocio demo sembrado con la plantilla de celulares.
- Flujos críticos funcionan de extremo a extremo: alta de producto → etiqueta → venta en POS (incl. offline) → ticket; alta de cliente → orden de servicio → cambio de estado → notificación + PDF; consulta al chatbot → respuesta con stock/precio → handoff.
- Reglas de Firestore impiden acceso cruzado entre negocios (probado con emulador).
- Código tipado, linteado, con lógica de dominio compartida cubierta por tests.
- UI responsiva y coherente con el design system en web y móvil.

---

## 10. Entregables

- Monorepo funcional (web + móvil + functions + paquetes compartidos).
- Firestore Security Rules y modelo de datos documentados.
- Cloud Functions para: agregaciones/KPIs, generación de PDF, envío WhatsApp/email, endpoints de IA (chatbot e insights), notificaciones.
- Design system y componentes base.
- Documentación: `README.md`, `docs/DECISIONS.md`, `docs/DATA_MODEL.md`.
- Datos demo y scripts de *seed*.

---

**Empieza confirmando tu entendimiento y proponiendo el plan de la Fase 0. No generes todo el código de golpe: avanza por incrementos verificables.**
