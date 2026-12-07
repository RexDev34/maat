export type BusinessStorageSubfolder = 'products' | 'services' | 'assets' | 'receipts';

/**
 * Converts a business name into a clean, Firebase Storage-safe folder segment
 * (e.g. "Maat Services & Repair!" -> "Maat-Services-Repair").
 * Falls back to businessId if the name is empty.
 */
export function sanitizeBusinessStorageFolder(
  businessName?: string | null,
  fallbackBusinessId?: string
): string {
  const cleaned = (businessName || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9\s_-]/g, ' ')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-_]+|[-_]+$/g, '')
    .slice(0, 64);

  if (cleaned) return cleaned;

  const fallback = (fallbackBusinessId || 'business')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 64);
  return fallback || 'business';
}

/**
 * Builds an isolated Firebase Storage path strictly keyed by immutable businessId
 * so Cloud Storage security rules can enforce multi-tenant ownership without
 * name-collision risks:
 * businesses/{businessId}/{products|services|assets|receipts}/{fileName}
 */
export function buildBusinessStoragePath(params: {
  businessId: string;
  businessName?: string | null;
  subfolder: BusinessStorageSubfolder;
  fileName: string;
}): string {
  const safeBusinessId = (params.businessId || '')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 128);
  if (!safeBusinessId) {
    throw new Error('A valid businessId is required to build a storage path.');
  }
  const safeFileName = params.fileName
    .replace(/\.\.+/g, '_')
    .replace(/[/\\?#*[\]]+/g, '_');
  return `businesses/${safeBusinessId}/${params.subfolder}/${safeFileName}`;
}
