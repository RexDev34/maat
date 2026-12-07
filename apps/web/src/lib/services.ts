import { db } from './firebase';
import {
  collection,
  doc,
  addDoc,
  updateDoc,
  deleteDoc,
  serverTimestamp,
  DocumentSnapshot,
  QueryDocumentSnapshot,
} from 'firebase/firestore';
import { invalidateCache, updateCachedData } from './cache';
import { uploadCompressedBusinessAsset } from './storage-uploads';
import { CursorPage, fetchCollectionPage, fetchCollectionWithDeltaSync } from './delta-sync';

export interface Service {
  /** Excede el plan actual: visible pero en solo lectura (lo marca el servidor). */
  overLimit?: boolean;
  overLimitReason?: string;
  id?: string;
  name: string;
  description: string;
  price: number;
  imageUrl?: string;
  duration?: string;
  estimatedDeliveryTime?: string;
  expiresAt?: Date | null;
  isPromo?: boolean;
  createdAt?: any;
  updatedAt?: any;
}

const SERVICES_TTL_MS = 10 * 60 * 1000;

// Compress and upload service image to businesses/{BusinessName}/services/
export const uploadServiceImage = async (
  businessId: string,
  file: File,
  businessName?: string
): Promise<string> => {
  return uploadCompressedBusinessAsset({
    businessId,
    businessName,
    subfolder: 'services',
    file,
    filePrefix: 'service',
  });
};

const mapServiceDoc = (docSnap: QueryDocumentSnapshot): Service => {
  const data = docSnap.data();
  return {
    id: docSnap.id,
    ...data,
    expiresAt: data.expiresAt ? data.expiresAt.toDate() : null,
    createdAt: data.createdAt?.toDate(),
    updatedAt: data.updatedAt?.toDate(),
  } as Service;
};

const sortServicesDesc = (items: Service[]): Service[] =>
  [...items].sort((a, b) => {
    const tA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const tB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    return tB - tA;
  });

// Get services using TTL cache + incremental Delta Sync
export const getServices = async (businessId: string, maxLimit = 200): Promise<Service[]> => {
  if (!businessId) return [];
  return fetchCollectionWithDeltaSync<Service>({
    cacheKey: `services_${businessId}`,
    collectionPath: `businesses/${businessId}/services`,
    maxLimit,
    orderByField: 'createdAt',
    orderDirection: 'desc',
    ttlMs: SERVICES_TTL_MS,
    mapDoc: mapServiceDoc,
    sortItems: sortServicesDesc,
  });
};

export const getServicesPage = async (
  businessId: string,
  pageSize = 30,
  cursor?: DocumentSnapshot | null
): Promise<CursorPage<Service>> => {
  if (!businessId) return { items: [], lastDoc: null, hasMore: false };
  return fetchCollectionPage<Service>({
    collectionPath: `businesses/${businessId}/services`,
    orderByField: 'createdAt',
    orderDirection: 'desc',
    pageSize,
    cursor,
    mapDoc: mapServiceDoc,
  });
};

// Add a new service
export const addService = async (businessId: string, service: Omit<Service, 'id'>): Promise<string> => {
  const servicesRef = collection(db, `businesses/${businessId}/services`);
  const docRef = await addDoc(servicesRef, {
    ...service,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });

  const now = new Date();
  updateCachedData<Service[]>(`services_${businessId}`, (list) => [
    { id: docRef.id, ...service, createdAt: now, updatedAt: now },
    ...list,
  ]);
  invalidateCache(`count_services_${businessId}`);
  return docRef.id;
};

// Update a service
export const updateService = async (businessId: string, serviceId: string, data: Partial<Service>): Promise<void> => {
  const serviceRef = doc(db, `businesses/${businessId}/services`, serviceId);
  await updateDoc(serviceRef, {
    ...data,
    updatedAt: serverTimestamp()
  });

  const now = new Date();
  updateCachedData<Service[]>(`services_${businessId}`, (list) =>
    list.map((s) => (s.id === serviceId ? { ...s, ...data, updatedAt: now } : s))
  );
};

// Delete a service
export const deleteService = async (businessId: string, serviceId: string): Promise<void> => {
  const serviceRef = doc(db, `businesses/${businessId}/services`, serviceId);
  await deleteDoc(serviceRef);

  updateCachedData<Service[]>(`services_${businessId}`, (list) =>
    list.filter((s) => s.id !== serviceId)
  );
  invalidateCache(`count_services_${businessId}`);
};
