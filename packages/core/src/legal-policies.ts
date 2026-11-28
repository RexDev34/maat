/**
 * Políticas Legales, Términos de Servicio, Garantía, Devoluciones, Privacidad
 * y Cláusula de Abandono y Retención a 30 Días para el ecosistema MAAT.
 */

export const CURRENT_LEGAL_VERSION = '2026.1';
export const CURRENT_LEGAL_DATE = '2026-11-21';

export interface LegalSection {
  id: string;
  title: string;
  shortDescription: string;
  icon: string;
  content: string[];
}

/**
 * Devuelve todas las secciones legales estructuradas y detalladas.
 */
export function getLegalPolicySections(): LegalSection[] {
  return [
    {
      id: 'general-terms',
      title: '1. Términos y Condiciones Generales de Uso y Venta',
      shortDescription: 'Reglas generales de contratación, adquisición de productos y servicios.',
      icon: 'document-text',
      content: [
        '1.1. Objeto y Alcance: Los presentes Términos y Condiciones regulan la adquisición de productos comerciales en punto de venta (POS) y la contratación de servicios técnicos de reparación comercializados por el establecimiento a través de la plataforma MAAT.',
        '1.2. Aceptación Expresa: Toda compraventa, registro de cotización, entrega de equipo a resguardo o pago de anticipo constituye la manifestación libre, inequívoca y expresa de la aceptación plena de estos términos sin reserva alguna.',
        '1.3. Precios y Pagos: Las cotizaciones emitidas representan una estimación acordada. El cliente podrá pagar en efectivo, tarjeta o transferencia bancaria según los métodos admitidos por el establecimiento. Los anticipos abonados no superarán el monto total cotizado y se abonarán al saldo total.',
        '1.4. Comprobantes de Operación: Por cada transacción se emitirá la correspondiente nota de venta o remisión digital en PDF con folio único, fecha y desglose de montos.',
      ],
    },
    {
      id: 'service-contract',
      title: '2. Contrato de Servicio Técnico y Reparación de Equipos',
      shortDescription: 'Condiciones de diagnóstico, apertura de equipo, refacciones y respaldo de datos.',
      icon: 'wrench-screwdriver',
      content: [
        '2.1. Autorización de Intervención: El cliente autoriza de manera explícita a los técnicos del taller a realizar los diagnósticos, desarmes, pruebas de banco, mediciones y sustitución de refacciones necesarias para la reparación del bien mueble.',
        '2.2. Vicios Ocultos y Fallas Preexistentes: El taller no responderá por daños internos no detectables en la recepción inicial derivados de caídas previas, humedad, cortos en placa lógica o deterioro químico de baterías. Si durante la reparación se detecta una avería adicional, se notificará al cliente para cotizar antes de intervenir.',
        '2.3. Exclusión de Responsabilidad sobre Datos e Información: Es responsabilidad exclusiva del cliente realizar copias de seguridad (backup) de sus archivos, fotos, contactos y aplicaciones antes de ingresar el equipo. El establecimiento NO se hace responsable bajo ninguna circunstancia por la pérdida total o parcial de software o datos durante el proceso de reparación.',
        '2.4. Resguardo de Accesorios: Solo se resguardarán los accesorios inventariados formalmente en la orden de recepción al momento de su registro.',
      ],
    },
    {
      id: 'abandonment-clause',
      title: '3. Cláusula de Almacenaje, Abandono a 30 Días y Venta para Recuperación de Costos',
      shortDescription: 'Plazo perentorio de 30 días para recoger y facultad irrevocable de venta por recuperación.',
      icon: 'clock',
      content: [
        '3.1. Notificación de Servicio Listo: Una vez concluida la reparación o el diagnóstico técnico, la orden cambiará a estado LISTO y se enviará notificación formal al cliente mediante WhatsApp, llamada, correo o a través de la liga de seguimiento público.',
        '3.2. Plazo Máximo de Retiro (30 Días Naturales): El cliente cuenta con un plazo improrrogable de 30 (treinta) días naturales a partir de la primera fecha de notificación de "Listo" o "Terminado" para acudir a las instalaciones del establecimiento, liquidar la totalidad del saldo pendiente y retirar el equipo.',
        '3.3. Almacenaje Gratuito y Vencimiento: Durante los primeros 30 días naturales posteriores a la notificación, el resguardo del equipo será completamente gratuito.',
        '3.4. Declaratoria Legal de Abandono: Transcurridos los 30 días naturales sin que el cliente recoja el equipo ni liquide el saldo pendiente, se considerará para todos los efectos legales que el bien mueble ha causado ABANDONO deliberado y voluntario por parte del propietario.',
        '3.5. Derecho de Retención y Facultad Irrevocable de Enajenación / Venta: En apego a los derechos de retención y recuperación mercantil, el cliente autoriza expresa, irrevocable y previamente al establecimiento a disponer del equipo, ponerlo a la venta al público o destinarlo para recuperación de refacciones a fin de resarcir los costos invertidos en piezas, mano de obra técnica y gastos de custodia/almacenaje.',
        '3.6. Extinción de Obligaciones: La enajenación del bien para cubrir los adeudos generados extingue el saldo a cargo del cliente y libera íntegramente al taller de cualquier responsabilidad civil, mercantil o de restitución posterior.',
      ],
    },
    {
      id: 'warranty-policy',
      title: '4. Póliza de Garantía de Servicios y Refacciones',
      shortDescription: 'Garantía estándar de 30 días naturales a partir de la entrega y causales de invalidez.',
      icon: 'shield-check',
      content: [
        '4.1. Vigencia: Toda reparación cuenta con 30 días naturales de garantía legal a partir de la fecha efectiva de entrega al cliente.',
        '4.2. Cobertura: La garantía cubre únicamente la mano de obra efectuada y los defectos de fábrica atribuibles a las refacciones sustituidas que figuren en la orden de servicio.',
        '4.3. Exclusiones Taxativas de Garantía: La garantía quedará automáticamente anulada e inaplicable en los siguientes supuestos: a) Golpes, caídas, fisuras o roturas de pantalla/carcasa posteriores a la entrega; b) Exposición a líquidos, humedad o sulfatación; c) Sobrecargas eléctricas o uso de cargadores no certificados; d) Apertura, desarme o manipulación por personal externo al taller; e) Violación, alteración o raspado de los sellos de seguridad colocados en el equipo.',
        '4.4. Presentación de Reclamo: Para hacer válida la garantía es requisito indispensable presentar la nota de remisión o el número de folio de la orden de servicio.',
      ],
    },
    {
      id: 'claims-returns',
      title: '5. Política de Reclamaciones, Devoluciones y Cancelaciones',
      shortDescription: 'Reglas para cancelación de servicios y devolución de productos en punto de venta.',
      icon: 'arrow-path',
      content: [
        '5.1. Devoluciones de Productos de Tienda (POS): Se aceptan cambios o devoluciones dentro de los 7 días naturales posteriores a la compra, presentando el ticket, únicamente si el producto conserva su empaque original sellado y sin maltrato. No aplica en productos de higiene o micas instaladas.',
        '5.2. Cancelación de Órdenes de Servicio en Curso: El cliente podrá solicitar la cancelación antes de la entrega final. En tal supuesto: a) Las refacciones no utilizadas volverán al inventario; b) Lo cobrado será reintegrado deduciendo únicamente los costos de mano de obra diagnóstica o piezas no desinstalables conforme a lo convenido; c) No se podrá cancelar una orden que ya haya sido formalmente entregada.',
        '5.3. Trámite de Reclamación: Cualquier inconformidad será atendida directamente por el área de atención y administración del taller en un plazo no mayor a 3 días hábiles.',
      ],
    },
    {
      id: 'privacy-data-policy',
      title: '6. Aviso de Privacidad y Manejo de Datos Personales',
      shortDescription: 'Protección estricta de datos del cliente y confidencialidad del almacenamiento del dispositivo.',
      icon: 'lock-closed',
      content: [
        '6.1. Datos Recabados: Nombre, número de teléfono, WhatsApp, correo electrónico, marca, modelo e identificador IMEI o serie del dispositivo.',
        '6.2. Finalidad del Tratamiento: Proporcionar cotizaciones, emitir folios, notificar el estado de la reparación, enviar recordatorios de recolección y generar comprobantes fiscales o de remisión.',
        '6.3. Secreto y Confidencialidad sobre la Información del Dispositivo: Queda estrictamente prohibido a los colaboradores, técnicos y administradores inspeccionar, reproducir, copiar, extraer o divulgar fotografías, mensajes, conversaciones, archivos personales o contraseñas almacenadas en los equipos bajo resguardo. Las pruebas técnicas se limitarán a la comprobación de funciones de hardware.',
        '6.4. Derechos ARCO: El titular de los datos podrá solicitar en cualquier momento el acceso, rectificación, cancelación u oposición al tratamiento de sus datos de contacto.',
      ],
    },
  ];
}

