import { db, storage } from './firebase';
import { collection, doc, getDocs, addDoc, updateDoc, deleteDoc, query, orderBy, serverTimestamp, where } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { getCachedData, invalidateCache } from './cache';

export interface Service {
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

// Upload service image
export const uploadServiceImage = async (businessId: string, file: File): Promise<string> => {
  const storageRef = ref(storage, `businesses/${businessId}/services/${Date.now()}_${file.name}`);
  await uploadBytes(storageRef, file);
  return await getDownloadURL(storageRef);
};

// Get all services
export const getServices = async (businessId: string): Promise<Service[]> => {
  if (!businessId) return [];
  return getCachedData(`services_${businessId}`, async () => {
    const servicesRef = collection(db, `businesses/${businessId}/services`);
    const q = query(servicesRef, orderBy('createdAt', 'desc'));
    const snapshot = await getDocs(q);
    
    return snapshot.docs.map(doc => {
      const data = doc.data();
      return {
        id: doc.id,
        ...data,
        expiresAt: data.expiresAt ? data.expiresAt.toDate() : null,
        createdAt: data.createdAt?.toDate(),
        updatedAt: data.updatedAt?.toDate()
      };
    }) as Service[];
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
  
  invalidateCache(`services_${businessId}`);
  return docRef.id;
};

// Update a service
export const updateService = async (businessId: string, serviceId: string, data: Partial<Service>): Promise<void> => {
  const serviceRef = doc(db, `businesses/${businessId}/services`, serviceId);
  await updateDoc(serviceRef, {
    ...data,
    updatedAt: serverTimestamp()
  });
  invalidateCache(`services_${businessId}`);
};

// Delete a service
export const deleteService = async (businessId: string, serviceId: string): Promise<void> => {
  const serviceRef = doc(db, `businesses/${businessId}/services`, serviceId);
  await deleteDoc(serviceRef);
  invalidateCache(`services_${businessId}`);
};
