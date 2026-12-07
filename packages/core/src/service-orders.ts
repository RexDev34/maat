import {
  ServiceOrderStatus,
  ServiceOrder,
  PublicOrderTracking,
  OrderPayment,
  OrderPart,
  ServiceItemData,
} from '@maat/types';

/**
 * Valida si una transición de estado de orden de servicio es permitida.
 * Flujo: RECIBIDO -> EN_PROCESO -> LISTO -> ENTREGADO.
 * CANCELADO es accesible desde cualquier estado previo a ENTREGADO.
 * ENTREGADO y CANCELADO son estados terminales inmutables.
 */
export function canTransitionStatus(
  current: ServiceOrderStatus,
  next: ServiceOrderStatus
): { allowed: boolean; reason?: string } {
  if (current === next) {
    return { allowed: false, reason: 'La orden ya se encuentra en este estado.' };
  }

  if (current === 'ENTREGADO' || current === 'CANCELADO' || current === 'ABANDONADO') {
    return {
      allowed: false,
      reason: `Una orden en estado ${current} es final y no se puede reabrir ni modificar.`,
    };
  }

  if (next === 'CANCELADO') {
    // Cancelable desde cualquier estado previo a ENTREGADO o ABANDONADO
    return { allowed: true };
  }

  switch (current) {
    case 'RECIBIDO':
      if (next === 'EN_PROCESO') return { allowed: true };
      return {
        allowed: false,
        reason: 'Desde RECIBIDO la orden solo puede avanzar a EN_PROCESO o cancelarse.',
      };

    case 'EN_PROCESO':
      if (next === 'LISTO') return { allowed: true };
      if (next === 'RECIBIDO') return { allowed: true }; // Permitido si se suspende o desasigna trabajo
      return {
        allowed: false,
        reason: 'Desde EN_PROCESO la orden solo puede avanzar a LISTO o cancelarse.',
      };

    case 'LISTO':
      if (next === 'ENTREGADO') return { allowed: true };
      if (next === 'EN_PROCESO') return { allowed: true }; // Si surge retrabajo antes de entregar
      if (next === 'ABANDONADO') return { allowed: true }; // Declaratoria de abandono para venta tras 30 días
      return {
        allowed: false,
        reason: 'Desde LISTO la orden solo puede avanzar a ENTREGADO, ABANDONADO o cancelarse.',
      };

    default:
      return { allowed: false, reason: 'Transición de estado no reconocida.' };
  }
}

/**
 * Valida si una orden es elegible para entrega.
 * Regla de negocio estricta: No se puede entregar si hay saldo pendiente.
 */
export function canDeliverOrder(balanceDue: number): { allowed: boolean; reason?: string } {
  const roundedBalance = Math.round(balanceDue * 100) / 100;
  if (roundedBalance > 0) {
    return {
      allowed: false,
      reason: `No se puede entregar el equipo mientras exista un saldo pendiente de $${roundedBalance.toFixed(2)}.`,
    };
  }
  return { allowed: true };
}

/**
 * Valida el anticipo inicial respecto a la cotización total.
 * Regla: El anticipo no puede ser negativo ni superar la cotización.
 */
export function validateDeposit(
  deposit: number,
  totalQuoted: number
): { valid: boolean; error?: string } {
  if (deposit < 0) {
    return { valid: false, error: 'El anticipo no puede ser un monto negativo.' };
  }
  if (totalQuoted < 0) {
    return { valid: false, error: 'La cotización no puede ser negativa.' };
  }
  if (deposit > totalQuoted) {
    return {
      valid: false,
      error: `El anticipo ($${deposit.toFixed(2)}) no puede superar la cotización ($${totalQuoted.toFixed(2)}).`,
    };
  }
  return { valid: true };
}

/**
 * Valida la modificación de cotización.
 * Regla: La cotización nunca puede bajar por debajo de lo ya cobrado.
 */
