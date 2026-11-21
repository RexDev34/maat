import { db, storage } from './firebase';
import { doc, getDoc, updateDoc } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { getCachedData, invalidateCache } from './cache';

export interface BusinessSettings {
  name: string;
  taxRate: number; // e.g. 16 for 16%
  currency: string; // e.g. 'USD', 'MXN'
  receiptFooterMessage?: string;
  logoUrl?: string;
}

export const getBusinessSettings = async (businessId: string): Promise<BusinessSettings | null> => {
  if (!businessId) return null;
  return getCachedData(`business_settings_${businessId}`, async () => {
    const docRef = doc(db, 'businesses', businessId);
    const snapshot = await getDoc(docRef);
    
    if (snapshot.exists()) {
      const data = snapshot.data();
      return {
        name: data.name || '',
        taxRate: data.settings?.taxRate || 0,
        currency: data.settings?.currency || 'USD',
        receiptFooterMessage: data.settings?.receiptFooterMessage || '',
        logoUrl: data.settings?.logoUrl || '',
      };
    }
    return null;
  }, 10 * 60 * 1000);
};

export const updateBusinessSettings = async (businessId: string, settings: Partial<BusinessSettings>): Promise<void> => {
  if (!businessId) return;
  const docRef = doc(db, 'businesses', businessId);
  
  const updates: any = {};
  if (settings.name !== undefined) updates.name = settings.name;
  if (settings.taxRate !== undefined) updates['settings.taxRate'] = settings.taxRate;
  if (settings.currency !== undefined) updates['settings.currency'] = settings.currency;
  if (settings.receiptFooterMessage !== undefined) updates['settings.receiptFooterMessage'] = settings.receiptFooterMessage;
  if (settings.logoUrl !== undefined) updates['settings.logoUrl'] = settings.logoUrl;

  await updateDoc(docRef, updates);
  invalidateCache(`business_settings_${businessId}`);
  invalidateCache(`active_plan_${businessId}`);
};

export const uploadBusinessLogo = async (businessId: string, file: File): Promise<string> => {
  if (!businessId || !file) throw new Error("Invalid parameters for upload");
  
  const fileExtension = file.name.split('.').pop();
  const uniqueName = `logo_${Date.now()}.${fileExtension}`;
  const storageRef = ref(storage, `businesses/${businessId}/assets/${uniqueName}`);
  
  await uploadBytes(storageRef, file);
  return await getDownloadURL(storageRef);
};
