import { ServiceOrder, ServiceOrderStatus } from '@maat/types';
import { BusinessSettings } from '@/lib/business';
import { Sale } from '@/lib/sales';

export type ThermalPaperWidth = '80mm' | '58mm';

export function toSafeDate(value: any): Date {
  if (!value) return new Date();
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? new Date() : value;
  if (typeof value?.toDate === 'function') {
    const d = value.toDate();
    return d instanceof Date && !Number.isNaN(d.getTime()) ? d : new Date();
  }
  if (typeof value?.seconds === 'number') {
    return new Date(value.seconds * 1000);
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
}

export function formatTicketDate(value: any): string {
  const d = toSafeDate(value);
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  return `${day}/${month}/${year}`;
}

export function formatTicketTime(value: any): string {
  const d = toSafeDate(value);
  return d.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export function formatTicketMoney(amount: number, currency?: string, includeCurrency = false): string {
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  const formatted = safeAmount.toLocaleString('es-MX', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const code = (currency || 'MXN').toUpperCase();
  return includeCurrency ? `$${formatted} ${code}` : `$${formatted}`;
}

export function formatPaymentMethodLabel(method?: string): string {
  switch ((method || '').toUpperCase()) {
    case 'CASH':
    case 'EFECTIVO':
      return 'Efectivo';
    case 'CARD':
    case 'TARJETA':
      return 'Tarjeta de Crédito / Débito';
    case 'TRANSFER':
    case 'TRANSFERENCIA':
      return 'Transferencia Bancaria';
    default:
      return method || 'Por definir';
  }
}

export function formatServiceStatusBadge(status: ServiceOrderStatus): {
  label: string;
  bg: string;
  color: string;
} {
  switch (status) {
    case 'RECIBIDO':
      return { label: 'Recibido', bg: '#e0f2fe', color: '#0c4a6e' };
    case 'EN_PROCESO':
      return { label: 'En proceso', bg: '#bef264', color: '#1a2e05' };
    case 'LISTO':
      return { label: 'Listo', bg: '#86efac', color: '#14532d' };
    case 'ENTREGADO':
      return { label: 'Entregado', bg: '#d1fae5', color: '#064e3b' };
    case 'CANCELADO':
      return { label: 'Cancelado', bg: '#fecdd3', color: '#881337' };
    case 'ABANDONADO':
      return { label: 'Abandonado', bg: '#fde68a', color: '#78350f' };
    default:
      return { label: String(status), bg: '#e5e7eb', color: '#111827' };
  }
}

export function formatRemissionFolio(sale: Sale): string {
  const year = toSafeDate(sale.createdAt).getFullYear();
  if (typeof sale.folio === 'number' && sale.folio > 0) {
    return `NR-${year}-${String(sale.folio).padStart(6, '0')}`;
  }
  const suffix = (sale.id || sale.localId || '000001').slice(-6).toUpperCase();
  return `NR-${year}-${suffix}`;
}

export function formatServiceFolio(order: ServiceOrder): string {
  if (order.folio && order.folio.trim().length > 0) {
    return order.folio.trim();
  }
  const year = toSafeDate(order.createdAt).getFullYear();
  const seq = String(order.folioNumber || 1).padStart(6, '0');
  return `SV-${year}-${seq}`;
}

export function buildBusinessAddressLine(settings?: BusinessSettings | null): string {
  if (!settings) return '';
  return [settings.address, settings.city, settings.state]
    .map((part) => (part || '').trim())
    .filter(Boolean)
    .join(', ');
}

export function getDefaultServicePolicies(warrantyDays = 30): string {
  return `Garantía de ${warrantyDays} días en mano de obra y piezas instaladas contra defectos de fábrica (no aplica por golpes, humedad o manipulación externa). Equipos no retirados en 30 días tras aviso de LISTO causan abandono.`;
}

export const DEFAULT_SALE_POLICIES =
  'Conserva este ticket para cambios, devoluciones (hasta 7 días con empaque original) y validación de garantía. No aplica en daños físicos o mal uso.';
