import { db } from './firebase';
import {
  doc,
  getDoc,
  updateDoc,
  collection,
  getDocs,
  addDoc,
  deleteDoc,
  serverTimestamp,
  orderBy,
  query,
} from 'firebase/firestore';
import { getCachedData, invalidateCache, updateCachedData } from './cache';
import { uploadCompressedBusinessAsset } from './storage-uploads';
import { evaluateBusinessHoursStatus } from '@maat/core';

export interface BusinessHoursDay {
  open: string;
  close: string;
  closed?: boolean;
}

export interface BusinessSettings {
  name: string;
  taxRate: number; // e.g. 16 for 16%
  currency: string; // e.g. 'USD', 'MXN'
  receiptTagline?: string;
  receiptFooterMessage?: string;
  receiptPolicies?: string;
  receiptPaperWidth?: '80mm' | '58mm';
  logoUrl?: string;
  bannerUrl?: string;
  // Public Storefront & Marketplace Profile
  slug?: string;
  nicheId?: string;
  businessTypeName?: string;
  description?: string;
  address?: string;
  city?: string;
  state?: string;
  phone?: string;
  whatsapp?: string;
  lat?: number | null;
  lng?: number | null;
  isPublic?: boolean;
  ratingAverage?: number;
  ratingCount?: number;
  hours?: Record<string, BusinessHoursDay>;
}

export interface BusinessPromotion {
  id?: string;
  businessId: string;
  businessName: string;
  title: string;
  description: string;
  discountTag: string;
  couponCode?: string;
  originalPrice?: number | null; // centavos for Maat Mobile consistency
  discountedPrice?: number | null; // centavos
  terms?: string;
  active: boolean;
  validUntil?: number | null;
  createdAt?: any;
}

const BUSINESS_DOC_TTL_MS = 15 * 60 * 1000;
const PROMOTIONS_TTL_MS = 10 * 60 * 1000;