export function validateQuotationUpdate(
  newQuoted: number,
  totalPaid: number
): { valid: boolean; error?: string } {
  if (newQuoted < 0) {
    return { valid: false, error: 'La nueva cotización no puede ser negativa.' };
  }
  const roundedQuoted = Math.round(newQuoted * 100) / 100;
  const roundedPaid = Math.round(totalPaid * 100) / 100;
  if (roundedQuoted < roundedPaid) {
    return {
      valid: false,
      error: `La cotización ($${roundedQuoted.toFixed(2)}) no puede ser menor a lo ya cobrado ($${roundedPaid.toFixed(2)}).`,
    };
  }
  return { valid: true };
}

/**
 * Calcula de forma determinista el total cobrado y el saldo pendiente.
 */
export function calculateOrderBalance(
  totalQuoted: number,
  payments: Array<Pick<OrderPayment, 'amount' | 'type'>>
): { amountPaid: number; balanceDue: number } {
  let amountPaid = 0;

  for (const payment of payments) {
    if (payment.type === 'DEPOSIT' || payment.type === 'PAYMENT') {
      amountPaid += payment.amount;
    } else if (payment.type === 'REFUND') {
      amountPaid -= payment.amount;
    }
  }

  amountPaid = Math.round(amountPaid * 100) / 100;
  const total = Math.round(totalQuoted * 100) / 100;
  const rawBalance = total - amountPaid;
  const balanceDue = Math.max(0, Math.round(rawBalance * 100) / 100);

  return { amountPaid, balanceDue };
}

/**
 * Calcula las fechas de inicio y fin de garantía al momento de la entrega.
 * La garantía corre a partir de la fecha de entrega.
 */
export function calculateWarrantyDates(
  deliveredAt: Date,
  warrantyDays = 30
): { startsAt: Date; endsAt: Date } {
  const startsAt = new Date(deliveredAt.getTime());
  const endsAt = new Date(deliveredAt.getTime());
  endsAt.setDate(endsAt.getDate() + warrantyDays);
  return { startsAt, endsAt };
}

/**
 * Formatea el folio consecutivo legible (ej. OS-000123).
 */
export function formatOrderFolio(sequenceNumber: number, prefix = 'OS', digits = 6): string {
  const padded = String(Math.max(1, Math.floor(sequenceNumber))).padStart(digits, '0');
  return `${prefix}-${padded}`;
}

/**
 * Valida si el enlace público de seguimiento aún es accesible.
 * Regla: Funciona mientras la orden esté abierta y hasta 30 días después de cerrarse.
 */
export function isPublicTrackingValid(
  status: ServiceOrderStatus,
  closedAt: Date | null | undefined,
  now: Date = new Date(),
  maxClosedDays = 30
): boolean {
  // Órdenes abiertas siempre tienen enlace válido
  if (status !== 'ENTREGADO' && status !== 'CANCELADO' && status !== 'ABANDONADO') {
    return true;
  }

  // Si la orden está cerrada pero no se registró fecha de cierre, no se expone por seguridad
  if (!closedAt) {
    return false;
  }

  const msInDay = 24 * 60 * 60 * 1000;
  const diffDays = (now.getTime() - closedAt.getTime()) / msInDay;

  return diffDays >= 0 && diffDays <= maxClosedDays;
}

/**
 * Formatea un resumen legible del bien o equipo recibido, adaptable a cualquier nicho
 * (bicicletas, celulares, computadoras, electrodomésticos, relojes, calzado, etc.)
 */
export function formatServiceItemSummary(item: Partial<ServiceItemData> | undefined): string {
  if (!item) return 'Bien / Equipo en servicio';
  const parts: string[] = [];
  if (item.type && item.type.trim()) {
    parts.push(item.type.trim());
  }
  if (item.brand && item.brand.trim()) {
    parts.push(item.brand.trim());
  }
  if (item.model && item.model.trim()) {
    parts.push(item.model.trim());
  }
  let summary = parts.join(' ');
  if (!summary) summary = 'Bien en servicio';
  if (item.color && item.color.trim()) {
    summary += ` (${item.color.trim()})`;
  }
  return summary;
}

