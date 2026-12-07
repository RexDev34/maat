import { db } from './firebase';
import {
  collection,
  doc,
  runTransaction,
  serverTimestamp,
  getDocs,
  getDoc,
  query,
  orderBy,
  limit,
  where,
  deleteDoc,
  setDoc,
  Timestamp,
} from 'firebase/firestore';
import {
  ServiceOrder,
  ServiceOrderStatus,
  OrderPayment,
  OrderPart,
  OrderEvent,
  OrderFinancials,
  DeviceData,
  ServiceOrderPaymentMethod,
  NotificationMilestone,
  AIMessage,
  AIConversation,
  CashShift,
} from '@maat/types';
import {
  canTransitionStatus,
  canDeliverOrder,
  validateDeposit,
  formatOrderFolio,
  calculateWarrantyDates,
  canAssignTech,
  calculateOrderProfit,
  formatServiceItemSummary,
  validateCustomerSignature,
  buildServiceOrderChatContent,
} from '@maat/core';
import { getCachedData, invalidateCache, peekCachedData, updateCachedData } from './cache';
import { createNotification } from './notifications';
import type { Product } from './inventory';

async function resolveOpenCashShiftRef(businessId: string) {
  const cachedShift = peekCachedData<CashShift | null>(
    `cash_shift_active_${businessId}`,
    2 * 60 * 1000
  );
  if (cachedShift?.id) {
    return doc(db, `businesses/${businessId}/cashShifts`, cachedShift.id);
  }
  const shiftsRef = collection(db, `businesses/${businessId}/cashShifts`);
  const q = query(shiftsRef, where('status', '==', 'OPEN'), limit(1));
  const shiftsSnap = await getDocs(q);
  return !shiftsSnap.empty ? shiftsSnap.docs[0].ref : null;
}

export interface CreateServiceOrderInput {
  customerId: string;
  customerName: string;
  customerPhone?: string;
  customerEmail?: string;
  consentWhatsApp: boolean;
  device: DeviceData;
  serviceId?: string;
  serviceName?: string;
  suggestedPrice?: number;
  totalQuoted: number;
  deposit?: number;
  depositPaymentMethod?: ServiceOrderPaymentMethod;
  warrantyDays?: number;
  estimatedDeliveryAt?: Date | string | null;
  termsAccepted?: boolean;
  termsAcceptedAt?: any;
  termsVersion?: string;
}

/**
 * Obtiene el documento de estadísticas para el día actual o lo prepara para actualizar.
 */
function getTodayPeriodKey(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `day:${year}-${month}-${day}`;
}

/**
 * Genera un token aleatorio criptográfico (CSPRNG) de alta entropía para seguimiento público.
 */
function generateRandomTrackingToken(): string {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  const length = 32;
  const randomBytes = new Uint8Array(length);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(randomBytes);
  } else {
    throw new Error('Web Crypto CSPRNG is required to generate secure tracking tokens.');
  }
  let token = '';
  for (let i = 0; i < length; i++) {
    token += chars.charAt(randomBytes[i] % chars.length);
  }
  return token;
}

/**
 * 1. Crea una orden de servicio de forma atómica:
 * - Genera folio consecutivo legible (ej. OS-000123).
 * - Registra la orden en estado RECIBIDO.
 * - Registra el anticipo (si existe) y lo suma atómicamente al turno de caja abierto y estadísticas.
 * - Registra el token de seguimiento público.
 */
