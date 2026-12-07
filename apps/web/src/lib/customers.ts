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
import { createNotification } from './notifications';
import { invalidateCache, updateCachedData } from './cache';
import { CursorPage, fetchCollectionPage, fetchCollectionWithDeltaSync } from './delta-sync';

export interface Customer {
  /** Excede el plan actual: visible pero en solo lectura (lo marca el servidor). */
  overLimit?: boolean;
  overLimitReason?: string;
  id?: string;
  name: string;
  email?: string;
  phone?: string;
  whatsapp?: string;
  address?: string;
  notes?: string;
  createdAt?: any;
  updatedAt?: any;
}

const CUSTOMERS_TTL_MS = 10 * 60 * 1000;

const mapCustomerDoc = (docSnap: QueryDocumentSnapshot): Customer => ({
  id: docSnap.id,
  ...docSnap.data(),
  createdAt: docSnap.data().createdAt?.toDate(),
  updatedAt: docSnap.data().updatedAt?.toDate(),
} as Customer);

const sortCustomersAsc = (items: Customer[]): Customer[] =>
  [...items].sort((a, b) => (a.name || '').localeCompare(b.name || ''));

export const getCustomers = async (businessId: string, maxLimit = 500): Promise<Customer[]> => {
  if (!businessId) return [];
  return fetchCollectionWithDeltaSync<Customer>({
    cacheKey: `customers_${businessId}`,
    collectionPath: `businesses/${businessId}/customers`,
    maxLimit,
    orderByField: 'name',
    orderDirection: 'asc',
    ttlMs: CUSTOMERS_TTL_MS,
    mapDoc: mapCustomerDoc,
    sortItems: sortCustomersAsc,
  });
};

export const getCustomersPage = async (
  businessId: string,
  pageSize = 30,
  cursor?: DocumentSnapshot | null
): Promise<CursorPage<Customer>> => {
  if (!businessId) return { items: [], lastDoc: null, hasMore: false };
  return fetchCollectionPage<Customer>({
    collectionPath: `businesses/${businessId}/customers`,
    orderByField: 'name',
    orderDirection: 'asc',
    pageSize,
    cursor,
    mapDoc: mapCustomerDoc,
  });
};

export const addCustomer = async (businessId: string, customer: Omit<Customer, 'id'>): Promise<string> => {
  const customersRef = collection(db, `businesses/${businessId}/customers`);
  const docRef = await addDoc(customersRef, {
    ...customer,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });
  
  createNotification(
    businessId, 
    'NEW_CUSTOMER', 
    'New Customer Registered', 
    `${customer.name} was added to your directory.`, 
    '/admin/customers'
  );
  
  const now = new Date();
  updateCachedData<Customer[]>(`customers_${businessId}`, (list) =>
    [...list, { id: docRef.id, ...customer, createdAt: now, updatedAt: now }].sort((a, b) =>
      a.name.localeCompare(b.name)
    )
  );
  invalidateCache(`count_customers_${businessId}`);
  return docRef.id;
};

export const updateCustomer = async (businessId: string, customerId: string, data: Partial<Customer>): Promise<void> => {
  const customerRef = doc(db, `businesses/${businessId}/customers`, customerId);
  await updateDoc(customerRef, {
    ...data,
    updatedAt: serverTimestamp()
  });
  const now = new Date();
  updateCachedData<Customer[]>(`customers_${businessId}`, (list) =>
    list
      .map((c) => (c.id === customerId ? { ...c, ...data, updatedAt: now } : c))
      .sort((a, b) => a.name.localeCompare(b.name))
  );
};

export const deleteCustomer = async (businessId: string, customerId: string): Promise<void> => {
  const customerRef = doc(db, `businesses/${businessId}/customers`, customerId);
  await deleteDoc(customerRef);
  updateCachedData<Customer[]>(`customers_${businessId}`, (list) =>
    list.filter((c) => c.id !== customerId)
  );
  invalidateCache(`count_customers_${businessId}`);
};
