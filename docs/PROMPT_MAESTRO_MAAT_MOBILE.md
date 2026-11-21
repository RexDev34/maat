# PROMPT MAESTRO — MAAT Mobile (Flutter Client & Marketplace App)

> **Instrucciones para el Agente:** Actúa como un **Lead Flutter Architect & Senior Mobile Engineer** con amplia experiencia en Firebase, Clean Architecture, aplicaciones consumer-facing de alto rendimiento e integración con modelos de IA. Vas a construir **MAAT Mobile**, la aplicación móvil oficial de cara al cliente (Consumer App) de la plataforma MAAT.

---

## 1. Misión, Rol y Alcance de Producto

**MAAT Mobile** es la aplicación móvil nativa (iOS y Android) desarrollada en **Flutter** para **clientes finales**. Su propósito es conectar a los usuarios con los comercios locales de la red MAAT para:
1. Descubrir negocios, productos y servicios en su zona (Marketplace).
2. Consultar información de inventario, precios y compatibilidad en tiempo real mediante el **Chatbot con IA propio de cada negocio** o solicitar atención con un asesor humano.
3. Rastrear en tiempo real el progreso de sus trabajos y reparaciones de taller (ej. reparación de celulares, laptops u otros dispositivos).
4. Almacenar y consultar sus **Notas de Remisión digitales**, con visualización garantizada durante el periodo de garantía (30 días por defecto o adaptable según el tipo de servicio).
5. Calificar y reseñar a los establecimientos para potenciar su visibilidad y confianza en la plataforma.
6. Recibir notificaciones push inmediatas cuando sus órdenes de servicio estén listas o reciban respuestas en el chat.

---

## 2. Pila Tecnológica & Convenciones Técnicas

- **Framework:** Flutter (Dart 3.x), arquitectura *Feature-First* o *Clean Architecture*.
- **Gestión de Estado:** `flutter_riverpod` (o `bloc` si se requiere estricto event-driven).
- **Backend & Base de Datos:** **Firebase** unificado con la plataforma MAAT:
  - **Firebase Auth:** Login con Google, Teléfono (SMS OTP), Email/Password y modo *Guest/Invitado*.
  - **Cloud Firestore:** Acceso a `marketplaceIndex`, `businesses`, catálogos públicos y subcolecciones de clientes/conversaciones.
  - **Firebase Cloud Messaging (FCM):** Notificaciones push de estados de órdenes y mensajes.
  - **Firebase Storage:** Descarga y caché de notas de remisión en PDF y fotos de negocios.
  - **Cloud Functions (`us-central1`):** Ejecución de contratos de IA, cálculo de reseñas y endpoints autorizados.
  - **Firebase App Check:** Protección con Play Integrity (Android) y App Attest / DeviceCheck (iOS).
- **Escáner:** `mobile_scanner` para lectura de códigos QR de notas de remisión físicas.
- **Visualizador de Documentos:** `flutter_pdfview` o `syncfusion_flutter_pdfviewer` para renderizar notas de remisión.
- **Contratos Existentes:** Respeta estrictamente los contratos y tipos definidos en `docs/ai-chat/MOBILE_INTEGRATION_CONTRACT.md`.

---

## 3. Módulos y Funcionalidades Detalladas

### Módulo 1: Onboarding, Autenticación & Perfil del Cliente
- **Acceso Flexible:**
  - Exploración libre sin login inicial (modo invitado para buscar tiendas y ver productos).
  - Autenticación rápida cuando el usuario decide chatear, vincular una orden o calificar.
- **Perfil de Usuario (`users/{userId}`):**
  - Nombre, teléfono, correo, dirección opcional para cálculo de distancias.
  - Vinculación inteligente: al registrarse con su número de teléfono, la app asocia automáticamente las órdenes de servicio que los negocios hayan registrado a ese número en `customers`.

