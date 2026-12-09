import { ref, uploadBytes, getDownloadURL, UploadMetadata } from 'firebase/storage';
import {
  BusinessStorageSubfolder,
  buildBusinessStoragePath,
  sanitizeBusinessStorageFolder,
} from '@maat/core';
import { storage } from './firebase';

export type { BusinessStorageSubfolder };
export { buildBusinessStoragePath, sanitizeBusinessStorageFolder };

export interface ImageCompressionOptions {
  maxWidth: number;
  maxHeight: number;
  initialQuality: number;
  minQuality: number;
  targetMaxBytes: number;
}

const SUBFOLDER_COMPRESSION_PRESETS: Record<BusinessStorageSubfolder, ImageCompressionOptions> = {
  products: {
    maxWidth: 960,
    maxHeight: 960,
    initialQuality: 0.72,
    minQuality: 0.34,
    targetMaxBytes: 80 * 1024, // ~80 KB target for maximum storage savings
  },
  services: {
    maxWidth: 1280,
    maxHeight: 1280,
    initialQuality: 0.78,
    minQuality: 0.48,
    targetMaxBytes: 220 * 1024, // ~220 KB target
  },
  assets: {
    maxWidth: 800,
    maxHeight: 800,
    initialQuality: 0.82,
    minQuality: 0.52,
    targetMaxBytes: 150 * 1024, // ~150 KB target for logos/branding
  },
  receipts: {
    maxWidth: 1600,
    maxHeight: 1600,
    initialQuality: 0.76,
    minQuality: 0.48,
    targetMaxBytes: 300 * 1024, // ~300 KB target keeping receipt text readable
  },
};

const ALLOWED_UPLOAD_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
  'image/avif',
  'application/pdf',
]);

function generateSecureUploadSuffix(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(6);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return Date.now().toString(36);
}

function resolveUploadMimeType(file: File): string {
  const raw = (file.type || '').toLowerCase().trim();
  if (raw) return raw;
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  if (ext === 'png') return 'image/png';
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'gif') return 'image/gif';
  if (ext === 'avif') return 'image/avif';
  if (ext === 'pdf') return 'application/pdf';
  return '';
}

function assertSafeUploadFile(file: File, allowPdf: boolean): void {
  const mime = resolveUploadMimeType(file);
  if (mime === 'image/svg+xml' || mime.startsWith('text/html')) {
    throw new Error('Tipo de archivo no permitido por razones de seguridad.');
  }
  if (!ALLOWED_UPLOAD_MIME_TYPES.has(mime)) {
    throw new Error('Formato de archivo no soportado. Usa PNG, JPEG, WebP, GIF, AVIF o PDF.');
  }
  if (!allowPdf && mime === 'application/pdf') {
    throw new Error('Solo se permiten imágenes raster para este recurso.');
  }
}

function getExtensionFromMimeOrName(mimeType: string, originalName: string): string {
  const normalized = (mimeType || '').toLowerCase();
  if (normalized === 'image/webp') return 'webp';
  if (normalized === 'image/jpeg' || normalized === 'image/jpg') return 'jpg';
  if (normalized === 'image/png') return 'png';
  if (normalized === 'image/gif') return 'gif';
  if (normalized === 'image/avif') return 'avif';
  if (normalized === 'application/pdf') return 'pdf';

  const ext = originalName.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '');
  return ext && ext !== 'svg' && ext !== 'html' && ext !== 'htm' ? ext : 'bin';
}

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(objectUrl);
      reject(err);
    };
    img.src = objectUrl;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

const AVATAR_COMPRESSION_PRESET: ImageCompressionOptions = {
  maxWidth: 512,
  maxHeight: 512,
  initialQuality: 0.82,
  minQuality: 0.52,
  targetMaxBytes: 120 * 1024, // ~120 KB target for profile avatars
};

/**
 * Compresses raster images client-side into WebP (or JPEG fallback) using
 * adaptive quality & proportional resizing to minimize Firebase Storage usage.
 * Keeps SVGs, animated GIFs, non-image files, or already-smaller files untouched.
 */
