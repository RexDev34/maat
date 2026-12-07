export type Role = 'owner' | 'staff';

export interface User {
  id: string;
  email: string;
  displayName?: string;
  photoURL?: string;
  createdAt: any; // Firestore Timestamp
}

export interface BusinessType {
  id: string;
  name: string;
  suggestedCategories: string[];
  productAttributeSchema: AttributeDef[];
  suggestedServices: { name: string; defaultPrice?: number }[];
}

export interface AttributeDef {
  key: string;
  label: string;
  type: 'text' | 'number' | 'select' | 'boolean';
  options?: string[];
  required?: boolean;
}

export interface Business {
  id: string;
  ownerId: string;
  name: string;
  logoUrl?: string;
  businessTypeId: string;
  location: { address: string; lat?: number; lng?: number; city: string; state: string };
  hours: Record<string, { open: string; close: string; closed: boolean }>;
  contact: { phones: string[]; whatsapp: string; email: string };
  chatbotConfig: { greeting: string; tone: string; extraInfo: string; enabled: boolean };
  isPublic: boolean;
  subscriptionStatus: 'freemium' | 'pro';
  stripeCustomerId?: string;
  createdAt: any;
  updatedAt: any;
}

export interface Member {
  userId: string;
  role: Role;
  permissions: string[];
  createdAt: any;
}

export interface Product {
  id: string;
  sku: string;
  name: string;
  categoryId: string;
  attributes: Record<string, string | number | boolean>;
  cost: number;
  price: number;
  stock: number;
  lowStockThreshold: number;
  supplier?: string;
  barcode: string;
  imageUrls: string[];
  isActive: boolean;
  createdAt: any;
  updatedAt: any;
}

export interface Service {
  id: string;
  name: string;
  description: string;
  price: number;
  durationMin?: number;
  isPublic: boolean;
  imageUrl?: string;
  createdAt: any;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  whatsapp?: string;
  email?: string;
  notes?: string;
  linkedUserId?: string;
  createdAt: any;
}

export interface Sale {
  id: string;
  items: { productId: string; name: string; qty: number; unitPrice: number; attributesSnapshot: Record<string, any> }[];
  subtotal: number;
  discount: number;
  total: number;
  paymentMethod: string;
  amountPaid: number;
  change: number;
  cashierId: string;
  createdAt: any;
  syncedFrom?: 'offline';
  termsAccepted?: boolean;
  termsAcceptedAt?: any;
  termsVersion?: string;
}

export type ServiceOrderStatus = 
  | 'RECIBIDO' 
  | 'EN_PROCESO' 
  | 'LISTO' 
  | 'ENTREGADO' 
  | 'CANCELADO'
  | 'ABANDONADO'; // Equipo no retirado tras 30 días de espera; disponible para venta para recuperar costos

export type NotificationMilestone = 'INITIAL' | 'REMINDER_15' | 'URGENT_25' | 'ABANDONMENT_30' | 'CUSTOM';

export type ServiceItemCategory =
  | 'smartphone'
  | 'tablet'
  | 'computer'
  | 'audio_video'
  | 'bicycle'
  | 'motorcycle'
  | 'appliance'
  | 'watch_jewelry'
  | 'clothing_tailoring'
  | 'footwear'
  | 'locksmith'
  | 'tool_machinery'
  | 'general_equipment'
  | 'other';

export interface ServiceItemData {
  category?: ServiceItemCategory | string;
  type: string;            // Categoría/tipo legible: ej: "Bicicleta", "Lavadora", "Smartphone", "Reloj"
  brand: string;           // ej: "Trek", "Whirlpool", "Apple", "Seiko"
  model: string;           // ej: "Marlin 7", "TurboWash 18kg", "iPhone 13", "Automatic"
  imeiOrSerial: string;    // Identificador único (IMEI, serie, placa, folio de chasis)
  identifierLabel?: string;// Label sugerido (ej. "IMEI / Serie", "No. Serie / Modelo", "Placa")
  color: string;           // Color
  condition: string;       // Condición física y estética al recibir
  problemDescription: string; // Problema reportado por el cliente
  accessories: string;     // Accesorios o piezas entregadas
  observations?: string;   // Observaciones adicionales
}

// Alias de retrocompatibilidad
export type DeviceData = ServiceItemData;

export type ServiceOrderPaymentMethod = 'CASH' | 'CARD' | 'TRANSFER';

export interface OrderPayment {
  id: string;
  type: 'DEPOSIT' | 'PAYMENT' | 'REFUND';
  amount: number;
  paymentMethod: ServiceOrderPaymentMethod;
  registeredBy: string;
  registeredByName: string;
  createdAt: any;
  notes?: string;
  shiftId?: string;
}

export interface OrderPart {
  productId: string;
  productName: string;
  quantity: number;
  addedAt: any;
  addedBy: string;
  addedByName: string;
}

export type OrderEventType =
  | 'CREATED'
  | 'STATUS_CHANGE'
  | 'TECH_ASSIGNED'
  | 'TECH_UNASSIGNED'
  | 'PART_ADDED'
  | 'PART_REMOVED'
  | 'PAYMENT_RECEIVED'
  | 'REFUND_ISSUED'
  | 'WHATSAPP_NOTICE_OPENED'
  | 'NOTICE_SENT'
  | 'PUBLIC_TOKEN_REGENERATED'
  | 'PDF_GENERATED'
  | 'TERMS_ACCEPTED'
  | 'ORDER_SIGNED'
  | 'CANCELLED'
  | 'DELIVERED'
  | 'ABANDONED_DECLARED';

export interface OrderEvent {
  id: string;
  type: OrderEventType;
  description: string;
  byUserId: string;
  byUserName: string;
  timestamp: any;
  metadata?: Record<string, any>;
}

