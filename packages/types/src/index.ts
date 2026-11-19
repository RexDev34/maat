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
}

export interface ServiceOrder {
  id: string;
  customerId: string;
  items: { description: string; deviceInfo?: string; serviceId?: string; price: number }[];
  status: 'recibido' | 'en_proceso' | 'listo' | 'entregado' | 'cancelado';
  statusHistory: { status: string; at: any; byUserId: string }[];
  total: number;
  notes: string;
  remissionPdfUrl?: string;
  createdAt: any;
  updatedAt: any;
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
