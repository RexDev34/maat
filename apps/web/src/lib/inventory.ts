import { db, storage } from './firebase';
import { collection, doc, getDocs, addDoc, updateDoc, deleteDoc, query, orderBy, serverTimestamp } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { getCachedData, invalidateCache } from './cache';

export interface Product {
  id?: string;
  name: string;
  description?: string;
  sku: string;
  price: number;
  cost: number;
  stock: number;
  minStockAlert: number;
  category: string;
  isActive: boolean;
  imageUrl?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

// Upload a product image to Firebase Storage
export const uploadProductImage = async (businessId: string, file: File): Promise<string> => {
  if (!businessId || !file) throw new Error("Invalid parameters for upload");
  
  // Create a unique filename
  const fileExtension = file.name.split('.').pop();
  const uniqueName = `${Date.now()}_${Math.random().toString(36).substring(2, 9)}.${fileExtension}`;
  const storageRef = ref(storage, `businesses/${businessId}/products/${uniqueName}`);
  
  // Upload and get URL
  await uploadBytes(storageRef, file);
  const downloadUrl = await getDownloadURL(storageRef);
  
  return downloadUrl;
};

// Get all products for a specific business
export const getProducts = async (businessId: string): Promise<Product[]> => {
  if (!businessId) return [];
  return getCachedData(`products_${businessId}`, async () => {
    const productsRef = collection(db, `businesses/${businessId}/products`);
    const q = query(productsRef, orderBy('createdAt', 'desc'));
    const snapshot = await getDocs(q);
    
    return snapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data(),
      createdAt: doc.data().createdAt?.toDate(),
      updatedAt: doc.data().updatedAt?.toDate()
    })) as Product[];
  });
};

// Add a new product
export const addProduct = async (businessId: string, product: Omit<Product, 'id'>): Promise<string> => {
  const productsRef = collection(db, `businesses/${businessId}/products`);
  const docRef = await addDoc(productsRef, {
    ...product,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });
  
  invalidateCache(`products_${businessId}`);
  return docRef.id;
};

// Update an existing product
export const updateProduct = async (businessId: string, productId: string, data: Partial<Product>): Promise<void> => {
  const productRef = doc(db, `businesses/${businessId}/products`, productId);
  await updateDoc(productRef, {
    ...data,
    updatedAt: serverTimestamp()
  });
  invalidateCache(`products_${businessId}`);
};

// Delete a product
export const deleteProduct = async (businessId: string, productId: string): Promise<void> => {
  const productRef = doc(db, `businesses/${businessId}/products`, productId);
  await deleteDoc(productRef);
  invalidateCache(`products_${businessId}`);
};