export interface ServiceOrder {
  id: string;
  businessId: string;
  folio: string;               // Legible: ej. "OS-000123"
  folioNumber: number;         // Secuencia numérica: 123
  customerId: string;
  customerName: string;
  customerPhone?: string;
  customerEmail?: string;
  consentWhatsApp: boolean;    // Consentimiento para avisos
  device: DeviceData;
  serviceId?: string;          // Opcional del catálogo
  serviceName?: string;
  suggestedPrice?: number;     // Precio sugerido del catálogo
  totalQuoted: number;         // Cotización acordada
  amountPaid: number;          // Total cobrado a la fecha
  balanceDue: number;          // totalQuoted - amountPaid
  payments: OrderPayment[];
  status: ServiceOrderStatus;
  assignedTechId?: string;
  assignedTechName?: string;
  parts: OrderPart[];
  publicTrackingToken: string;
  publicTrackingTokenCreatedAt: any;
  warrantyDays: number;        // Por defecto 30 días
  estimatedDeliveryAt?: any;   // Fecha estimada de entrega
  readyAt?: any;               // Fecha en que la orden pasó a LISTO (inicia plazo de 30 días para recoger)
  deliveredAt?: any;
  warrantyEndsAt?: any;
  cancelledAt?: any;
  cancelReason?: string;
  abandonedAt?: any;           // Fecha en que pasó a ABANDONADO (vencidos 30 días de resguardo)
  abandonReason?: string;
  termsAccepted: boolean;      // Aceptación obligatoria de términos y póliza
  termsAcceptedAt?: any;
  termsVersion?: string;
  customerSignature?: string;  // Data URL base64 o SVG de la firma digital
  signatureMethod?: 'DIGITAL_TOUCH' | 'PHYSICAL';
  signedAt?: any;              // Timestamp de la firma
  signedByUserName?: string;   // Nombre o titular capturado al firmar
  signerIp?: string;
  signerUserAgent?: string;
  pickupRemindersSent?: number;
  lastPickupReminderAt?: any;
  remissionPdfUrl?: string;
  pdfGeneratedAt?: any;
  pdfHash?: string;
  pdfDeletedAt?: any;
  history: OrderEvent[];
  createdAt: any;
  updatedAt: any;
}

export interface OrderFinancials {
  orderId: string;
  businessId: string;
  partsCost: {
    productId: string;
    productName: string;
    quantity: number;
    unitCost: number;
    totalCost: number;
  }[];
  totalPartsCost: number;
  totalQuoted: number;
  totalCollected: number;
  netProfit: number;
  updatedAt: any;
}

export interface CashShiftMovement {
  id: string;
  type: 'DEPOSIT' | 'PAYMENT' | 'REFUND' | 'SALE';
  amount: number;
  orderId?: string;
  saleId?: string;
  notes?: string;
  createdAt: any;
}

export interface CashShift {
  id: string;
  businessId: string;
  cashierId: string;
  cashierName: string;
  status: 'OPEN' | 'CLOSED';
  initialAmount: number;
  currentBalance: number;
  serviceIncome: number;
  serviceRefunds: number;
  salesIncome: number;
  openedAt: any;
  closedAt?: any;
  movements?: CashShiftMovement[];
}

export interface PublicOrderTracking {
  folio?: string;
  businessName?: string;
  status: ServiceOrderStatus;
  itemType?: string;
  brand: string;
  model: string;
  customerName: string;
  totalQuoted?: number;
  amountPaid?: number;
  balanceDue: number;
  warrantyDays?: number;
  problemDescription?: string;
  accessories?: string;
  readyAt?: any;
  daysWaitingPickup?: number;
  termsAccepted?: boolean;
  termsVersion?: string;
  customerSignature?: string;
  signedAt?: any;
  signedByUserName?: string;
  statusHistory: {
    status: ServiceOrderStatus;
    timestamp: any;
    label: string;
  }[];
}

export interface CustomerRemissionNoteView {
  id: string;
  folio: string;
  businessName: string;
  customerName: string;
  customerPhone?: string;
  itemType: string;
  brand: string;
  model: string;
  color: string;
  problemDescription: string;
  accessories: string;
  condition: string;
  serviceName?: string;
  totalQuoted: number;
  amountPaid: number;
  balanceDue: number;
  status: ServiceOrderStatus;
  warrantyDays: number;
  readyAt?: any;
  daysWaitingPickup?: number;
  termsAccepted: boolean;
  termsAcceptedAt?: any;
  termsVersion?: string;
  customerSignature?: string;
  signedAt?: any;
  signedByUserName?: string;
  remissionPdfUrl?: string;
  statusHistory: {
    status: ServiceOrderStatus;
    timestamp: any;
    label: string;
  }[];
}

export interface Conversation {
  id: string;
  customerUserId?: string;
  channel: 'web' | 'app';
  status: 'bot' | 'handoff' | 'closed';
  lastMessageAt: any;
}

export interface Message {
  id: string;
  role: 'user' | 'bot' | 'staff';
  text: string;
  meta?: any;
  createdAt: any;
}

export interface Stats {
  period: string; // 'day:2026-07-08', 'month:2026-07', 'year:2026'
  salesCount: number;
  salesTotal: number;
  expensesTotal: number;
  profit: number;
  topProducts: { productId: string; name: string; qty: number }[];
  updatedAt: any;
}

export interface MarketplaceIndex {
  businessId: string;
  name: string;
  businessTypeId: string;
  city: string;
  state: string;
  lat?: number;
  lng?: number;
  logoUrl?: string;
  keywords: string[];
  services: string[];
  isPublic: boolean;
  updatedAt: any;
}

export * from './ai-chat';