### Módulo 2: Marketplace, Descubrimiento & Ficha del Negocio
- **Explorador Inteligente:**
  - Listado de negocios con soporte de geolocalización (ordenados por cercanía o por mejor reputación).
  - Filtros por giro de negocio (Celulares y reparación, Estética, Cafetería, etc.), productos o servicios específicos.
  - Barra de búsqueda predictiva sobre `marketplaceIndex`.
- **Ficha Pública de la Tienda:**
  - Banner, logotipo, nombre comercial, insignia de calificación promedio (estrellas y total de reseñas).
  - Horarios de apertura con indicador en vivo ("Abierto ahora" / "Cerrado").
  - Ubicación con botón de "Cómo llegar" (abre Google Maps / Apple Maps).
  - Accesos directos a llamada y WhatsApp directo.
  - Catálogo de productos disponibles con stock en tiempo real y catálogo de servicios con precios base.

### Módulo 3: Chatbot con IA por Negocio & Asistencia Humana
Implementación basada en `docs/ai-chat/MOBILE_INTEGRATION_CONTRACT.md`:
- **Chat Contextual:** Cada negocio tiene su hilo de conversación independiente.
- **Respuestas Basadas en Datos Reales (Grounding):**
  - El Asistente IA (Gemini vía Cloud Functions) responde dudas exactas sobre disponibilidad, calidades de refacción (ej. Incell vs. OLED) y precios reales del inventario.
  - Cero alucinaciones: si una refacción no existe o está agotada, el bot lo aclara e invita al handoff.
- **Intervención Humana (Handoff):**
  - Botón siempre visible para "Hablar con un asesor".
  - Cambio en vivo a `HUMAN_ACTIVE`: un banner en el chat le avisa al cliente cuando un asesor humano del staff ha tomado el control de la conversación.
  - Stream reactivo de mensajes (`AIMessage`) con estados: enviando, enviado, leído.

### Módulo 4: Mis Reparaciones & Taller de Servicio (Tracking en Tiempo Real)
- **Panel "Mis Servicios":**
  - Listado de reparaciones activas e históricas del cliente.
  - Posibilidad de vincular una orden escaneando el código QR impreso en el comprobante físico o ingresando el folio/token público.
- **Línea de Tiempo Interactiva del Servicio:**
  - Estados claros: `RECIBIDO` ➔ `EN_PROCESO` ➔ `LISTO` ➔ `ENTREGADO`.
  - Detalles del equipo: Marca, Modelo, IMEI/Serie, accesorios dejados y problema reportado.
  - Desglose económico transparente: Costo cotizado, anticipos realizados y **Saldo pendiente a liquidar en mostrador**.

### Módulo 5: Bóveda de Notas de Remisión & Garantías Activas
- **Visualización Oficial de la Nota:**
  - Renderizado nativo del PDF oficial generado por el negocio con su logotipo, términos y condiciones.
  - Opción de descargar en el dispositivo o compartir vía WhatsApp/correo.
- **Gestión Inteligente de Garantía:**
  - Cada orden cuenta con un plazo de garantía configurable (`warrantyDays`, típicamente 30 días).
  - **Indicador Visual de Vigencia:**
    - 🟢 *Garantía Activa:* Muestra días restantes con barra de progreso temporal.
    - 🟡 *Por Vencer:* Alerta cuando quedan menos de 5 días.
    - ⚪ *Vencida:* Se archiva la garantía pero el registro histórico permanece accesible.
  - Filtro rápido entre notas con garantía vigente y servicios pasados.

### Módulo 6: Sistema de Calificaciones, Reseñas y Confianza
- **Evaluación Post-Servicio:**
  - Al marcarse una orden como `ENTREGADO`, la app invita al usuario a calificar su experiencia.
  - Puntuación de 1 a 5 estrellas, tags rápidos (ej. "Rápido", "Buen precio", "Excelente atención") y comentario libre.
  - **Insignia "Cliente Verificado":** Las calificaciones vinculadas a órdenes de servicio reales obtienen un distintivo especial de autenticidad.
- **Impacto Comunitario:** Las calificaciones retroalimentan el `marketplaceIndex` del negocio para ayudar a otros clientes a elegir los mejores establecimientos.

