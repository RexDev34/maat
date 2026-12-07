// Core business logic (calculations, validations)
import { Sale, Product } from '@maat/types';

export function calculateSaleTotal(items: Sale['items']): number {
  return items.reduce((total, item) => total + (item.qty * item.unitPrice), 0);
}

export function generateLocalId(): string {
  return Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
}

export * from './service-orders';
export * from './ai-chat';
export * from './legal-policies';
export * from './storage-paths';
export * from './business-hours';
