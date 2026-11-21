import {
  ServiceOrderStatus,
  ServiceOrder,
  PublicOrderTracking,
  OrderPayment,
  OrderPart,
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

  if (current === 'ENTREGADO' || current === 'CANCELADO') {
    return {
      allowed: false,
      reason: `Una orden en estado ${current} es final y no se puede reabrir ni modificar.`,
    };
  }

  if (next === 'CANCELADO') {
    // Cancelable desde cualquier estado previo a ENTREGADO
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
      return {
        allowed: false,
        reason: 'Desde LISTO la orden solo puede avanzar a ENTREGADO o cancelarse.',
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
  if (status !== 'ENTREGADO' && status !== 'CANCELADO') {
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
 * Filtra los datos de la orden para la proyección pública.
 * NUNCA expone: teléfono, IMEI/serie, notas internas, técnico, piezas ni costos.
 */
export function filterPublicTrackingData(order: ServiceOrder): PublicOrderTracking {
  return {
    status: order.status,
    brand: order.device.brand,
    model: order.device.model,
    customerName: order.customerName,
    balanceDue: order.balanceDue,
    statusHistory: (order.history || [])
      .filter((h) => h.type === 'CREATED' || h.type === 'STATUS_CHANGE' || h.type === 'DELIVERED' || h.type === 'CANCELLED')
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
