# MAAT Mobile — Guía de Integración de Órdenes de Servicio y Firma Digital

Este documento define la arquitectura y el contrato de integración entre el Backend/Web de MAAT y la aplicación **MAAT Mobile** para la recepción universal de órdenes de servicio, notificaciones en chat interno, aceptación de términos con firma digital y seguimiento en vivo dentro de la Nota de Remisión.

---

## 1. Visión General del Flujo

```
[Negocio Web / POS]
        │
        ▼ 1. Crea Orden de Servicio (Cualquier giro: celular, bici, lavadora, etc.)
        │
        ▼ 2. Emite notificación al Chat Interno del Cliente
        │
[MAAT Mobile / Chat Interno]
        │
        ▼ 3. Cliente recibe tarjeta interactiva `service_order_card`
        │    ("Firma requerida para inicio de servicio")
        │
        ▼ 4. Cliente abre la Nota de Remisión interactiva
        │    - Revisa cotización, anticipo y diagnóstico
        │    - Consulta políticas (Garantía de 30 días + Cláusula de Resguardo y Abandono a 30 días)
        │    - Dibuja su firma táctil (Touch Signature Pad)
        │    - Acepta formalmente
        │
[Backend MAAT]
        │
        ▼ 5. Registra firma, actualiza PDF con la firma incrustada y confirma por chat
        │
[MAAT Mobile / En-Nota Tracking]
        │
        ▼ 6. Seguimiento en tiempo real dentro de la misma Nota:
             - Recibido (Firmado)
             - En Proceso
             - Listo (Barra de progreso de los 30 días de resguardo)
             - Entregado (Garantía activa de 30 días)
```

---

## 2. Modelos de Datos en Mobile

### Ítem / Bien Universal (`ServiceItemData`)
Agnóstico a cualquier nicho de taller o servicio:
- `category`: Categoría (`smartphone`, `tablet`, `computer`, `bicycle`, `motorcycle`, `appliance`, `watch_jewelry`, `clothing_tailoring`, `footwear`, `locksmith`, `general_equipment`).
- `type`: Nombre del bien (`Bicicleta`, `Lavadora`, `Smartphone`, `Reloj Automático`).
- `brand`: Marca (`Trek`, `Whirlpool`, `Apple`, `Seiko`).
- `model`: Modelo (`Marlin 7`, `TurboWash 18kg`, `iPhone 15`).
- `imeiOrSerial`: Identificador único (`IMEI`, `No. Serie`, `Placa`, `No. Cuadro`).
- `identifierLabel`: Etiqueta sugerida (`No. Serie / Cuadro`, `IMEI o Serie`).
- `color`: Color del objeto.
- `condition`: Condición física al ingresar.
- `problemDescription`: Falla o servicio solicitado.
- `accessories`: Accesorios o aditamentos entregados.

### Estados de la Orden (`ServiceOrderStatus`)
- `RECIBIDO`: Registrado en mostrador, pendiente de firma si no se firmó al momento.
- `EN_PROCESO`: En intervención técnica en taller.
- `LISTO`: Concluido exitosamente. Inicia el contador de **30 días naturales de resguardo**.
- `ENTREGADO`: Entregado al cliente. Inicia la póliza de **30 días naturales de garantía**.
- `CANCELADO`: Cancelado antes de entrega (reembolso automático y devolución de refacciones).
- `ABANDONADO`: Vencido el plazo de 30 días sin retiro ni liquidación. El bien pasa a enajenación / venta para resarcir refacciones y almacenaje.

---

## 3. Endpoints de la API

### A. Consultar Nota y Seguimiento Público
- **Método**: `GET`
- **Ruta**: `/api/track/:publicTrackingToken`
- **Respuesta**:
  ```json
  {
    "success": true,
    "order": {
      "folio": "OS-000123",
      "businessName": "Taller Especializado MAAT",
      "status": "LISTO",
      "itemType": "Bicicleta",
      "brand": "Trek",
      "model": "Marlin 7",
      "customerName": "Carlos Mendoza",
      "totalQuoted": 850.00,
      "amountPaid": 200.00,
      "balanceDue": 650.00,
      "warrantyDays": 30,
      "problemDescription": "Ajuste de frenos hidráulicos y cambio de cadena",
      "accessories": "Luz delantera y porta ánfora",
      "readyAt": "2026-11-20T10:00:00Z",
      "daysWaitingPickup": 4,
      "termsAccepted": true,
      "termsVersion": "2026.1",
      "customerSignature": "data:image/png;base64,...",
      "signedAt": "2026-11-20T10:15:00Z",
      "signedByUserName": "Carlos Mendoza",
      "statusHistory": [
        { "status": "RECIBIDO", "label": "Orden recibida", "timestamp": "..." },
        { "status": "EN_PROCESO", "label": "En proceso técnico", "timestamp": "..." },
        { "status": "LISTO", "label": "Equipo listo para retiro", "timestamp": "..." }
      ]
    }
  }
  ```

### B. Enviar Firma Digital y Aceptar Términos
- **Método**: `POST`
- **Ruta**: `/api/track/:publicTrackingToken/sign`
- **Payload**:
  ```json
  {
    "signatureData": "data:image/png;base64,... (o trazo SVG)",
    "signerName": "Carlos Mendoza",
    "termsAccepted": true,
    "termsVersion": "2026.1"
  }
  ```
- **Respuesta**:
  ```json
  {
    "success": true,
    "message": "Nota de remisión firmada y aceptada exitosamente.",
    "signedAt": "2026-11-21T18:30:00.000Z"
  }
  ```

---

## 4. Tarjetas en Chat Interno (`service_order_card`)

En Firestore:
`businesses/{businessId}/conversations/{conversationId}/messages/{messageId}`
- `senderType`: `'SYSTEM'`
- `contentType`: `'service_order_card'`
- `metadata`:
  - `orderId`: ID de la orden en Firestore
  - `orderFolio`: Folio legible (ej. `OS-000123`)
  - `orderStatus`: Estado actual (`RECIBIDO`, `EN_PROCESO`, `LISTO`)
  - `actionRequired`: `'SIGN_TERMS' | 'VIEW_NOTE' | 'PICKUP_READY' | 'ABANDONMENT_ALERT'`
  - `trackingToken`: Token único para consultar y firmar la nota
  - `itemSummary`: Resumen legible (ej. `Bicicleta Trek Marlin 7 (Azul)`)

Al recibir este mensaje en la vista de chat de `MAAT Mobile`, el usuario toca el botón de acción y navega a `RemissionNoteScreen`, donde puede firmar en pantalla táctil y seguir en vivo su equipo hasta la entrega final.