const MAX_CUSTOMER_SIGNATURE_CHARS = 250_000;
const SAFE_RASTER_SIGNATURE_RE = /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]{20,}$/;
const SAFE_STROKE_SIGNATURE_RE =
  /^stroke:-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?(?:;-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?){4,1999}$/;

/**
 * Valida la integridad y formato seguro de una firma digital enviada por el cliente.
 * Rechaza SVG crudo / HTML activo y exige data URI raster (PNG/JPEG) o puntos de trazo numéricos acotados.
 */
export function validateCustomerSignature(signatureData?: string | null): {
  valid: boolean;
  reason?: string;
} {
  if (!signatureData || typeof signatureData !== 'string' || signatureData.trim().length === 0) {
    return {
      valid: false,
      reason: 'La firma digital es obligatoria.',
    };
  }

  const trimmed = signatureData.trim();

  if (trimmed.length > MAX_CUSTOMER_SIGNATURE_CHARS) {
    return {
      valid: false,
      reason: 'La firma digital excede el tamaño máximo permitido.',
    };
  }

  const isSafeRasterDataUri = SAFE_RASTER_SIGNATURE_RE.test(trimmed);
  const isSafeStrokePoints = SAFE_STROKE_SIGNATURE_RE.test(trimmed);

  if (!isSafeRasterDataUri && !isSafeStrokePoints) {
    return {
      valid: false,
      reason: 'El formato de la firma digital no es válido. Usa imagen PNG/JPEG o trazo seguro.',
    };
  }

  return { valid: true };
}

/**
 * Filtra los datos de la orden para la proyección pública.
 * NUNCA expone: teléfono, IMEI/serie, notas internas, técnico, piezas ni costos.
 */
export function filterPublicTrackingData(order: ServiceOrder): PublicOrderTracking {
  let daysWaitingPickup: number | undefined = undefined;
  if (order.readyAt) {
    const readyMs = new Date(order.readyAt?.toDate?.() || order.readyAt).getTime();
    if (!isNaN(readyMs)) {
      daysWaitingPickup = Math.max(0, Math.floor((Date.now() - readyMs) / (24 * 60 * 60 * 1000)));
    }
  }

  return {
    folio: order.folio,
    status: order.status,
    itemType: order.device.type || (order.device.category as string) || 'Equipo',
    brand: order.device.brand,
    model: order.device.model,
    customerName: order.customerName,
    totalQuoted: order.totalQuoted,
    amountPaid: order.amountPaid,
    balanceDue: order.balanceDue,
    warrantyDays: order.warrantyDays || 30,
    problemDescription: order.device.problemDescription,
    accessories: order.device.accessories,
    readyAt: order.readyAt,
    daysWaitingPickup,
    termsAccepted: order.termsAccepted,
    termsVersion: order.termsVersion,
    customerSignature: order.customerSignature,
    signedAt: order.signedAt,
    signedByUserName: order.signedByUserName,
    statusHistory: (order.history || [])
      .filter((h) => h.type === 'CREATED' || h.type === 'STATUS_CHANGE' || h.type === 'DELIVERED' || h.type === 'CANCELLED' || h.type === 'ABANDONED_DECLARED')
      .map((h) => ({
        status: (h.metadata?.nextStatus || (h.type === 'CREATED' ? 'RECIBIDO' : order.status)) as ServiceOrderStatus,
        timestamp: h.timestamp,
        label: h.description,
      })),
  };
}

/**
 * Construye el mensaje predefinido para aviso asistido de WhatsApp.
 * No contiene cláusulas legales inventadas; mensaje directo y útil para el cliente.
 */
export function buildWhatsAppNotificationMessage(params: {
  businessName: string;
  customerName: string;
  brand: string;
  model: string;
  folio: string;
  balanceDue: number;
}): string {
  const { businessName, customerName, brand, model, folio, balanceDue } = params;
  const balanceText =
    balanceDue > 0
      ? ` Saldo pendiente por liquidar: $${balanceDue.toFixed(2)}.`
      : ' Tu equipo está totalmente liquidado.';

  return `Hola ${customerName}, tu equipo ${brand} ${model} ya está listo para entrega en ${businessName}. Folio: ${folio}.${balanceText} Puedes pasar a recogerlo en nuestro horario de atención.`;
}