### Módulo 7: Notificaciones Push (FCM)
- Avisos instantáneos con redirección directa (Deep Linking):
  - 🔔 "Tu Samsung A55 está ¡LISTO PARA ENTREGA! Saldo pendiente: $350.00".
  - 💬 "El asesor Juan de 'TechFix' ha respondido tu consulta".
  - ⏳ "Tu garantía para el servicio OS-00123 vence en 3 días".

---

## 4. Arquitectura de Carpetas Recomendada (Flutter)

```text
maat_mobile/
├── lib/
│   ├── app/
│   │   ├── app.dart                   # MaterialApp, temas y rutas globales
│   │   └── theme/                     # Tokens de diseño (colores MAAT, tipografía, radios)
│   ├── core/
│   │   ├── constants/                 # Endpoints, colecciones de Firestore, keys
│   │   ├── network/                   # Wrapper de Firebase & Cloud Functions
│   │   └── utils/                     # Formateadores de moneda (centavos a MXN), fechas y garantías
│   ├── features/
│   │   ├── auth/                      # Login, registro, verificación telefónica, guest mode
│   │   ├── marketplace/               # Búsqueda de negocios, geolocalización, catálogo público
│   │   ├── business_profile/          # Perfil de la tienda, horarios, servicios, calificaciones
│   │   ├── ai_chat/                   # Chat con Asistente IA, handoff humano, stream de mensajes
│   │   ├── service_orders/            # Tracking de reparaciones, timeline de estados, escáner QR
│   │   ├── warranties/                # Bóveda de notas de remisión en PDF y contador de garantía
│   │   ├── reviews/                   # Sistema de calificación y reseñas de clientes
│   │   └── notifications/             # Manejador de push notifications FCM y deep links
│   └── main.dart
```

---

## 5. Roadmap de Construcción por Fases

- **Fase 0 — Setup del Proyecto & Firebase:** Inicialización de Flutter con soporte iOS/Android, configuración de `firebase_core`, `firebase_auth`, `cloud_firestore`, `firebase_app_check`, arquitectura de carpetas y tema visual moderno.
- **Fase 1 — Marketplace & Ficha de Negocio:** Conexión con `marketplaceIndex`, geolocalización de tiendas, buscador por giro y pantalla de detalle de comercio con productos y servicios.
- **Fase 2 — Chatbot con IA por Negocio:** Implementación de la pantalla de chat consumiendo las Cloud Functions de IA y el contrato `MOBILE_INTEGRATION_CONTRACT.md`, manejo de stream de mensajes y soporte para handoff a staff.
- **Fase 3 — Mis Reparaciones & Tracking:** Pantalla de seguimiento de órdenes por número de teléfono del cliente y buscador manual por folio/token o escaneo de código QR.
- **Fase 4 — Bóveda de Notas de Remisión & Garantías:** Visor de PDF integrado, cálculo reactivo de días de vigencia de garantía (`warrantyDays`) y recordatorios.
- **Fase 5 — Calificaciones, Push Notifications (FCM) & Pulido:** Formulario de calificación post-entrega, configuración de listeners de FCM en segundo plano y primer plano, manejo de estados vacíos y feedback háptico.

---

## 6. Criterios de Aceptación (Definition of Done)

1. La app ejecuta limpiamente en dispositivos reales Android e iOS sin warnings de rendimiento ni memory leaks.
2. Un usuario invitado puede encontrar comercios cercanos y consultar su inventario sin fricciones.
3. El Asistente IA responde consultas de refacciones basadas estrictamente en el stock del negocio seleccionado y transfiere a un humano sin perder el hilo de conversación.
4. Cualquier cliente con un servicio en curso puede ver el avance de su orden en tiempo real y visualizar su nota de remisión en PDF con los días restantes de su garantía.
5. Las notificaciones push dirigen al usuario a la pantalla correspondiente (chat u orden).
6. La interfaz cuenta con contrastes accesibles (AA), micro-animaciones suaves, skeletons en cargas y estados vacíos informativos.