export async function createServiceOrder(
  businessId: string,
  input: CreateServiceOrderInput,
  userId: string,
  userName: string
): Promise<{ orderId: string; folio: string; publicTrackingToken: string }> {
  if (!businessId) throw new Error('ID de negocio requerido.');

  const deposit = input.deposit || 0;
  const depositValidation = validateDeposit(deposit, input.totalQuoted);
  if (!depositValidation.valid) {
    throw new Error(depositValidation.error || 'Anticipo inválido.');
  }

  // Resolve cash shift reference outside transaction to prevent repeated queries on retries
  const preResolvedShiftRef = deposit > 0 ? await resolveOpenCashShiftRef(businessId) : null;

  const result = await runTransaction(db, async (transaction) => {
    const metadataRef = doc(db, `businesses/${businessId}/metadata`, 'serviceOrders');
    const statsPeriod = getTodayPeriodKey();
    const statsRef = doc(db, `businesses/${businessId}/stats`, statsPeriod);

    const [metadataSnap, activeShiftDoc, statsSnap] = await Promise.all([
      transaction.get(metadataRef),
      preResolvedShiftRef ? transaction.get(preResolvedShiftRef) : Promise.resolve(null),
      transaction.get(statsRef),
    ]);

    let nextFolioNumber = 1;
    if (metadataSnap.exists()) {
      nextFolioNumber = (metadataSnap.data().lastFolio || 0) + 1;
    }
    const folio = formatOrderFolio(nextFolioNumber);

    // 4. Preparar pagos iniciales y saldo
    const payments: OrderPayment[] = [];
    if (deposit > 0) {
      payments.push({
        id: `pay_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        type: 'DEPOSIT',
        amount: deposit,
        paymentMethod: input.depositPaymentMethod || 'CASH',
        registeredBy: userId,
        registeredByName: userName,
        createdAt: new Date(),
        notes: 'Anticipo de recepción',
        shiftId: activeShiftDoc?.id || undefined,
      });
    }

    const amountPaid = deposit;
    const balanceDue = Math.max(0, input.totalQuoted - amountPaid);
    const trackingToken = generateRandomTrackingToken();

    // 5. Historial inicial
    const initialHistory: OrderEvent[] = [
      {
        id: `evt_${Date.now()}_1`,
        type: 'CREATED',
        description: `Orden recibida en mostrador con folio ${folio}`,
        byUserId: userId,
        byUserName: userName,
        timestamp: new Date(),
        metadata: {
          folio,
          device: `${input.device.brand} ${input.device.model}`,
          initialDeposit: deposit,
        },
      },
    ];

    if (deposit > 0) {
      initialHistory.push({
        id: `evt_${Date.now()}_2`,
        type: 'PAYMENT_RECEIVED',
        description: `Anticipo recibido de $${deposit.toFixed(2)} (${input.depositPaymentMethod || 'CASH'})`,
        byUserId: userId,
        byUserName: userName,
        timestamp: new Date(),
      });
    }

    // 6. Crear documento de la orden
    const orderCollectionRef = doc(collection(db, `businesses/${businessId}/serviceOrders`));
    const newOrderData: ServiceOrder = {
      id: orderCollectionRef.id,
      businessId,
      folio,
      folioNumber: nextFolioNumber,
      customerId: input.customerId,
      customerName: input.customerName,
      customerPhone: input.customerPhone || '',
      customerEmail: input.customerEmail || '',
      consentWhatsApp: input.consentWhatsApp,
      device: input.device,
      serviceId: input.serviceId || undefined,
      serviceName: input.serviceName || undefined,
      suggestedPrice: input.suggestedPrice || undefined,
      totalQuoted: input.totalQuoted,
      amountPaid,
      balanceDue,
      payments,
      status: 'RECIBIDO',
      parts: [],
      publicTrackingToken: trackingToken,
      publicTrackingTokenCreatedAt: new Date(),
      warrantyDays: input.warrantyDays || 30,
      ...(input.estimatedDeliveryAt
        ? {
            estimatedDeliveryAt:
              input.estimatedDeliveryAt instanceof Date
                ? input.estimatedDeliveryAt
                : new Date(input.estimatedDeliveryAt),
          }
        : {}),
      termsAccepted: input.termsAccepted ?? true,
      termsAcceptedAt: input.termsAcceptedAt || new Date(),
      termsVersion: input.termsVersion || '2026.1',
      history: initialHistory,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    // 7. Persistir en la transacción
    transaction.set(orderCollectionRef, newOrderData);
    transaction.set(metadataRef, { lastFolio: nextFolioNumber }, { merge: true });

    // 8. Crear lookup para seguimiento público
    const trackingRef = doc(db, 'publicTracking', trackingToken);
    transaction.set(trackingRef, {
      businessId,
      orderId: orderCollectionRef.id,
      createdAt: serverTimestamp(),
    });

    // 9. Actualizar turno de caja atómicamente si hubo anticipo
    if (deposit > 0 && activeShiftDoc && activeShiftDoc.exists() && activeShiftDoc.data().status === 'OPEN') {
      const shiftData = activeShiftDoc.data();
      const newBalance = (shiftData.currentBalance || 0) + deposit;
      const newServiceIncome = (shiftData.serviceIncome || 0) + deposit;
      const movements = shiftData.movements || [];

      movements.push({
        id: `mov_${Date.now()}`,
        type: 'DEPOSIT',
        amount: deposit,
        orderId: orderCollectionRef.id,
        notes: `Anticipo orden ${folio}`,
        createdAt: new Date(),
      });

      transaction.update(activeShiftDoc.ref, {
        currentBalance: newBalance,
        serviceIncome: newServiceIncome,
        movements,
        updatedAt: serverTimestamp(),
      });
    }

    // 10. Actualizar estadísticas diarias
    if (statsSnap.exists()) {
      const currentStats = statsSnap.data();
      transaction.update(statsRef, {
        serviceIncome: (currentStats.serviceIncome || 0) + deposit,
        serviceOrdersCount: (currentStats.serviceOrdersCount || 0) + 1,
        updatedAt: serverTimestamp(),
      });
    } else {
      transaction.set(statsRef, {
        period: statsPeriod,
        serviceIncome: deposit,
        serviceOrdersCount: 1,
        salesCount: 0,
        salesTotal: 0,
        updatedAt: serverTimestamp(),
      });
    }

    return {
      orderId: orderCollectionRef.id,
      folio,
      publicTrackingToken: trackingToken,
    };
  });

  // Notificación y limpieza de caché
  createNotification(
    businessId,
    'SERVICE_ORDER',
    'Nueva orden de servicio',
    `Se recibió el bien ${input.device.brand} ${input.device.model} (${result.folio}).`,
    `/admin/service-orders/${result.orderId}`
  );
  invalidateCache(`service_orders_${businessId}`);

  // Disparar notificación al chat interno de la plataforma para que el cliente firme su nota
  sendServiceOrderChatNotification({
    businessId,
    order: {
      id: result.orderId,
      businessId,
      folio: result.folio,
      folioNumber: 0,
      customerId: input.customerId,
      customerName: input.customerName,
      customerPhone: input.customerPhone,
      customerEmail: input.customerEmail,
      consentWhatsApp: input.consentWhatsApp,
      device: input.device,
      totalQuoted: input.totalQuoted,
      amountPaid: deposit,
      balanceDue: input.totalQuoted - deposit,
      status: 'RECIBIDO',
      termsAccepted: !!input.termsAccepted,
      publicTrackingToken: result.publicTrackingToken,
      history: [],
      parts: [],
      payments: [],
      warrantyDays: input.warrantyDays || 30,
      publicTrackingTokenCreatedAt: new Date(),
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    actionRequired: input.termsAccepted ? 'VIEW_NOTE' : 'SIGN_TERMS',
  }).catch((err) => console.error('Error dispatching initial chat notification:', err));

  return result;
}

/**
 * 2. Asigna o libera un técnico en una orden de servicio.
 * Si se solicita o empieza trabajo, avanza a EN_PROCESO.
 */
export async function assignTechnician(
  businessId: string,
  orderId: string,
  targetTechId: string | null,
  targetTechName: string | null,
  currentUserId: string,
  currentUserName: string,
  userRole: string,
  hasManageStaffPermission: boolean,
  targetTechIsActive: boolean = true,
  startWork: boolean = false
): Promise<void> {
  const orderRef = doc(db, `businesses/${businessId}/serviceOrders`, orderId);

  await runTransaction(db, async (transaction) => {
    const orderSnap = await transaction.get(orderRef);
    if (!orderSnap.exists()) throw new Error('Orden de servicio no encontrada.');

    const order = orderSnap.data() as ServiceOrder;

    // Validación de permisos
    const assignCheck = canAssignTech({
      orderStatus: order.status,
      currentUserId,
      targetTechId,
      userRole,
      hasManageStaffPermission,
      targetTechIsActive,
    });

    if (!assignCheck.allowed) {
      throw new Error(assignCheck.reason || 'No autorizado para asignar esta orden.');
    }

    const history = order.history || [];
    const updates: any = {
      assignedTechId: targetTechId || null,
      assignedTechName: targetTechName || null,
      updatedAt: serverTimestamp(),
    };

    if (targetTechId) {
      history.push({
        id: `evt_${Date.now()}_assign`,
        type: 'TECH_ASSIGNED',
        description: `Técnico asignado: ${targetTechName}`,
        byUserId: currentUserId,
        byUserName: currentUserName,
        timestamp: new Date(),
        metadata: { techId: targetTechId, techName: targetTechName },
      });
    } else {
      history.push({
        id: `evt_${Date.now()}_unassign`,
        type: 'TECH_UNASSIGNED',
        description: 'Técnico desasignado de la orden',
        byUserId: currentUserId,
        byUserName: currentUserName,
        timestamp: new Date(),
      });
    }

    // Si se pasa a EN_PROCESO al iniciar el trabajo
    if (startWork && order.status === 'RECIBIDO') {
      const transitionCheck = canTransitionStatus(order.status, 'EN_PROCESO');
      if (transitionCheck.allowed) {
        updates.status = 'EN_PROCESO';
        history.push({
          id: `evt_${Date.now()}_status`,
          type: 'STATUS_CHANGE',
          description: 'Orden en proceso de reparación',
          byUserId: currentUserId,
          byUserName: currentUserName,
          timestamp: new Date(),
          metadata: { previousStatus: order.status, nextStatus: 'EN_PROCESO' },
        });
      }
    }

    updates.history = history;
    transaction.update(orderRef, updates);
  });

  invalidateCache(`service_orders_${businessId}`);
  invalidateCache(`service_order_${orderId}`);
}

/**
 * 3. Agrega una pieza del inventario a la orden:
 * - Descuenta el stock atómicamente.
 * - Registra movimiento de inventario SERVICE_CONSUMPTION.
 * - Guarda el costo en documento confidencial financials/costs (solo visible para admin).
 * - En la orden visible, se guarda sin costo.
 */
export async function addPartToOrder(
  businessId: string,
  orderId: string,
  productId: string,
  quantity: number,
  userId: string,
  userName: string
): Promise<void> {
  if (quantity <= 0) throw new Error('La cantidad debe ser mayor a 0.');

  const orderRef = doc(db, `businesses/${businessId}/serviceOrders`, orderId);
  const productRef = doc(db, `businesses/${businessId}/products`, productId);
  const financialsRef = doc(
    db,
    `businesses/${businessId}/serviceOrders/${orderId}/financials`,
    'costs'
  );

  let committedNewStock: number | null = null;

  await runTransaction(db, async (transaction) => {
    const [orderSnap, productSnap, financialsSnap] = await Promise.all([
      transaction.get(orderRef),
      transaction.get(productRef),
      transaction.get(financialsRef),
    ]);

    if (!orderSnap.exists()) throw new Error('Orden no encontrada.');
    if (!productSnap.exists()) throw new Error('Pieza de inventario no encontrada.');

    const order = orderSnap.data() as ServiceOrder;
    if (order.status === 'ENTREGADO' || order.status === 'CANCELADO') {
      throw new Error('No se pueden agregar piezas a una orden cerrada.');
    }

    const product = productSnap.data();
    if (product.stock < quantity) {
      throw new Error(
        `Stock insuficiente para ${product.name}. Disponible: ${product.stock}, Solicitado: ${quantity}.`
      );
    }

    // 1. Descontar stock
    const newStock = product.stock - quantity;
    committedNewStock = newStock;
    transaction.update(productRef, {
      stock: newStock,
      updatedAt: serverTimestamp(),
    });

    // 2. Registrar movimiento de inventario
    const movementRef = doc(collection(db, `businesses/${businessId}/inventoryMovements`));
    transaction.set(movementRef, {
      id: movementRef.id,
      productId,
      productName: product.name,
      type: 'SERVICE_CONSUMPTION',
      quantity,
      orderId,
      orderFolio: order.folio,
      byUserId: userId,
      byUserName: userName,
      createdAt: serverTimestamp(),
    });

    // 3. Actualizar piezas de la orden (SIN COSTOS)
    const parts: OrderPart[] = [...(order.parts || [])];
    const existingIndex = parts.findIndex((p) => p.productId === productId);
    if (existingIndex >= 0) {
      parts[existingIndex] = {
        ...parts[existingIndex],
        quantity: parts[existingIndex].quantity + quantity,
      };
    } else {
      parts.push({
        productId,
        productName: product.name,
        quantity,
        addedAt: new Date(),
        addedBy: userId,
        addedByName: userName,
      });
    }

    // 4. Actualizar documento confidencial de costos
    const unitCost = product.cost || 0;
    const existingCosts: OrderFinancials = financialsSnap.exists()
      ? (financialsSnap.data() as OrderFinancials)
      : {
          orderId,
          businessId,
          partsCost: [],
          totalPartsCost: 0,
          totalQuoted: order.totalQuoted,
          totalCollected: order.amountPaid,
          netProfit: order.totalQuoted,
          updatedAt: new Date(),
        };

    const costList = [...(existingCosts.partsCost || [])];
    const costIndex = costList.findIndex((c) => c.productId === productId);
    if (costIndex >= 0) {
      const updatedQty = costList[costIndex].quantity + quantity;
      costList[costIndex] = {
        ...costList[costIndex],
        quantity: updatedQty,
        totalCost: updatedQty * unitCost,
      };
    } else {
      costList.push({
        productId,
        productName: product.name,
        quantity,
        unitCost,
        totalCost: quantity * unitCost,
      });
    }

    const { totalPartsCost, netProfit } = calculateOrderProfit(order.totalQuoted, costList);
    transaction.set(
      financialsRef,
      {
        orderId,
        businessId,
        partsCost: costList,
        totalPartsCost,
        totalQuoted: order.totalQuoted,
        totalCollected: order.amountPaid,
        netProfit,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );

    // 5. Historial de la orden (sin mostrar montos de costo)
    const history = order.history || [];
    history.push({
      id: `evt_${Date.now()}_part`,
      type: 'PART_ADDED',
      description: `Pieza agregada: ${product.name} (x${quantity})`,
      byUserId: userId,
      byUserName: userName,
      timestamp: new Date(),
      metadata: { productId, quantity },
    });

    transaction.update(orderRef, {
      parts,
      history,
      updatedAt: serverTimestamp(),
    });
  });

  invalidateCache(`service_orders_${businessId}`);
  invalidateCache(`service_order_${orderId}`);
  invalidateCache(`order_financials_${orderId}`);
  if (committedNewStock !== null) {
    const nextStock = committedNewStock;
    updateCachedData<Product[]>(`products_${businessId}`, (list) =>
      list.map((p) => (p.id === productId ? { ...p, stock: nextStock, updatedAt: new Date() } : p))
    );
  } else {
    invalidateCache(`products_${businessId}`);
  }
  invalidateCache(`dashboard_low_stock_${businessId}`);
}

/**
 * 4. Remueve una pieza de la orden y devuelve el stock al inventario.
 */
export async function removePartFromOrder(
  businessId: string,
  orderId: string,
  productId: string,
  quantityToRemove: number,
  userId: string,
  userName: string
): Promise<void> {
  const orderRef = doc(db, `businesses/${businessId}/serviceOrders`, orderId);
  const productRef = doc(db, `businesses/${businessId}/products`, productId);
  const financialsRef = doc(
    db,
    `businesses/${businessId}/serviceOrders/${orderId}/financials`,
    'costs'
  );

  let committedRestoredStock: number | null = null;

  await runTransaction(db, async (transaction) => {
    const [orderSnap, productSnap, financialsSnap] = await Promise.all([
      transaction.get(orderRef),
      transaction.get(productRef),
      transaction.get(financialsRef),
    ]);

    if (!orderSnap.exists()) throw new Error('Orden no encontrada.');
    const order = orderSnap.data() as ServiceOrder;
    if (order.status === 'ENTREGADO' || order.status === 'CANCELADO') {
      throw new Error('No se pueden modificar piezas en una orden cerrada.');
    }

    const parts = [...(order.parts || [])];
    const partIndex = parts.findIndex((p) => p.productId === productId);
    if (partIndex === -1) throw new Error('La pieza no está asociada a esta orden.');

    const currentPart = parts[partIndex];
    const actualRemoveQty = Math.min(currentPart.quantity, quantityToRemove);

    // 1. Devolver stock si el producto aún existe
    if (productSnap.exists()) {
      const product = productSnap.data();
      const restoredStock = product.stock + actualRemoveQty;
      committedRestoredStock = restoredStock;
      transaction.update(productRef, {
        stock: restoredStock,
        updatedAt: serverTimestamp(),
      });
    }

    // 2. Movimiento de inventario de devolución
    const movementRef = doc(collection(db, `businesses/${businessId}/inventoryMovements`));
    transaction.set(movementRef, {
      id: movementRef.id,
      productId,
      productName: currentPart.productName,
      type: 'SERVICE_RETURN',
      quantity: actualRemoveQty,
      orderId,
      orderFolio: order.folio,
      byUserId: userId,
      byUserName: userName,
      createdAt: serverTimestamp(),
    });

    // 3. Actualizar arreglo de piezas en la orden
    if (currentPart.quantity <= actualRemoveQty) {
      parts.splice(partIndex, 1);
    } else {
      parts[partIndex] = {
        ...currentPart,
        quantity: currentPart.quantity - actualRemoveQty,
      };
    }

    // 4. Actualizar financials/costs
    if (financialsSnap.exists()) {
      const finData = financialsSnap.data() as OrderFinancials;
      const costList = [...(finData.partsCost || [])];
      const costIdx = costList.findIndex((c) => c.productId === productId);
      if (costIdx >= 0) {
        if (costList[costIdx].quantity <= actualRemoveQty) {
          costList.splice(costIdx, 1);
        } else {
          const updatedQty = costList[costIdx].quantity - actualRemoveQty;
          costList[costIdx] = {
            ...costList[costIdx],
            quantity: updatedQty,
            totalCost: updatedQty * costList[costIdx].unitCost,
          };
        }
      }
      const { totalPartsCost, netProfit } = calculateOrderProfit(order.totalQuoted, costList);
      transaction.update(financialsRef, {
        partsCost: costList,
        totalPartsCost,
        netProfit,
        updatedAt: serverTimestamp(),
      });
    }

    // 5. Historial
    const history = order.history || [];
    history.push({
      id: `evt_${Date.now()}_part_rem`,
      type: 'PART_REMOVED',
      description: `Pieza devuelta al inventario: ${currentPart.productName} (x${actualRemoveQty})`,
      byUserId: userId,
      byUserName: userName,
      timestamp: new Date(),
    });

    transaction.update(orderRef, {
      parts,
      history,
      updatedAt: serverTimestamp(),
    });
  });

  invalidateCache(`service_orders_${businessId}`);
  invalidateCache(`service_order_${orderId}`);
  invalidateCache(`order_financials_${orderId}`);
  if (committedRestoredStock !== null) {
    const nextStock = committedRestoredStock;
    updateCachedData<Product[]>(`products_${businessId}`, (list) =>
      list.map((p) => (p.id === productId ? { ...p, stock: nextStock, updatedAt: new Date() } : p))
    );
  } else {
    invalidateCache(`products_${businessId}`);
  }
  invalidateCache(`dashboard_low_stock_${businessId}`);
}

/**
 * 5. Registra un abono a la orden:
 * - Reduce saldo pendiente y aumenta total pagado.
 * - Suma de forma atómica al turno de caja abierto y estadísticas.
 */
export async function addOrderPayment(
  businessId: string,
  orderId: string,
  amount: number,
  paymentMethod: ServiceOrderPaymentMethod,
  userId: string,
  userName: string,
  notes?: string
): Promise<void> {
  if (amount <= 0) throw new Error('El monto del abono debe ser mayor a 0.');

  const orderRef = doc(db, `businesses/${businessId}/serviceOrders`, orderId);
  const preResolvedShiftRef = await resolveOpenCashShiftRef(businessId);
  const statsPeriod = getTodayPeriodKey();
  const statsRef = doc(db, `businesses/${businessId}/stats`, statsPeriod);

  await runTransaction(db, async (transaction) => {
    const [orderSnap, activeShiftDoc, statsSnap] = await Promise.all([
      transaction.get(orderRef),
      preResolvedShiftRef ? transaction.get(preResolvedShiftRef) : Promise.resolve(null),
      transaction.get(statsRef),
    ]);
    if (!orderSnap.exists()) throw new Error('Orden no encontrada.');

    const order = orderSnap.data() as ServiceOrder;
    if (order.status === 'ENTREGADO' || order.status === 'CANCELADO') {
      throw new Error('No se pueden registrar pagos en órdenes cerradas.');
    }

    if (amount > order.balanceDue) {
      throw new Error(
        `El abono ($${amount.toFixed(2)}) supera el saldo pendiente ($${order.balanceDue.toFixed(2)}).`
      );
    }

    // 3. Crear registro de pago
    const paymentId = `pay_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const newPayment: OrderPayment = {
      id: paymentId,
      type: 'PAYMENT',
      amount,
      paymentMethod,
      registeredBy: userId,
      registeredByName: userName,
      createdAt: new Date(),
      notes: notes || 'Abono a orden de servicio',
      shiftId: activeShiftDoc?.id || undefined,
    };

    const newAmountPaid = Math.round((order.amountPaid + amount) * 100) / 100;
    const newBalanceDue = Math.max(0, Math.round((order.totalQuoted - newAmountPaid) * 100) / 100);

    const history = order.history || [];
    history.push({
      id: `evt_${Date.now()}_pay`,
      type: 'PAYMENT_RECEIVED',
      description: `Abono recibido de $${amount.toFixed(2)} (${paymentMethod})`,
      byUserId: userId,
      byUserName: userName,
      timestamp: new Date(),
      metadata: { amount, newBalanceDue },
    });

    // 4. Actualizar orden
    transaction.update(orderRef, {
      amountPaid: newAmountPaid,
      balanceDue: newBalanceDue,
      payments: [...(order.payments || []), newPayment],
      history,
      updatedAt: serverTimestamp(),
    });

    // 5. Actualizar turno de caja atómicamente
    if (activeShiftDoc && activeShiftDoc.exists() && activeShiftDoc.data().status === 'OPEN') {
      const shiftData = activeShiftDoc.data();
      const isCash = paymentMethod === 'CASH';
      const newShiftBalance = isCash
        ? (shiftData.currentBalance || 0) + amount
        : (shiftData.currentBalance || 0);
      const newShiftIncome = (shiftData.serviceIncome || 0) + amount;
      const movements = shiftData.movements || [];

      movements.push({
        id: `mov_${Date.now()}`,
        type: 'PAYMENT',
        amount,
        orderId,
        notes: `Abono orden ${order.folio} (${paymentMethod})`,
        createdAt: new Date(),
      });

      transaction.update(activeShiftDoc.ref, {
        currentBalance: newShiftBalance,
        serviceIncome: newShiftIncome,
        movements,
        updatedAt: serverTimestamp(),
      });
    }

    // 6. Actualizar estadísticas diarias
    if (statsSnap.exists()) {
      transaction.update(statsRef, {
        serviceIncome: (statsSnap.data().serviceIncome || 0) + amount,
        updatedAt: serverTimestamp(),
      });
    } else {
      transaction.set(statsRef, {
        period: statsPeriod,
        serviceIncome: amount,
        serviceOrdersCount: 0,
        salesCount: 0,
        salesTotal: 0,
        updatedAt: serverTimestamp(),
      });
    }
  });

  invalidateCache(`service_orders_${businessId}`);
  invalidateCache(`service_order_${orderId}`);
}

/**
 * 6. Actualiza el estado de la orden (avances normales):
 * - RECIBIDO -> EN_PROCESO
 * - EN_PROCESO -> LISTO
 * - LISTO -> ENTREGADO (valida estrictamente saldo cero y calcula garantía)
 */
export async function updateServiceOrderStatus(
  businessId: string,
  orderId: string,
  nextStatus: ServiceOrderStatus,
  userId: string,
  userName: string,
  notes?: string
): Promise<void> {
  const orderRef = doc(db, `businesses/${businessId}/serviceOrders`, orderId);

  const updatedOrder = await runTransaction(db, async (transaction): Promise<ServiceOrder> => {
    const orderSnap = await transaction.get(orderRef);
    if (!orderSnap.exists()) throw new Error('Orden no encontrada.');

    const order = orderSnap.data() as ServiceOrder;

    // Validación de máquina de estados
    const transition = canTransitionStatus(order.status, nextStatus);
    if (!transition.allowed) {
      throw new Error(transition.reason || 'Transición de estado inválida.');
    }

    const updates: any = {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    };

    const history = order.history || [];
    const now = new Date();
    let deliveredAtLocal = order.deliveredAt;
    let readyAtLocal = order.readyAt;
    let abandonedAtLocal = order.abandonedAt;
    let abandonReasonLocal = order.abandonReason;
    let warrantyEndsAtLocal = order.warrantyEndsAt;

    // Validación estricta para ENTREGADO
    if (nextStatus === 'ENTREGADO') {
      const deliveryCheck = canDeliverOrder(order.balanceDue);
      if (!deliveryCheck.allowed) {
        throw new Error(deliveryCheck.reason);
      }

      const warranty = calculateWarrantyDates(now, order.warrantyDays || 30);
      updates.deliveredAt = serverTimestamp();
      updates.warrantyEndsAt = Timestamp.fromDate(warranty.endsAt);
      deliveredAtLocal = now;
      warrantyEndsAtLocal = warranty.endsAt;

      history.push({
        id: `evt_${Date.now()}_deliv`,
        type: 'DELIVERED',
        description: `Equipo entregado al cliente. Garantía activa de ${order.warrantyDays || 30} días`,
        byUserId: userId,
        byUserName: userName,
        timestamp: now,
      });
    } else if (nextStatus === 'LISTO') {
      if (!order.readyAt) {
        updates.readyAt = serverTimestamp();
        readyAtLocal = now;
      }
      history.push({
        id: `evt_${Date.now()}_ready`,
        type: 'STATUS_CHANGE',
        description: `Equipo marcado como LISTO para recolección. Inicia plazo de 30 días de resguardo.`,
        byUserId: userId,
        byUserName: userName,
        timestamp: now,
        metadata: { previousStatus: order.status, nextStatus: 'LISTO' },
      });
    } else if (nextStatus === 'ABANDONADO') {
      const abandonReason =
        notes || 'Vencimiento del plazo de 30 días naturales de espera sin recolección ni liquidación del bien.';
      updates.abandonedAt = serverTimestamp();
      updates.abandonReason = abandonReason;
      abandonedAtLocal = now;
      abandonReasonLocal = abandonReason;
      history.push({
        id: `evt_${Date.now()}_aband`,
        type: 'ABANDONED_DECLARED',
        description: `Equipo declarado formalmente en ABANDONO PARA VENTA para recuperación de costos. Motivo: ${abandonReason}`,
        byUserId: userId,
        byUserName: userName,
        timestamp: now,
        metadata: { previousStatus: order.status, nextStatus: 'ABANDONADO', reason: abandonReason },
      });
    } else {
      history.push({
        id: `evt_${Date.now()}_stat`,
        type: 'STATUS_CHANGE',
        description: `Estado actualizado a ${nextStatus}${notes ? `: ${notes}` : ''}`,
        byUserId: userId,
        byUserName: userName,
        timestamp: now,
        metadata: { previousStatus: order.status, nextStatus },
      });
    }

    updates.history = history;
    transaction.update(orderRef, updates);

    return {
      ...order,
      id: orderSnap.id,
      status: nextStatus,
      deliveredAt: deliveredAtLocal,
      readyAt: readyAtLocal,
      abandonedAt: abandonedAtLocal,
      abandonReason: abandonReasonLocal,
      warrantyEndsAt: warrantyEndsAtLocal,
      history,
      updatedAt: now,
    };
  });

  invalidateCache(`service_orders_${businessId}`);
  invalidateCache(`service_order_${orderId}`);

  sendServiceOrderChatNotification({
    businessId,
    order: updatedOrder,
    actionRequired: nextStatus === 'LISTO' ? 'PICKUP_READY' : 'VIEW_NOTE',
  }).catch((err) => console.error('Error dispatching chat notification on status change:', err));
}

/**
 * 7. Cancela una orden de servicio:
 * - Exige motivo obligatorio.
 * - Devuelve piezas al inventario automáticamente.
 * - Reembolsa el monto cobrado al turno de caja de forma atómica.
 */
export async function cancelServiceOrder(
  businessId: string,
  orderId: string,
  cancelReason: string,
  userId: string,
  userName: string,
  returnPartsToInventory: boolean = true
): Promise<void> {
  if (!cancelReason || cancelReason.trim().length === 0) {
    throw new Error('El motivo de cancelación es obligatorio.');
  }

  const orderRef = doc(db, `businesses/${businessId}/serviceOrders`, orderId);
  const preResolvedShiftRef = await resolveOpenCashShiftRef(businessId);
  const returnedStockMap = new Map<string, number>();

  await runTransaction(db, async (transaction) => {
    const [orderSnap, preShiftSnap] = await Promise.all([
      transaction.get(orderRef),
      preResolvedShiftRef ? transaction.get(preResolvedShiftRef) : Promise.resolve(null),
    ]);
    if (!orderSnap.exists()) throw new Error('Orden no encontrada.');

    const order = orderSnap.data() as ServiceOrder;
    if (order.status === 'ENTREGADO') {
      throw new Error('Una orden ya entregada no puede ser cancelada.');
    }
    if (order.status === 'CANCELADO') {
      throw new Error('La orden ya se encuentra cancelada.');
    }

    // Read all part docs BEFORE any writes to honor Firestore read-before-write transaction rules
    const partsToReturn =
      returnPartsToInventory && order.parts && order.parts.length > 0 ? order.parts : [];
    const partRefs = partsToReturn.map((part) =>
      doc(db, `businesses/${businessId}/products`, part.productId)
    );
    const partSnaps = await Promise.all(partRefs.map((ref) => transaction.get(ref)));

    // 1. Devolver piezas al inventario si corresponde
    partsToReturn.forEach((part, idx) => {
      const prodSnap = partSnaps[idx];
      if (prodSnap && prodSnap.exists()) {
        const nextStock = (prodSnap.data().stock || 0) + part.quantity;
        returnedStockMap.set(part.productId, nextStock);
        transaction.update(partRefs[idx], {
          stock: nextStock,
          updatedAt: serverTimestamp(),
        });
      }

      const movementRef = doc(collection(db, `businesses/${businessId}/inventoryMovements`));
      transaction.set(movementRef, {
        id: movementRef.id,
        productId: part.productId,
        productName: part.productName,
        type: 'SERVICE_RETURN',
        quantity: part.quantity,
        orderId,
        orderFolio: order.folio,
        notes: 'Devolución automática por cancelación de orden',
        byUserId: userId,
        byUserName: userName,
        createdAt: serverTimestamp(),
      });
    });

    // 2. Reembolsar monto cobrado a caja si hubo cobros
    const totalCollected = order.amountPaid || 0;
    const activeShiftDoc =
      totalCollected > 0 && preShiftSnap && preShiftSnap.exists() && preShiftSnap.data()?.status === 'OPEN'
        ? preShiftSnap
        : null;

    // 3. Registrar eventos de cancelación y reembolso en el historial
    const history = order.history || [];
    const payments = [...(order.payments || [])];

    if (totalCollected > 0) {
      payments.push({
        id: `ref_${Date.now()}`,
        type: 'REFUND',
        amount: totalCollected,
        paymentMethod: 'CASH',
        registeredBy: userId,
        registeredByName: userName,
        createdAt: new Date(),
        notes: `Devolución total por cancelación: ${cancelReason}`,
        shiftId: activeShiftDoc?.id || undefined,
      });

      history.push({
        id: `evt_${Date.now()}_ref`,
        type: 'REFUND_ISSUED',
        description: `Reembolso total de $${totalCollected.toFixed(2)} emitido por cancelación`,
        byUserId: userId,
        byUserName: userName,
        timestamp: new Date(),
      });
    }

    history.push({
      id: `evt_${Date.now()}_cancel`,
      type: 'CANCELLED',
      description: `Orden cancelada. Motivo: ${cancelReason}`,
      byUserId: userId,
      byUserName: userName,
      timestamp: new Date(),
      metadata: { cancelReason, totalRefunded: totalCollected },
    });

    // 4. Actualizar orden
    transaction.update(orderRef, {
      status: 'CANCELADO',
      cancelReason,
      cancelledAt: serverTimestamp(),
      balanceDue: 0,
      payments,
      history,
      updatedAt: serverTimestamp(),
    });

    // 5. Impactar turno de caja si hubo reembolso
    if (totalCollected > 0 && activeShiftDoc && activeShiftDoc.exists()) {
      const shiftData = activeShiftDoc.data();
      const newShiftBalance = (shiftData.currentBalance || 0) - totalCollected;
      const newRefunds = (shiftData.serviceRefunds || 0) + totalCollected;
      const movements = shiftData.movements || [];

      movements.push({
        id: `mov_ref_${Date.now()}`,
        type: 'REFUND',
        amount: totalCollected,
        orderId,
        notes: `Reembolso cancelación orden ${order.folio}`,
        createdAt: new Date(),
      });

      transaction.update(activeShiftDoc.ref, {
        currentBalance: newShiftBalance,
        serviceRefunds: newRefunds,
        movements,
        updatedAt: serverTimestamp(),
      });
    }
  });

  invalidateCache(`service_orders_${businessId}`);
  invalidateCache(`service_order_${orderId}`);
  invalidateCache(`order_financials_${orderId}`);
  if (returnedStockMap.size > 0) {
    const now = new Date();
    updateCachedData<Product[]>(`products_${businessId}`, (list) =>
      list.map((p) =>
        p.id && returnedStockMap.has(p.id)
          ? { ...p, stock: returnedStockMap.get(p.id)!, updatedAt: now }
          : p
      )
    );
  }
  invalidateCache(`dashboard_low_stock_${businessId}`);
  invalidateCache(`cash_shift_active_${businessId}`);
}

/**
 * 8. Registra que se abrió el aviso asistido de WhatsApp.
 */
export async function recordWhatsAppNoticeOpened(
  businessId: string,
  orderId: string,
  userId: string,
  userName: string
): Promise<void> {
  const orderRef = doc(db, `businesses/${businessId}/serviceOrders`, orderId);
  const snap = await getDoc(orderRef);
  if (!snap.exists()) return;

  const order = snap.data() as ServiceOrder;
  const history = order.history || [];

  history.push({
    id: `evt_${Date.now()}_wa`,
    type: 'WHATSAPP_NOTICE_OPENED',
    description: 'Se abrió el aviso asistido de WhatsApp para el cliente',
    byUserId: userId,
    byUserName: userName,
    timestamp: new Date(),
  });

  await setDoc(orderRef, { history, updatedAt: serverTimestamp() }, { merge: true });
  invalidateCache(`service_order_${orderId}`);
}

/**
 * 8.b Registra un aviso formal de recolección (WhatsApp, SMS, etc.) con hito de los 30 días.
 */
export async function recordOrderPickupNotice(
  businessId: string,
  orderId: string,
  milestone: string,
  channel: 'whatsapp' | 'sms' | 'email' | 'call' | 'chat',
  userId: string,
  userName: string,
  messageSnippet?: string
): Promise<void> {
  const orderRef = doc(db, `businesses/${businessId}/serviceOrders`, orderId);
  const snap = await getDoc(orderRef);
  if (!snap.exists()) return;

  const order = snap.data() as ServiceOrder;
  const history = order.history || [];
  const count = (order.pickupRemindersSent || 0) + 1;

  history.push({
    id: `evt_${Date.now()}_notice`,
    type: 'NOTICE_SENT',
    description: `Aviso de recolección #${count} enviado (${milestone.toUpperCase()} vía ${channel.toUpperCase()})`,
    byUserId: userId,
    byUserName: userName,
    timestamp: new Date(),
    metadata: { milestone, channel, messageSnippet },
  });

  await setDoc(
    orderRef,
    {
      history,
      pickupRemindersSent: count,
      lastPickupReminderAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
  invalidateCache(`service_order_${orderId}`);
  invalidateCache(`service_orders_${businessId}`);
}

/**
 * 8.c Declara formalmente una orden en estado de abandono para venta.
 */
export async function declareOrderAbandoned(
  businessId: string,
  orderId: string,
  userId: string,
  userName: string,
  reason?: string
): Promise<void> {
  await updateServiceOrderStatus(
    businessId,
    orderId,
    'ABANDONADO',
    userId,
    userName,
    reason || 'Vencimiento de 30 días naturales de resguardo. Se inicia proceso de venta para recuperación de costos.'
  );
}

/**
 * 9. Regenera el token aleatorio de seguimiento público.
 */
export async function regeneratePublicTrackingToken(
  businessId: string,
  orderId: string,
  userId: string,
  userName: string
): Promise<string> {
  const orderRef = doc(db, `businesses/${businessId}/serviceOrders`, orderId);
  const newToken = generateRandomTrackingToken();

  await runTransaction(db, async (transaction) => {
    const orderSnap = await transaction.get(orderRef);
    if (!orderSnap.exists()) throw new Error('Orden no encontrada.');

    const order = orderSnap.data() as ServiceOrder;
    const oldToken = order.publicTrackingToken;

    // Eliminar token anterior si existía
    if (oldToken) {
      const oldLookupRef = doc(db, 'publicTracking', oldToken);
      transaction.delete(oldLookupRef);
    }

    // Registrar nuevo lookup
    const newLookupRef = doc(db, 'publicTracking', newToken);
    transaction.set(newLookupRef, {
      businessId,
      orderId,
      createdAt: serverTimestamp(),
    });

    const history = order.history || [];
    history.push({
      id: `evt_${Date.now()}_token`,
      type: 'PUBLIC_TOKEN_REGENERATED',
      description: 'Enlace público de seguimiento regenerado',
      byUserId: userId,
      byUserName: userName,
      timestamp: new Date(),
    });

    transaction.update(orderRef, {
      publicTrackingToken: newToken,
      publicTrackingTokenCreatedAt: serverTimestamp(),
      history,
      updatedAt: serverTimestamp(),
    });
  });

  invalidateCache(`service_order_${orderId}`);
  return newToken;
}

/**
 * 10. Consulta lista de órdenes de servicio de un negocio.
 */
export async function getServiceOrders(
  businessId: string,
  limitCount = 100
): Promise<ServiceOrder[]> {
  if (!businessId) return [];

  if (limitCount <= 100) {
    const cachedSuperset = peekCachedData<ServiceOrder[]>(
      `service_orders_${businessId}_100`,
      5 * 60 * 1000
    );
    if (cachedSuperset) {
      return cachedSuperset.slice(0, limitCount);
    }
  }

  return getCachedData(
    `service_orders_${businessId}_${limitCount}`,
    async () => {
      const ordersRef = collection(db, `businesses/${businessId}/serviceOrders`);
      const q = query(ordersRef, orderBy('createdAt', 'desc'), limit(limitCount));
      const snapshot = await getDocs(q);

      return snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ...data,
          createdAt: data.createdAt?.toDate ? data.createdAt.toDate() : data.createdAt,
          updatedAt: data.updatedAt?.toDate ? data.updatedAt.toDate() : data.updatedAt,
          deliveredAt: data.deliveredAt?.toDate ? data.deliveredAt.toDate() : data.deliveredAt,
          warrantyEndsAt: data.warrantyEndsAt?.toDate
            ? data.warrantyEndsAt.toDate()
            : data.warrantyEndsAt,
        };
      }) as ServiceOrder[];
    },
    5 * 60 * 1000
  );
}

/**
 * 11. Consulta una orden específica por ID.
 */
export async function getServiceOrderById(
  businessId: string,
  orderId: string
): Promise<ServiceOrder | null> {
  if (!businessId || !orderId) return null;

  return getCachedData(`service_order_${orderId}`, async () => {
    const docRef = doc(db, `businesses/${businessId}/serviceOrders`, orderId);
    const snap = await getDoc(docRef);

    if (!snap.exists()) return null;
    const data = snap.data();

    return {
      id: snap.id,
      ...data,
      createdAt: data.createdAt?.toDate ? data.createdAt.toDate() : data.createdAt,
      updatedAt: data.updatedAt?.toDate ? data.updatedAt.toDate() : data.updatedAt,
      deliveredAt: data.deliveredAt?.toDate ? data.deliveredAt.toDate() : data.deliveredAt,
      warrantyEndsAt: data.warrantyEndsAt?.toDate
        ? data.warrantyEndsAt.toDate()
        : data.warrantyEndsAt,
    } as ServiceOrder;
  }, 5 * 60 * 1000);
}

/**
 * 12. Consulta confidencial de costos y utilidad real (SOLO OWNER Y ADMIN).
 */
export async function getOrderFinancials(
  businessId: string,
  orderId: string,
  userRole: string
): Promise<OrderFinancials | null> {
  const isAuthorized = ['OWNER', 'ADMIN', 'owner', 'admin'].includes(userRole);
  if (!isAuthorized) {
    throw new Error('Acceso no autorizado: los costos de piezas solo son visibles para administradores.');
  }

  return getCachedData(`order_financials_${orderId}`, async () => {
    const finRef = doc(db, `businesses/${businessId}/serviceOrders/${orderId}/financials`, 'costs');
    const snap = await getDoc(finRef);

    if (!snap.exists()) return null;
    return snap.data() as OrderFinancials;
  }, 5 * 60 * 1000);
}

/**
 * 13. Envía una notificación interactiva al chat interno del cliente sobre su orden de servicio.
 * Permite al cliente abrir su Nota de Remisión, dar seguimiento en tiempo real y firmar digitalmente.
 */
export async function sendServiceOrderChatNotification(params: {
  businessId: string;
  order: ServiceOrder;
  actionRequired?: 'SIGN_TERMS' | 'VIEW_NOTE' | 'PICKUP_READY' | 'ABANDONMENT_ALERT';
  milestone?: NotificationMilestone;
  customNote?: string;
  daysWaiting?: number;
  remainingDays?: number;
  businessName?: string;
}): Promise<string | null> {
  const { businessId, order, actionRequired, milestone, daysWaiting = 0, remainingDays = 30, businessName } = params;

  try {
    // 1. Buscar si ya existe una conversación con este cliente en Firestore
    let conversationId: string | null = null;
    const convColRef = collection(db, `businesses/${businessId}/conversations`);

    if (order.customerId) {
      const qCust = query(convColRef, where('customerId', '==', order.customerId), limit(1));
      const snapCust = await getDocs(qCust);
      if (!snapCust.empty) {
        conversationId = snapCust.docs[0].id;
      }
    }

    if (!conversationId && order.customerPhone) {
      const cleanPhone = order.customerPhone.trim();
      const qPhone = query(convColRef, where('customerPhone', '==', cleanPhone), limit(1));
      const snapPhone = await getDocs(qPhone);
      if (!snapPhone.empty) {
        conversationId = snapPhone.docs[0].id;
      }
    }

    const now = new Date();
    const itemSummary = formatServiceItemSummary(order.device);

    // 2. Si no existe conversación, crearla automáticamente
    if (!conversationId) {
      const convUniqueId = `conv_cust_${order.customerId || (order.customerPhone ? order.customerPhone.replace(/\D/g, '') : Date.now())}`;
      const convRef = doc(db, `businesses/${businessId}/conversations`, convUniqueId);
      const newConv: AIConversation = {
        id: convUniqueId,
        businessId,
        customerId: order.customerId || convUniqueId,
        customerName: order.customerName,
        customerPhone: order.customerPhone || '',
        customerEmail: order.customerEmail || '',
        channel: 'mobile',
        status: 'open',
        controlMode: 'AI_ACTIVE',
        controlVersion: 1,
        assignedAdminId: null,
        assignedAdminName: null,
        lastMessage: `Orden ${order.folio} registrada`,
        lastMessageAt: now,
        lastMessageSenderType: 'SYSTEM',
        unreadByAdmin: 0,
        unreadByCustomer: 1,
        handoffReason: null,
        handoffRequestedAt: null,
        pendingSuggestion: null,
        summary: null,
        tags: ['servicio', order.folio],
        createdAt: now,
        updatedAt: now,
      };

      await setDoc(convRef, newConv);
      conversationId = convUniqueId;
    }

    // 3. Construir mensaje interactivo con buildServiceOrderChatContent
    const effectiveAction =
      actionRequired || (!order.termsAccepted ? 'SIGN_TERMS' : order.status === 'LISTO' ? 'PICKUP_READY' : 'VIEW_NOTE');

    const chatContent = buildServiceOrderChatContent({
      businessName: businessName || 'Servicio Técnico MAAT',
      customerName: order.customerName,
      folio: order.folio,
      itemSummary,
      status: order.status,
      totalQuoted: order.totalQuoted,
      amountPaid: order.amountPaid,
      balanceDue: order.balanceDue,
      termsAccepted: !!order.termsAccepted,
      actionRequired: effectiveAction,
      milestone,
      daysWaiting,
      remainingDays,
    });

    const msgId = `msg_order_${order.id}_${Date.now()}`;
    const msgRef = doc(db, `businesses/${businessId}/conversations/${conversationId}/messages`, msgId);

    const message: AIMessage = {
      id: msgId,
      conversationId,
      businessId,
      senderId: 'system_service_orders',
      senderName: businessName || 'Sistema MAAT',
      senderType: 'SYSTEM',
      content: `${chatContent.title}\n\n${chatContent.body}`,
      contentType: 'service_order_card',
      createdAt: now,
      status: 'delivered',
      metadata: {
        orderId: order.id,
        orderFolio: order.folio,
        orderStatus: order.status,
        actionRequired: effectiveAction,
        trackingToken: order.publicTrackingToken,
        itemSummary,
        milestone,
      },
      replyTo: null,
      requestId: `req_${Date.now()}`,
    };

    await setDoc(msgRef, message);

    // 4. Actualizar estado de la conversación
    const convRef = doc(db, `businesses/${businessId}/conversations`, conversationId);
    await setDoc(
      convRef,
      {
        lastMessage: `${chatContent.title}: ${chatContent.body.slice(0, 80)}...`,
        lastMessageAt: now,
        lastMessageSenderType: 'SYSTEM',
        updatedAt: now,
      },
      { merge: true }
    );

    return conversationId;
  } catch (error) {
    console.error('Error al enviar notificación por chat interno:', error);
    return null;
  }
}

/**
 * 14. Registra la firma digital de aceptación de la Nota de Remisión y Términos por parte del cliente.
 */
export async function signServiceOrderTerms(params: {
  businessId: string;
  orderId: string;
  signatureData: string;
  signerName: string;
  termsAccepted: boolean;
  termsVersion?: string;
  signerIp?: string;
  signerUserAgent?: string;
}): Promise<{ success: boolean; signedAt: Date }> {
  const { businessId, orderId, signatureData, signerName, termsAccepted, termsVersion = '2026.1', signerIp, signerUserAgent } = params;

  if (!termsAccepted) {
    throw new Error('Es obligatorio aceptar los Términos de Servicio y la Política de Resguardo para firmar.');
  }

  const sigValidation = validateCustomerSignature(signatureData);
  if (!sigValidation.valid) {
    throw new Error(sigValidation.reason || 'Firma digital inválida.');
  }

  const orderRef = doc(db, `businesses/${businessId}/serviceOrders`, orderId);
  const now = new Date();

  await runTransaction(db, async (transaction) => {
    const snap = await transaction.get(orderRef);
    if (!snap.exists()) throw new Error('Orden no encontrada.');

    const order = snap.data() as ServiceOrder;
    const history = order.history || [];

    history.push({
      id: `evt_${Date.now()}_signed`,
      type: 'TERMS_ACCEPTED',
      description: `Nota de remisión y póliza firmadas digitalmente por ${signerName}.`,
      byUserId: 'customer',
      byUserName: signerName,
      timestamp: now,
      metadata: {
        signatureMethod: 'DIGITAL_TOUCH',
        termsVersion,
        signerIp: signerIp || null,
        signerUserAgent: signerUserAgent || null,
      },
    });

    transaction.update(orderRef, {
      termsAccepted: true,
      termsAcceptedAt: now,
      termsVersion,
      customerSignature: signatureData,
      signatureMethod: 'DIGITAL_TOUCH',
      signedAt: now,
      signedByUserName: signerName,
      signerIp: signerIp || null,
      signerUserAgent: signerUserAgent || null,
      history,
      updatedAt: serverTimestamp(),
    });
  });

  invalidateCache(`service_orders_${businessId}`);
  invalidateCache(`service_order_${orderId}`);

  return { success: true, signedAt: now };
}