/**
 * Genera el enlace directo de wa.me asegurando que el teléfono solo tenga dígitos
 * y el mensaje esté correctamente codificado.
 */
export function generateWhatsAppLink(rawPhone: string, message: string): string {
  const cleanPhone = rawPhone.replace(/\D/g, '');
  return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`;
}

/**
 * Valida la autorización para asignar un técnico a una orden de servicio.
 * Reglas:
 * - Solo en órdenes abiertas.
 * - Tomar/soltar para sí mismo es permitido para cualquier técnico.
 * - Asignar a otra persona requiere permiso MANAGE_STAFF o rol OWNER/ADMIN.
 * - El asignado debe ser un miembro activo.
 */
export function canAssignTech(params: {
  orderStatus: ServiceOrderStatus;
  currentUserId: string;
  targetTechId?: string | null;
  userRole: string;
  hasManageStaffPermission: boolean;
  targetTechIsActive?: boolean;
}): { allowed: boolean; reason?: string } {
  const {
    orderStatus,
    currentUserId,
    targetTechId,
    userRole,
    hasManageStaffPermission,
    targetTechIsActive,
  } = params;

  if (orderStatus === 'ENTREGADO' || orderStatus === 'CANCELADO') {
    return {
      allowed: false,
      reason: 'No se puede modificar la asignación de una orden cerrada.',
    };
  }

  // Soltar orden (desasignar)
  if (!targetTechId) {
    return { allowed: true };
  }

  // Asignarse a sí mismo
  if (targetTechId === currentUserId) {
    return { allowed: true };
  }

  // Asignar a otra persona
  const isManagerOrOwner =
    userRole === 'OWNER' || userRole === 'ADMIN' || hasManageStaffPermission;

  if (!isManagerOrOwner) {
    return {
      allowed: false,
      reason: 'Se requiere permiso de gestión de equipo para asignar órdenes a otros técnicos.',
    };
  }

  if (targetTechIsActive === false) {
    return {
      allowed: false,
      reason: 'No se puede asignar la orden a un miembro inactivo.',
    };
  }

  return { allowed: true };
}

/**
 * Calcula el costo de piezas y la utilidad real del servicio.
 * Confidencial: solo para uso de administradores y reportes.
 */
export function calculateOrderProfit(
  totalQuoted: number,
  parts: Array<{ unitCost: number; quantity: number }>
): { totalPartsCost: number; netProfit: number } {
  let totalPartsCost = 0;
  for (const part of parts) {
    totalPartsCost += part.unitCost * part.quantity;
  }
  totalPartsCost = Math.round(totalPartsCost * 100) / 100;
  const netProfit = Math.round((totalQuoted - totalPartsCost) * 100) / 100;

  return { totalPartsCost, netProfit };
}

/**
 * Determina si un PDF de orden de servicio debe ser eliminado según la política de retención.
 * Regla:
 * - Los PDF se conservan 30 días.
 * - Si la orden sigue abierta o tiene saldo pendiente, se extiende el plazo (no se borra).
 * - Si está cerrada y liquidada tras 30 días, se marca para eliminación.
 */
export function shouldRetainPdf(params: {
  orderStatus: ServiceOrderStatus;
  balanceDue: number;
  pdfCreatedAt: Date;
  now?: Date;
  retentionDays?: number;
}): { shouldDelete: boolean; extendReason?: string } {
  const {
    orderStatus,
    balanceDue,
    pdfCreatedAt,
    now = new Date(),
    retentionDays = 30,
  } = params;

  const msInDay = 24 * 60 * 60 * 1000;
  const ageInDays = (now.getTime() - pdfCreatedAt.getTime()) / msInDay;

  // Aún dentro del periodo estándar de 30 días
  if (ageInDays <= retentionDays) {
    return { shouldDelete: false };
  }

  // Excedió 30 días: evaluar si se debe extender
  if (orderStatus !== 'ENTREGADO' && orderStatus !== 'CANCELADO') {
    return {
      shouldDelete: false,
      extendReason: 'Plazo extendido: La orden de servicio aún se encuentra abierta.',
    };
  }

  if (balanceDue > 0) {
    return {
      shouldDelete: false,
      extendReason: 'Plazo extendido: La orden de servicio aún presenta saldo pendiente.',
    };
  }

  // Orden cerrada y sin saldo pendiente tras 30 días
  return { shouldDelete: true };
}

export type PickupUrgencyLevel = 'NORMAL' | 'REMINDER' | 'URGENT' | 'EXPIRED';

export interface PickupWaitingPeriodInfo {
  daysWaiting: number;
  remainingDays: number;
  isExpired: boolean;
  urgencyLevel: PickupUrgencyLevel;
  badgeLabel: string;
}

/**
 * Calcula el tiempo de resguardo en espera de recolección para órdenes en estado LISTO.
 * Plazo máximo estándar: 30 días naturales.
 */
export function calculatePickupWaitingPeriod(
  readyAtDate: Date | string | number | null | undefined,
  now: Date = new Date(),
  maxDays = 30
): PickupWaitingPeriodInfo {
  if (!readyAtDate) {
    return {
      daysWaiting: 0,
      remainingDays: maxDays,
      isExpired: false,
      urgencyLevel: 'NORMAL',
      badgeLabel: `0 de ${maxDays} días de resguardo`,
    };
  }

  const readyTime = new Date(readyAtDate).getTime();
  if (isNaN(readyTime)) {
    return {
      daysWaiting: 0,
      remainingDays: maxDays,
      isExpired: false,
      urgencyLevel: 'NORMAL',
      badgeLabel: `0 de ${maxDays} días de resguardo`,
    };
  }

  const msInDay = 24 * 60 * 60 * 1000;
  const daysWaiting = Math.max(0, Math.floor((now.getTime() - readyTime) / msInDay));
  const remainingDays = Math.max(0, maxDays - daysWaiting);
  const isExpired = daysWaiting >= maxDays;

  let urgencyLevel: PickupUrgencyLevel = 'NORMAL';
  let badgeLabel = `${daysWaiting} de ${maxDays} días de espera`;

  if (isExpired) {
    urgencyLevel = 'EXPIRED';
    badgeLabel = `Plazo vencido (${daysWaiting} días) - Sujeto a venta`;
  } else if (daysWaiting >= 25) {
    urgencyLevel = 'URGENT';
    badgeLabel = `Aviso Urgente: ${remainingDays} días restantes`;
  } else if (daysWaiting >= 15) {
    urgencyLevel = 'REMINDER';
    badgeLabel = `Recordatorio: ${daysWaiting} días en taller`;
  }

  return {
    daysWaiting,
    remainingDays,
    isExpired,
    urgencyLevel,
    badgeLabel,
  };
}

/**
 * Valida si una orden es elegible para ser declarada formalmente en abandono para venta.
 * Regla: Debe estar en estado LISTO y haber superado los 30 días de espera.
 */
export function canDeclareAbandoned(
  order: { status: ServiceOrderStatus; readyAt?: any },
  now: Date = new Date(),
  maxDays = 30
): { allowed: boolean; daysWaiting: number; reason?: string } {
  if (order.status !== 'LISTO') {
    return {
      allowed: false,
      daysWaiting: 0,
      reason: 'Solo órdenes en estado LISTO (pendientes de recolección) pueden declararse en abandono.',
    };
  }

  if (!order.readyAt) {
    return {
      allowed: false,
      daysWaiting: 0,
      reason: 'La orden no tiene registrada la fecha en que quedó lista.',
    };
  }

  const readyTime = new Date(order.readyAt?.toDate?.() || order.readyAt).getTime();
  if (isNaN(readyTime)) {
    return {
      allowed: false,
      daysWaiting: 0,
      reason: 'Fecha de equipo listo inválida.',
    };
  }

  const msInDay = 24 * 60 * 60 * 1000;
  const daysWaiting = Math.max(0, Math.floor((now.getTime() - readyTime) / msInDay));

  if (daysWaiting < maxDays) {
    return {
      allowed: false,
      daysWaiting,
      reason: `El periodo de espera aún no vence. Faltan ${maxDays - daysWaiting} días para cumplir los ${maxDays} días de resguardo.`,
    };
  }

  return {
    allowed: true,
    daysWaiting,
  };
}

export type NotificationMilestone = 'INITIAL' | 'REMINDER_15' | 'URGENT_25' | 'ABANDONMENT_30' | 'CUSTOM';

/**
 * Genera el mensaje automatizado de recolección según el hito de los 30 días de resguardo.
 * Funciona de forma agnóstica para cualquier nicho o bien recibido.
 */
export function buildPickupNotificationMessage(params: {
  businessName: string;
  customerName: string;
  brand: string;
  model: string;
  itemType?: string;
  itemSummary?: string;
  folio: string;
  balanceDue: number;
  milestone: NotificationMilestone;
  customNote?: string;
  daysWaiting?: number;
  remainingDays?: number;
}): string {
  const {
    businessName,
    customerName,
    brand,
    model,
    itemType,
    itemSummary,
    folio,
    balanceDue,
    milestone,
    customNote,
  } = params;

  const targetName = itemSummary || `${itemType ? itemType + ' ' : 'equipo '}${brand} ${model}`.trim();

  const balanceText =
    balanceDue > 0
      ? ` Saldo pendiente por liquidar: $${balanceDue.toFixed(2)}.`
      : ` Tu bien está totalmente liquidado.`;

  switch (milestone) {
    case 'INITIAL':
      return `Hola ${customerName}, tu ${targetName} (Folio: ${folio}) ya está listo para entrega en ${businessName}.${balanceText} Cuentas con 30 días naturales de resguardo para recogerlo antes de aplicar la política de retención y venta por abandono.`;

    case 'REMINDER_15':
      return `Recordatorio: Hola ${customerName}, tu ${targetName} (Folio: ${folio}) lleva 15 días listo para entrega en ${businessName}.${balanceText} Te restan 15 días naturales de resguardo gratuito para acudir por él.`;

    case 'URGENT_25':
      return `AVISO URGENTE: Hola ${customerName}, tu ${targetName} (Folio: ${folio}) tiene 25 días listo en ${businessName}.${balanceText} Únicamente restan 5 días naturales para recogerlo. Conforme a las Políticas y Términos aceptados, al día 30 el bien pasará a disposición y venta para recuperar costos de refacciones y almacenaje.`;

    case 'ABANDONMENT_30':
      return `NOTIFICACIÓN DE ABANDONO: Hola ${customerName}, ha vencido el plazo legal de 30 días naturales sin retiro de tu ${targetName} (Folio: ${folio}) en ${businessName}. Conforme a la Cláusula de Retención y Abandono aceptada al ingreso, el bien pasa a disposición del taller para su venta a fin de recuperar costos invertidos.`;

    case 'CUSTOM':
      return `Hola ${customerName}, te contactamos de ${businessName} sobre tu ${targetName} (Folio: ${folio}).${balanceText} ${customNote || 'Puedes pasar a recogerlo en nuestro horario de atención.'}`;

    default:
      return `Hola ${customerName}, tu ${targetName} (Folio: ${folio}) ya está listo para entrega en ${businessName}.${balanceText}`;
  }
}

/**
 * Genera contenido estructurado para notificaciones en el chat interno de la plataforma.
 * Permite al cliente abrir directamente su nota de remisión y firmar si está pendiente.
 */
export function buildServiceOrderChatContent(params: {
  businessName: string;
  customerName: string;
  folio: string;
  itemSummary: string;
  status: ServiceOrderStatus;
  totalQuoted: number;
  amountPaid: number;
  balanceDue: number;
  termsAccepted: boolean;
  actionRequired?: 'SIGN_TERMS' | 'VIEW_NOTE' | 'PICKUP_READY' | 'ABANDONMENT_ALERT';
  milestone?: NotificationMilestone;
  daysWaiting?: number;
  remainingDays?: number;
}): { title: string; body: string; callToAction: string } {
  const {
    businessName,
    customerName,
    folio,
    itemSummary,
    status,
    balanceDue,
    termsAccepted,
    actionRequired,
    milestone,
    daysWaiting = 0,
    remainingDays = 30,
  } = params;

  // Si requiere firma de términos al recibir:
  if (!termsAccepted || actionRequired === 'SIGN_TERMS') {
    return {
      title: `Orden Recibida • ${folio}`,
      body: `¡Hola ${customerName}! Hemos recibido tu ${itemSummary} en ${businessName}. Para iniciar el trabajo técnico de inmediato, por favor revisa el diagnóstico inicial y firma digitalmente aceptando la Nota de Remisión y las Políticas de Servicio (incluyendo garantía y plazo de 30 días de resguardo).`,
      callToAction: 'Firmar Nota de Remisión',
    };
  }

  // Si está en proceso
  if (status === 'EN_PROCESO') {
    return {
      title: `Servicio en Proceso • ${folio}`,
      body: `Tu ${itemSummary} ha ingresado a la mesa de trabajo técnico en ${businessName}. Te notificaremos en cuanto concluyan las pruebas de calidad y esté listo para entrega.`,
      callToAction: 'Ver Nota y Progreso',
    };
  }

  // Si está listo para entrega o en recordatorios
  if (status === 'LISTO') {
    const balanceText = balanceDue > 0
      ? `Saldo pendiente por liquidar: $${balanceDue.toFixed(2)}.`
      : 'Totalmente liquidado.';

    if (milestone === 'ABANDONMENT_30' || daysWaiting >= 30) {
      return {
        title: `Vencimiento de Resguardo • ${folio}`,
        body: `Ha vencido el plazo máximo de 30 días de resguardo para tu ${itemSummary} en ${businessName}. ${balanceText} Conforme a los términos firmados, el bien entra en fase de recuperación de costos. Por favor comunícate a la brevedad.`,
        callToAction: 'Ver Nota de Remisión',
      };
    }

    if (milestone === 'URGENT_25' || daysWaiting >= 25) {
      return {
        title: `Aviso Urgente de Retiro • ${folio}`,
        body: `Tu ${itemSummary} lleva ${daysWaiting} días listo en ${businessName}. Restan únicamente ${remainingDays} días para que venza el plazo de resguardo legal a 30 días. ${balanceText}`,
        callToAction: 'Ver Nota y Ubicación',
      };
    }

    return {
      title: `Equipo Listo para Entrega • ${folio}`,
      body: `¡Excelentes noticias ${customerName}! El servicio de tu ${itemSummary} ha concluido exitosamente y ya puedes pasar a recogerlo en ${businessName}. ${balanceText} Cuentas con 30 días naturales de resguardo gratuito.`,
      callToAction: 'Ver Nota de Remisión',
    };
  }

  // Entregado
  if (status === 'ENTREGADO') {
    return {
      title: `Servicio Entregado • ${folio}`,
      body: `Tu ${itemSummary} ha sido entregado exitosamente. Tu garantía de 30 días naturales comienza a partir de hoy. Conserva tu Nota de Remisión digital para cualquier aclaración o cobertura.`,
      callToAction: 'Descargar Nota Firmada',
    };
  }

  // Cancelado
  if (status === 'CANCELADO') {
    return {
      title: `Orden Cancelada • ${folio}`,
      body: `La orden de servicio ${folio} para tu ${itemSummary} ha sido cancelada. Puedes consultar el detalle y comprobante de reembolso en tu nota digital.`,
      callToAction: 'Ver Detalle',
    };
  }

  return {
    title: `Actualización de Servicio • ${folio}`,
    body: `Hay una actualización en tu orden de servicio ${folio} (${itemSummary}) en ${businessName}.`,
    callToAction: 'Ver Nota',
  };
}