/**
 * Resumen conciso para impresión en comprobantes, notas de remisión y banners de aceptación.
 */
export function getLegalPolicySummary(): {
  warranty: string;
  abandonment: string;
  privacy: string;
  disclaimer: string;
} {
  return {
    warranty:
      'Garantía de 30 días naturales a partir de la entrega sobre mano de obra y refacciones contra defectos de fabricación. Se anula por golpes, humedad, sellos rotos o manipulación de terceros.',
    abandonment:
      'Cláusula de Abandono (30 días): El cliente dispone de 30 días naturales a partir de la notificación de "Listo" para liquidar y recoger su equipo. Transcurrido dicho plazo, el equipo causa abandono y el taller queda facultado para venderlo a fin de recuperar costos de refacciones, mano de obra y almacenaje.',
    privacy:
      'Aviso de Privacidad: Sus datos de contacto son tratados confidencialmente para fines de servicio. El personal no accede ni copia datos personales contenidos en el dispositivo.',
    disclaimer:
      'El cliente declara haber recibido el equipo a entera satisfacción o aceptado las condiciones de servicio y políticas vigentes al momento de la orden.',
  };
}

/**
 * Valida la aceptación obligatoria de los términos legales.
 */
export function validateTermsAcceptance(accepted: boolean): { valid: boolean; error?: string } {
  if (!accepted) {
    return {
      valid: false,
      error:
        'Es obligatorio que el cliente acepte los Términos de Servicio, la Póliza de Garantía y la Cláusula de Abandono a 30 días para continuar.',
    };
  }
  return { valid: true };
}
