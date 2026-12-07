import { db } from './firebase';
import {
  collection,
  doc,
  getDocs,
  addDoc,
  updateDoc,
  deleteDoc,
  query,
  orderBy,
  limit,
  serverTimestamp,
} from 'firebase/firestore';
import { getCachedData, updateCachedData } from './cache';

export interface Supplier {
  id: string;
  businessId: string;
  name: string;
  contactName: string;
  phone: string;
  email: string;
  address: string;
  category: string;
  leadTimeDays: number;
  notes: string;
  createdAt?: any;
  updatedAt?: any;
}

const SUPPLIERS_TTL_MS = 10 * 60 * 1000;

export const getSuppliers = async (businessId: string, maxLimit = 200): Promise<Supplier[]> => {
  if (!businessId) return [];
  return getCachedData(
    `suppliers_${businessId}`,
    async () => {
      const q = query(
        collection(db, `businesses/${businessId}/suppliers`),
        orderBy('createdAt', 'desc'),
        limit(maxLimit)
      );
      const snap = await getDocs(q);
      return snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<Supplier, 'id'>),
      })) as Supplier[];
    },
    SUPPLIERS_TTL_MS
  );
};

export const addSupplier = async (
  businessId: string,
  supplier: Omit<Supplier, 'id' | 'businessId' | 'createdAt' | 'updatedAt'>
): Promise<Supplier> => {
  const docRef = await addDoc(collection(db, `businesses/${businessId}/suppliers`), {
    ...supplier,
    businessId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  const created: Supplier = {
    id: docRef.id,
    businessId,
    ...supplier,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  updateCachedData<Supplier[]>(`suppliers_${businessId}`, (list) => [created, ...list]);
  return created;
};

export const updateSupplier = async (
  businessId: string,
  supplierId: string,
  data: Partial<Omit<Supplier, 'id' | 'businessId'>>
): Promise<void> => {
  await updateDoc(doc(db, `businesses/${businessId}/suppliers`, supplierId), {
    ...data,
    updatedAt: serverTimestamp(),
  });
  const now = new Date();
  updateCachedData<Supplier[]>(`suppliers_${businessId}`, (list) =>
    list.map((s) => (s.id === supplierId ? { ...s, ...data, updatedAt: now } : s))
  );
};

export const deleteSupplier = async (
  businessId: string,
  supplierId: string
): Promise<void> => {
  await deleteDoc(doc(db, `businesses/${businessId}/suppliers`, supplierId));
  updateCachedData<Supplier[]>(`suppliers_${businessId}`, (list) =>
    list.filter((s) => s.id !== supplierId)
  );
};
