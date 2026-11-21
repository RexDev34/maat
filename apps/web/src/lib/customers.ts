import { db } from './firebase';
import { collection, doc, getDocs, addDoc, updateDoc, deleteDoc, query, orderBy, serverTimestamp } from 'firebase/firestore';
import { createNotification } from './notifications';
import { getCachedData, invalidateCache } from './cache';

export interface Customer {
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

export const getCustomers = async (businessId: string): Promise<Customer[]> => {
  if (!businessId) return [];
  return getCachedData(`customers_${businessId}`, async () => {
    const customersRef = collection(db, `businesses/${businessId}/customers`);
    const q = query(customersRef, orderBy('name', 'asc'));
    const snapshot = await getDocs(q);
    
    return snapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data(),
      createdAt: doc.data().createdAt?.toDate(),
      updatedAt: doc.data().updatedAt?.toDate()
    })) as Customer[];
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
  
  invalidateCache(`customers_${businessId}`);
  return docRef.id;
};

export const updateCustomer = async (businessId: string, customerId: string, data: Partial<Customer>): Promise<void> => {
  const customerRef = doc(db, `businesses/${businessId}/customers`, customerId);
  await updateDoc(customerRef, {
    ...data,
    updatedAt: serverTimestamp()
  });
  invalidateCache(`customers_${businessId}`);
};

export const deleteCustomer = async (businessId: string, customerId: string): Promise<void> => {
  const customerRef = doc(db, `businesses/${businessId}/customers`, customerId);
  await deleteDoc(customerRef);
  invalidateCache(`customers_${businessId}`);
};
