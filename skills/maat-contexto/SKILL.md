---
name: maat-contexto
description: Contexto maestro del proyecto MAAT (plataforma SaaS multi-tenant de administración de negocios, adaptable a cualquier nicho, con web y móvil). Consulta esta skill SIEMPRE al inicio de cualquier tarea de MAAT y cuando surjan dudas sobre la visión, el glosario, los roles, el alcance o qué se debe y qué NO se debe hacer. Úsala para no perder el rumbo durante builds largos: define el "norte" del producto, las reglas de oro y los errores a evitar.
---

# MAAT — Contexto maestro

MAAT es una **plataforma SaaS multi-tenant de administración de negocios**, **adaptable a cualquier giro (nicho)**, con **panel web** y **apps móviles**. Nació para negocios de **venta y reparación de celulares**, pero se diseña como plataforma general y configurable. Primer nicho a lanzar: celulares. La adaptabilidad multi-nicho se diseña desde el modelo de datos, no se pospone.

## Norte del producto (una frase)
> Que cualquier dueño de negocio administre toda su operación (inventario, ventas, servicios, clientes, IA) y que cualquier cliente descubra y compre de esos negocios, desde un solo lugar, sin importar el giro.

## Las dos caras
- **Admin** = dueño/staff del negocio. Administra y opera.
- **Usuario/Cliente** = persona que busca productos o servicios. Descubre, compra, solicita, recibe avisos.

## Roles del sistema
- **Plataforma (super-admin MAAT):** opera la plataforma. Fuera del alcance de la mayoría de features de producto.
- **Owner (dueño):** control total de su negocio.
- **Staff (empleado):** permisos acotados que define el owner.
- **Customer (cliente final):** cuenta a nivel plataforma; interactúa con uno o varios negocios.

## Glosario (usar estos términos de forma consistente)
- **Business / Negocio (tenant):** unidad de aislamiento de datos. Todo dato operativo cuelga de un negocio.
- **Business Type / Tipo de negocio (nicho):** plantilla que pre-carga categorías, atributos de producto y servicios sugeridos (ej. "celulares", "abarrotes", "estética").
- **Product / Producto (activo de inventario):** ítem vendible con **atributos flexibles** según el nicho.
- **Attribute / Atributo:** campo configurable de un producto (ej. calidad: Incell/OLED; con/sin marco; modelo comercial; nomenclatura secundaria).
- **Service / Servicio:** trabajo que el negocio ofrece (ej. "cambio de pantalla").
- **Sale / Venta:** transacción del POS.
- **Service Order / Orden de servicio:** trabajo tomado a un cliente, con estados y nota de remisión.
- **Remission Note / Nota de remisión:** documento PDF con logo, datos del cliente y del servicio/activo.
- **Storefront / Tienda pública:** perfil público del negocio en el marketplace.
- **Handoff:** cuando el chatbot pasa la conversación a un humano (staff/owner).

## Reglas de oro (no negociables)
1. **Multi-tenant primero.** Ningún negocio puede leer/escribir datos de otro. Todo se valida en Security Rules y en Functions, nunca solo en el cliente.
2. **Multi-nicho por diseño.** No hardcodear "celulares". El nicho se expresa con datos (tipos de negocio, categorías, atributos), no con código específico.
3. **IA solo en el servidor.** Claves y llamadas a modelos viven en Cloud Functions. Nunca en web/móvil.
4. **Consciencia de costos.** Firestore cobra por lectura/escritura; Storage/egress cobra por media. Desnormaliza para KPIs, pagina, comprime imágenes, usa CDN, prefiere embeds de video de terceros sobre hosting nativo.
5. **Offline en POS.** Vender sin internet y sincronizar sin duplicar (IDs idempotentes).
6. **Reutilización web↔móvil.** Lógica de dominio, tipos y tokens de diseño viven en paquetes compartidos del monorepo.
7. **Incrementos verificables.** Avanzar por piezas pequeñas y probables; nada de "todo el código de golpe".

## Errores a evitar (anti-patrones)
- Modelar el inventario con columnas fijas de celulares en vez de atributos flexibles.
- Calcular KPIs barriendo todas las ventas en cada carga del dashboard (usar agregados/rollups).
- Poner la API key de IA o lógica sensible en el cliente.
- Confiar en el cliente para autorización (siempre reforzar en Rules/Functions).
- Subir imágenes sin comprimir o alojar video nativo sin necesidad.
- Acoplar el chatbot a un negocio o nicho concreto en vez de leer su configuración.

## Dónde está el resto del contexto
- **Arquitectura, stack, monorepo, seguridad:** skill `maat-arquitectura`.
- **Modelo de datos Firestore (colecciones, campos, rules):** skill `maat-modelo-datos`.
- **Especificación detallada de cada módulo:** skill `maat-modulos`.
- **Sistema de diseño y UX:** skill `maat-diseno-ux`.
- **Chatbot e IA de decisiones:** skill `maat-ia`.
- **Alcance y fases:** documento `PROMPT_MAESTRO_MAAT.md` (fuente de verdad del alcance).