function normalizeTimestampField(val: any): Date | undefined {
  if (!val) return undefined;
  if (val instanceof Date) return val;
  if (typeof val?.toDate === 'function') return val.toDate();
  const parsed = new Date(val);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

/**
 * Shared cached reader for businesses/{businessId} so getBusinessSettings and
 * getActivePlan reuse a single Firestore read across admin navigation.
 */
export const getBusinessRawDoc = async (
  businessId: string
): Promise<Record<string, any> | null> => {
  if (!businessId) return null;
  return getCachedData(
    `business_doc_${businessId}`,
    async () => {
      const docRef = doc(db, 'businesses', businessId);
      const snapshot = await getDoc(docRef);
      if (!snapshot.exists()) return null;
      const data = snapshot.data();
      return {
        ...data,
        trialStartDate: normalizeTimestampField(data.trialStartDate),
        createdAt: normalizeTimestampField(data.createdAt),
        updatedAt: normalizeTimestampField(data.updatedAt),
      };
    },
    BUSINESS_DOC_TTL_MS
  );
};

export const getBusinessSettings = async (businessId: string): Promise<BusinessSettings | null> => {
  if (!businessId) return null;
  const data = await getBusinessRawDoc(businessId);
  if (!data) return null;

  return {
    name: data.name || '',
    taxRate: data.settings?.taxRate || 0,
    currency: data.settings?.currency || data.currency || 'MXN',
    receiptTagline: data.settings?.receiptTagline || '',
    receiptFooterMessage: data.settings?.receiptFooterMessage || '',
    receiptPolicies: data.settings?.receiptPolicies || '',
    receiptPaperWidth: data.settings?.receiptPaperWidth === '58mm' ? '58mm' : '80mm',
    logoUrl: data.settings?.logoUrl || data.logoUrl || '',
    bannerUrl: data.settings?.bannerUrl || data.bannerUrl || '',
    slug: data.slug || '',
    nicheId: data.nicheId || data.businessTypeId || 'celulares',
    businessTypeName: data.businessTypeName || 'Reparación y Venta de Celulares',
    description: data.description || '',
    address: data.address || '',
    city: data.city || '',
    state: data.state || '',
    phone: data.phone || '',
    whatsapp: data.whatsapp || '',
    lat: typeof data.lat === 'number' ? data.lat : null,
    lng: typeof data.lng === 'number' ? data.lng : null,
    isPublic: data.isPublic !== false,
    ratingAverage: typeof data.ratingAverage === 'number' ? data.ratingAverage : 0,
    ratingCount:
      typeof data.ratingCount === 'number'
        ? data.ratingCount
        : typeof data.reviewCount === 'number'
          ? data.reviewCount
          : 0,
    hours: data.hours || {
      lun: { open: '09:00', close: '19:00', closed: false },
      mar: { open: '09:00', close: '19:00', closed: false },
      mie: { open: '09:00', close: '19:00', closed: false },
      jue: { open: '09:00', close: '19:00', closed: false },
      vie: { open: '09:00', close: '19:00', closed: false },
      sab: { open: '10:00', close: '15:00', closed: false },
      dom: { open: '10:00', close: '14:00', closed: true },
    },
  };
};

export const updateBusinessSettings = async (
  businessId: string,
  settings: Partial<BusinessSettings>
): Promise<void> => {
  if (!businessId) return;
  const docRef = doc(db, 'businesses', businessId);

  const updates: Record<string, any> = {};
  const topLevelPatch: Record<string, any> = {};
  const nestedSettingsPatch: Record<string, any> = {};

  if (settings.name !== undefined) {
    updates.name = settings.name;
    topLevelPatch.name = settings.name;
  }
  if (settings.taxRate !== undefined) {
    updates['settings.taxRate'] = settings.taxRate;
    nestedSettingsPatch.taxRate = settings.taxRate;
  }
  if (settings.currency !== undefined) {
    updates['settings.currency'] = settings.currency;
    updates.currency = settings.currency;
    nestedSettingsPatch.currency = settings.currency;
    topLevelPatch.currency = settings.currency;
  }
  if (settings.receiptTagline !== undefined) {
    updates['settings.receiptTagline'] = settings.receiptTagline;
    nestedSettingsPatch.receiptTagline = settings.receiptTagline;
  }
  if (settings.receiptFooterMessage !== undefined) {
    updates['settings.receiptFooterMessage'] = settings.receiptFooterMessage;
    nestedSettingsPatch.receiptFooterMessage = settings.receiptFooterMessage;
  }
  if (settings.receiptPolicies !== undefined) {
    updates['settings.receiptPolicies'] = settings.receiptPolicies;
    nestedSettingsPatch.receiptPolicies = settings.receiptPolicies;
  }
  if (settings.receiptPaperWidth !== undefined) {
    updates['settings.receiptPaperWidth'] = settings.receiptPaperWidth;
    nestedSettingsPatch.receiptPaperWidth = settings.receiptPaperWidth;
  }
  if (settings.logoUrl !== undefined) {
    updates['settings.logoUrl'] = settings.logoUrl;
    updates.logoUrl = settings.logoUrl;
    nestedSettingsPatch.logoUrl = settings.logoUrl;
    topLevelPatch.logoUrl = settings.logoUrl;
  }
  if (settings.bannerUrl !== undefined) {
    updates['settings.bannerUrl'] = settings.bannerUrl;
    updates.bannerUrl = settings.bannerUrl;
    nestedSettingsPatch.bannerUrl = settings.bannerUrl;
    topLevelPatch.bannerUrl = settings.bannerUrl;
  }
  if (settings.slug !== undefined) {
    const cleanSlug = settings.slug
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '');
    if (cleanSlug) {
      updates.slug = cleanSlug;
      topLevelPatch.slug = cleanSlug;
    }
  }
  if (settings.nicheId !== undefined) {
    updates.nicheId = settings.nicheId;
    updates.businessTypeId = settings.nicheId;
    topLevelPatch.nicheId = settings.nicheId;
    topLevelPatch.businessTypeId = settings.nicheId;
  }
  if (settings.businessTypeName !== undefined) {
    updates.businessTypeName = settings.businessTypeName;
    topLevelPatch.businessTypeName = settings.businessTypeName;
  }
  if (settings.description !== undefined) {
    updates.description = settings.description;
    topLevelPatch.description = settings.description;
  }
  if (settings.address !== undefined) {
    updates.address = settings.address;
    topLevelPatch.address = settings.address;
  }
  if (settings.city !== undefined) {
    updates.city = settings.city;
    topLevelPatch.city = settings.city;
  }
  if (settings.state !== undefined) {
    updates.state = settings.state;
    topLevelPatch.state = settings.state;
  }
  if (settings.phone !== undefined) {
    updates.phone = settings.phone;
    topLevelPatch.phone = settings.phone;
  }
  if (settings.whatsapp !== undefined) {
    updates.whatsapp = settings.whatsapp;
    topLevelPatch.whatsapp = settings.whatsapp;
  }
  if (settings.lat !== undefined) {
    updates.lat = settings.lat;
    topLevelPatch.lat = settings.lat;
  }
  if (settings.lng !== undefined) {
    updates.lng = settings.lng;
    topLevelPatch.lng = settings.lng;
  }
  if (settings.isPublic !== undefined) {
    updates.isPublic = settings.isPublic;
    topLevelPatch.isPublic = settings.isPublic;
  }
  if (settings.hours !== undefined) {
    const normalizedHours: Record<string, BusinessHoursDay> = {};
    for (const key of ['lun', 'mar', 'mie', 'jue', 'vie', 'sab', 'dom']) {
      const day = settings.hours[key];
      normalizedHours[key] = {
        open: day?.closed ? '' : (day?.open || '09:00'),
        close: day?.closed ? '' : (day?.close || '19:00'),
        closed: Boolean(day?.closed),
      };
    }
    updates.hours = normalizedHours;
    topLevelPatch.hours = normalizedHours;

    const detectedTz =
      typeof Intl !== 'undefined'
        ? Intl.DateTimeFormat().resolvedOptions().timeZone
        : undefined;
    if (detectedTz) {
      updates.timeZone = detectedTz;
      topLevelPatch.timeZone = detectedTz;
    }
    const openStatus = evaluateBusinessHoursStatus(normalizedHours, detectedTz);
    if (openStatus) {
      updates.isOpenNow = openStatus.isOpen;
      topLevelPatch.isOpenNow = openStatus.isOpen;
    }
  }
  updates.updatedAt = serverTimestamp();

  await updateDoc(docRef, updates);

  const patched = updateCachedData<Record<string, any> | null>(
    `business_doc_${businessId}`,
    (current) => {
      if (!current) return current;
      return {
        ...current,
        ...topLevelPatch,
        settings: {
          ...(current.settings || {}),
          ...nestedSettingsPatch,
        },
        updatedAt: new Date(),
      };
    }
  );
  if (!patched) {
    invalidateCache(`business_doc_${businessId}`);
  }
  invalidateCache(`business_settings_${businessId}`);
  invalidateCache(`active_plan_${businessId}`);
  invalidateCache('marketplace_businesses_');
  invalidateCache('public_profile_');
};

