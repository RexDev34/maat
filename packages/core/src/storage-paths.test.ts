import { describe, it, expect } from 'vitest';
import {
  sanitizeBusinessStorageFolder,
  buildBusinessStoragePath,
} from './storage-paths';

describe('Business Storage Path Helpers', () => {
  it('sanitizes business names into clean folder segments', () => {
    expect(sanitizeBusinessStorageFolder('Maat Services')).toBe('Maat-Services');
    expect(sanitizeBusinessStorageFolder('Café & Reparación Técnica!')).toBe(
      'Cafe-Reparacion-Tecnica'
    );
    expect(sanitizeBusinessStorageFolder('   ', 'biz_123')).toBe('biz_123');
    expect(sanitizeBusinessStorageFolder('', '')).toBe('business');
  });

  it('builds tenant-isolated paths strictly keyed by immutable businessId', () => {
    expect(
      buildBusinessStoragePath({
        businessId: 'biz_1',
        businessName: 'Maat Services',
        subfolder: 'products',
        fileName: 'product_123.webp',
      })
    ).toBe('businesses/biz_1/products/product_123.webp');

    expect(
      buildBusinessStoragePath({
        businessId: 'biz_1',
        businessName: 'Maat Services',
        subfolder: 'services',
        fileName: 'service_456.webp',
      })
    ).toBe('businesses/biz_1/services/service_456.webp');

    expect(
      buildBusinessStoragePath({
        businessId: 'biz_1',
        businessName: null,
        subfolder: 'assets',
        fileName: '../logo_789.webp',
      })
    ).toBe('businesses/biz_1/assets/__logo_789.webp');
  });
});