export async function compressImageForStorage(
  file: File,
  subfolder: BusinessStorageSubfolder | 'avatar',
  compressionOverride?: Partial<ImageCompressionOptions>
): Promise<{ blob: Blob; contentType: string; extension: string }> {
  const mime = resolveUploadMimeType(file);
  const originalExt = getExtensionFromMimeOrName(mime, file.name);

  // Skip compression for non-browser environments, non-images, SVGs, and animated GIFs
  if (
    typeof window === 'undefined' ||
    typeof document === 'undefined' ||
    !mime.startsWith('image/') ||
    mime === 'image/svg+xml' ||
    mime === 'image/gif'
  ) {
    return {
      blob: file,
      contentType: mime || 'application/octet-stream',
      extension: originalExt,
    };
  }

  const basePreset =
    subfolder === 'avatar'
      ? AVATAR_COMPRESSION_PRESET
      : SUBFOLDER_COMPRESSION_PRESETS[subfolder];
  const preset: ImageCompressionOptions = compressionOverride
    ? { ...basePreset, ...compressionOverride }
    : basePreset;

  try {
    let sourceWidth = 0;
    let sourceHeight = 0;
    let drawSource: CanvasImageSource;
    let closeBitmap: (() => void) | null = null;

    if (typeof createImageBitmap === 'function') {
      try {
        const bitmap = await createImageBitmap(file);
        sourceWidth = bitmap.width;
        sourceHeight = bitmap.height;
        drawSource = bitmap;
        closeBitmap = () => bitmap.close();
      } catch {
        const img = await loadImageElement(file);
        sourceWidth = img.naturalWidth || img.width;
        sourceHeight = img.naturalHeight || img.height;
        drawSource = img;
      }
    } else {
      const img = await loadImageElement(file);
      sourceWidth = img.naturalWidth || img.width;
      sourceHeight = img.naturalHeight || img.height;
      drawSource = img;
    }

    if (!sourceWidth || !sourceHeight) {
      closeBitmap?.();
      return { blob: file, contentType: mime, extension: originalExt };
    }

    // Proportional downscale only (never upscale smaller images)
    const scale = Math.min(1, preset.maxWidth / sourceWidth, preset.maxHeight / sourceHeight);
    const targetWidth = Math.max(1, Math.round(sourceWidth * scale));
    const targetHeight = Math.max(1, Math.round(sourceHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      closeBitmap?.();
      return { blob: file, contentType: mime, extension: originalExt };
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(drawSource, 0, 0, targetWidth, targetHeight);
    closeBitmap?.();

    // Prefer WebP for best compression ratio + alpha support; fallback to JPEG if unsupported
    let targetMime = 'image/webp';
    let quality = preset.initialQuality;
    let bestBlob = await canvasToBlob(canvas, targetMime, quality);

    if (!bestBlob || bestBlob.type !== 'image/webp') {
      // JPEG no tiene alfa: los logos (assets) caen a PNG para conservar la transparencia.
      targetMime = subfolder === 'assets' ? 'image/png' : 'image/jpeg';
      bestBlob = await canvasToBlob(canvas, targetMime, quality);
    }

    if (!bestBlob) {
      return { blob: file, contentType: mime, extension: originalExt };
    }

    // Adaptive quality step-down until within targetMaxBytes or reaching minQuality
    while (bestBlob.size > preset.targetMaxBytes && quality > preset.minQuality + 0.01) {
      quality = Math.max(preset.minQuality, Number((quality - 0.08).toFixed(2)));
      const nextBlob = await canvasToBlob(canvas, targetMime, quality);
      if (!nextBlob) break;
      bestBlob = nextBlob;
    }

    // Second-stage dimension downscale if still above targetMaxBytes
    let activeCanvas = canvas;
    let curWidth = targetWidth;
    let curHeight = targetHeight;
    let pass = 0;
    while (
      bestBlob.size > preset.targetMaxBytes &&
      pass < 2 &&
      Math.max(curWidth, curHeight) > 540
    ) {
      pass += 1;
      curWidth = Math.max(1, Math.round(curWidth * 0.82));
      curHeight = Math.max(1, Math.round(curHeight * 0.82));
      const resizedCanvas = document.createElement('canvas');
      resizedCanvas.width = curWidth;
      resizedCanvas.height = curHeight;
      const resizedCtx = resizedCanvas.getContext('2d');
      if (!resizedCtx) break;
      resizedCtx.imageSmoothingEnabled = true;
      resizedCtx.imageSmoothingQuality = 'high';
      resizedCtx.drawImage(activeCanvas, 0, 0, curWidth, curHeight);
      const nextBlob = await canvasToBlob(
        resizedCanvas,
        targetMime,
        Math.max(preset.minQuality, 0.4)
      );
      if (!nextBlob) break;
      activeCanvas = resizedCanvas;
      bestBlob = nextBlob;
    }

    // Only replace the original if we actually saved space (or had to downscale)
    if (bestBlob.size >= file.size && scale === 1 && pass === 0) {
      return { blob: file, contentType: mime, extension: originalExt };
    }

    const finalMime = bestBlob.type || targetMime;
    return {
      blob: bestBlob,
      contentType: finalMime,
      extension: getExtensionFromMimeOrName(finalMime, file.name),
    };
  } catch (err) {
    console.warn('[Storage Uploads] Image compression failed, uploading original file:', err);
    return {
      blob: file,
      contentType: mime || 'application/octet-stream',
      extension: originalExt,
    };
  }
}

/**
 * Compresses and uploads a business file into:
 * businesses/{SanitizedBusinessName}/{subfolder}/{prefix}_{timestamp}_{rand}.{ext}
 */
export async function uploadCompressedBusinessAsset(params: {
  businessId: string;
  businessName?: string | null;
  subfolder: BusinessStorageSubfolder;
  file: File;
  filePrefix?: string;
  compressionOverride?: Partial<ImageCompressionOptions>;
}): Promise<string> {
  const { businessId, subfolder, file, filePrefix, compressionOverride } = params;
  if (!businessId || !file) {
    throw new Error('Invalid parameters for upload');
  }
  assertSafeUploadFile(file, subfolder === 'receipts' || subfolder === 'services');

  let resolvedBusinessName = params.businessName?.trim() || '';
  if (!resolvedBusinessName) {
    try {
      const { getBusinessSettings } = await import('./business');
      const settings = await getBusinessSettings(businessId);
      resolvedBusinessName = settings?.name?.trim() || '';
    } catch {
      resolvedBusinessName = '';
    }
  }

  const { blob, contentType, extension } = await compressImageForStorage(
    file,
    subfolder,
    compressionOverride
  );

  const randomSuffix = generateSecureUploadSuffix();
  const prefixPart = filePrefix ? `${filePrefix}_` : '';
  const uniqueName = `${prefixPart}${Date.now()}_${randomSuffix}.${extension}`;

  const storagePath = buildBusinessStoragePath({
    businessId,
    businessName: resolvedBusinessName,
    subfolder,
    fileName: uniqueName,
  });

  const storageRef = ref(storage, storagePath);
  const metadata: UploadMetadata = {
    contentType,
    cacheControl: 'public, max-age=31536000, immutable',
    customMetadata: {
      businessId,
      ...(resolvedBusinessName ? { businessName: resolvedBusinessName } : {}),
      subfolder,
      originalSize: String(file.size),
      compressedSize: String(blob.size),
    },
  };

  await uploadBytes(storageRef, blob, metadata);
  return await getDownloadURL(storageRef);
}

/**
 * Compresses and uploads a user's profile avatar to:
 * users/{userId}/avatar/avatar_{timestamp}_{rand}.{ext}
 */
export async function uploadUserAvatar(userId: string, file: File): Promise<string> {
  if (!userId || !file) {
    throw new Error('Invalid parameters for avatar upload');
  }
  assertSafeUploadFile(file, false);

  const { blob, contentType, extension } = await compressImageForStorage(file, 'avatar');
  const randomSuffix = generateSecureUploadSuffix();
  const uniqueName = `avatar_${Date.now()}_${randomSuffix}.${extension}`;
  const storageRef = ref(storage, `users/${userId}/avatar/${uniqueName}`);

  const metadata: UploadMetadata = {
    contentType,
    cacheControl: 'public, max-age=31536000, immutable',
    customMetadata: {
      userId,
      originalSize: String(file.size),
      compressedSize: String(blob.size),
    },
  };

  await uploadBytes(storageRef, blob, metadata);
  return await getDownloadURL(storageRef);
}