export const uploadBusinessLogo = async (
  businessId: string,
  file: File,
  businessName?: string
): Promise<string> => {
  return uploadCompressedBusinessAsset({
    businessId,
    businessName,
    subfolder: 'assets',
    file,
    filePrefix: 'logo',
  });
};

export const uploadBusinessBanner = async (
  businessId: string,
  file: File,
  businessName?: string
): Promise<string> => {
  return uploadCompressedBusinessAsset({
    businessId,
    businessName,
    subfolder: 'assets',
    file,
    filePrefix: 'banner',
    compressionOverride: {
      maxWidth: 1600,
      maxHeight: 900,
      initialQuality: 0.82,
      minQuality: 0.55,
      targetMaxBytes: 320 * 1024,
    },
  });
};

export const getBusinessPromotions = async (businessId: string): Promise<BusinessPromotion[]> => {
  if (!businessId) return [];
  return getCachedData(
    `business_promotions_${businessId}`,
    async () => {
      const snap = await getDocs(
        query(collection(db, `businesses/${businessId}/promotions`), orderBy('createdAt', 'desc'))
      );
      return snap.docs.map((d) => ({ id: d.id, ...d.data() })) as BusinessPromotion[];
    },
    PROMOTIONS_TTL_MS
  );
};

export const createBusinessPromotion = async (
  businessId: string,
  promo: Omit<BusinessPromotion, 'id' | 'businessId' | 'createdAt'>
): Promise<string> => {
  const refCol = collection(db, `businesses/${businessId}/promotions`);
  const docRef = await addDoc(refCol, {
    ...promo,
    businessId,
    createdAt: serverTimestamp(),
  });
  updateCachedData<BusinessPromotion[]>(`business_promotions_${businessId}`, (list) => [
    {
      ...promo,
      id: docRef.id,
      businessId,
      createdAt: new Date(),
    },
    ...list,
  ]);
  return docRef.id;
};

export const toggleBusinessPromotion = async (
  businessId: string,
  promoId: string,
  active: boolean
): Promise<void> => {
  await updateDoc(doc(db, `businesses/${businessId}/promotions`, promoId), {
    active,
  });
  updateCachedData<BusinessPromotion[]>(`business_promotions_${businessId}`, (list) =>
    list.map((p) => (p.id === promoId ? { ...p, active } : p))
  );
};

export const deleteBusinessPromotion = async (
  businessId: string,
  promoId: string
): Promise<void> => {
  await deleteDoc(doc(db, `businesses/${businessId}/promotions`, promoId));
  updateCachedData<BusinessPromotion[]>(`business_promotions_${businessId}`, (list) =>
    list.filter((p) => p.id !== promoId)
  );
};
