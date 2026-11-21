import { db, storage } from './firebase';
import { collection, doc, runTransaction, serverTimestamp, getDocs, query, orderBy, limit, where } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { Product } from './inventory';
import { createNotification } from './notifications';
import { getCachedData, invalidateCache } from './cache';

export type PaymentMethod = 'CASH' | 'CARD' | 'TRANSFER';

export interface CartItem {
  product: any; // Can be Product or Service
  quantity: number;
}

export interface Sale {
  id?: string;
  folio: number;
  items: {
    productId: string;
    name: string;
    price: number;
    cost: number;
    quantity: number;
    total: number;
  }[];
  subtotal: number;
  tax: number;
  total: number;
  paymentMethod: PaymentMethod;
  amountPaid: number;
  change: number;
  cashierId: string;
  customerId?: string;
  customerName?: string;
  receiptUrl?: string;
  createdAt?: any;
}

export const uploadReceiptImage = async (businessId: string, file: File): Promise<string> => {
  if (!businessId || !file) throw new Error("Invalid parameters for upload");
  
  const fileExtension = file.name.split('.').pop();
  const uniqueName = `${Date.now()}_${Math.random().toString(36).substring(2, 9)}.${fileExtension}`;
  const storageRef = ref(storage, `businesses/${businessId}/receipts/${uniqueName}`);
  
  await uploadBytes(storageRef, file);
  return await getDownloadURL(storageRef);
};

export const getSales = async (businessId: string, limitCount = 50): Promise<Sale[]> => {
  if (!businessId) return [];
  return getCachedData(`sales_${businessId}_${limitCount}`, async () => {
    const salesRef = collection(db, `businesses/${businessId}/sales`);
    const q = query(salesRef, orderBy('createdAt', 'desc'), limit(limitCount));
    const snapshot = await getDocs(q);
    
    return snapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data(),
      createdAt: doc.data().createdAt?.toDate()
    })) as Sale[];
  });
};

export const getSalesByDateRange = async (businessId: string, startDate: Date, endDate: Date): Promise<Sale[]> => {
  if (!businessId) return [];
  const cacheKey = `sales_${businessId}_range_${startDate.getTime()}_${endDate.getTime()}`;
  return getCachedData(cacheKey, async () => {
    const salesRef = collection(db, `businesses/${businessId}/sales`);
    // Ideally we'd use where('createdAt', '>=', startDate) but that might require an index.
    // Given this is a report, let's just fetch recent sales or rely on the same technique if it fails.
    // Actually, where on createdAt and orderBy createdAt usually doesn't require composite index if it's the same field.
    const q = query(
      salesRef,
      where('createdAt', '>=', startDate),
      where('createdAt', '<=', endDate),
      orderBy('createdAt', 'desc')
    );
    
    const snapshot = await getDocs(q);
    
    return snapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data(),
      createdAt: doc.data().createdAt?.toDate()
    })) as Sale[];
  });
};

export const getCustomerSales = async (businessId: string, customerId: string, limitCount = 50): Promise<Sale[]> => {
  if (!businessId || !customerId) return [];
  return getCachedData(`sales_${businessId}_customer_${customerId}_${limitCount}`, async () => {
    const salesRef = collection(db, `businesses/${businessId}/sales`);
    // Remove orderBy('createdAt', 'desc') to avoid requiring a composite index. Sort in memory instead.
    const q = query(salesRef, where('customerId', '==', customerId), limit(limitCount));
    const snapshot = await getDocs(q);
    
    const sales = snapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data(),
      createdAt: doc.data().createdAt?.toDate()
    })) as Sale[];
    
    // Sort descending by date
    return sales.sort((a, b) => {
      const dateA = a.createdAt ? a.createdAt.getTime() : 0;
      const dateB = b.createdAt ? b.createdAt.getTime() : 0;
      return dateB - dateA;
    });
  });
};

/**
 * Processes a sale: Saves the transaction and updates inventory stock atomically.
 */
export const processSale = async (
  businessId: string, 
  cartItems: CartItem[], 
  paymentMethod: PaymentMethod,
  amountPaid: number,
  change: number,
  cashierId: string,
  tax: number,
  customerId?: string,
  customerName?: string,
  receiptUrl?: string
): Promise<string> => {
  if (!businessId || cartItems.length === 0) throw new Error("Invalid sale data");

  // 1. Consolidate identical items in cart to prevent duplicate transaction document locks (DAT-01)
  const consolidatedMap = new Map<string, CartItem>();
  for (const item of cartItems) {
    const key = item.product.id || `${item.product.name}_${item.product.price}`;
    if (consolidatedMap.has(key)) {
      consolidatedMap.get(key)!.quantity += item.quantity;
    } else {
      consolidatedMap.set(key, { ...item });
    }
  }
  const uniqueCartItems = Array.from(consolidatedMap.values());

  // Check for active open cash shift (DAT-02)
  const shiftsRef = collection(db, `businesses/${businessId}/cashShifts`);
  const openShiftQuery = query(shiftsRef, where('status', '==', 'OPEN'), limit(1));
  const openShiftSnap = await getDocs(openShiftQuery);
  const activeShiftRef = !openShiftSnap.empty ? openShiftSnap.docs[0].ref : null;

  const notificationsToSend: Array<{ type: 'LOW_STOCK' | 'SALE'; title: string; message: string; link: string }> = [];
  let calculatedFinalTotal = 0;

  const saleId = await runTransaction(db, async (transaction) => {
    // 0. Get current folio
    const metadataRef = doc(db, `businesses/${businessId}/metadata`, 'sales');
    const metadataDoc = await transaction.get(metadataRef);
    let nextFolio = 1;
    if (metadataDoc.exists()) {
      nextFolio = (metadataDoc.data().lastFolio || 0) + 1;
    }

    // 1. Filter out services and prepare product references
    const physicalProducts = uniqueCartItems.filter(item => !item.product.isService);
    const productRefs = physicalProducts.map(item => 
      doc(db, `businesses/${businessId}/products`, item.product.id!)
    );
    
    const [productDocs, activeShiftDoc] = await Promise.all([
      Promise.all(productRefs.map(ref => transaction.get(ref))),
      activeShiftRef ? transaction.get(activeShiftRef) : Promise.resolve(null),
    ]);

    const saleItems = [];
    let subtotal = 0;
    let productDocIndex = 0;

    // 2. Check stock and calculate totals securely from the DB data
    for (let i = 0; i < uniqueCartItems.length; i++) {
      const cartItem = uniqueCartItems[i];
      
      if (cartItem.product.isService) {
        // Services don't need stock checking
        const itemTotal = cartItem.product.price * cartItem.quantity;
        subtotal += itemTotal;
        
        saleItems.push({
          productId: cartItem.product.id!,
          name: cartItem.product.name,
          price: cartItem.product.price,
          cost: 0,
          quantity: cartItem.quantity,
          total: itemTotal,
          isService: true
        });
        continue;
      }

      // Handle physical product
      const pDoc = productDocs[productDocIndex];
      productDocIndex++;
      
      if (!pDoc.exists()) {
        throw new Error(`Product ${cartItem.product.name} no longer exists.`);
      }

      const dbProduct = pDoc.data() as Product;
      
      if (dbProduct.stock < cartItem.quantity) {
        throw new Error(`Not enough stock for ${dbProduct.name}. Only ${dbProduct.stock} left.`);
      }

      const itemTotal = dbProduct.price * cartItem.quantity;
      subtotal += itemTotal;

      saleItems.push({
        productId: pDoc.id,
        name: dbProduct.name,
        price: dbProduct.price,
        cost: dbProduct.cost || 0,
        quantity: cartItem.quantity,
        total: itemTotal
      });

      // 3. Deduct stock
      const newStock = dbProduct.stock - cartItem.quantity;
      transaction.update(pDoc.ref, {
        stock: newStock,
        updatedAt: serverTimestamp()
      });
      
      if (newStock <= 5 && dbProduct.stock > 5) {
        notificationsToSend.push({
          type: 'LOW_STOCK',
          title: 'Low Stock Alert',
          message: `Product ${dbProduct.name} is running low (${newStock} left).`,
          link: '/admin/inventory'
        });
      } else if (newStock <= 0 && dbProduct.stock > 0) {
        notificationsToSend.push({
          type: 'LOW_STOCK',
          title: 'Out of Stock',
          message: `Product ${dbProduct.name} is completely out of stock!`,
          link: '/admin/inventory'
        });
      }
    }

    const finalTotal = subtotal + tax;
    calculatedFinalTotal = finalTotal;

    // 4. Create the sale document
    const salesCollectionRef = doc(collection(db, `businesses/${businessId}/sales`));

    const saleRecord: Sale = {
      folio: nextFolio,
      items: saleItems,
      subtotal,
      tax,
      total: finalTotal,
      paymentMethod,
      amountPaid,
      change,
      cashierId,
      createdAt: serverTimestamp()
    };

    if (customerId) saleRecord.customerId = customerId;
    if (customerName) saleRecord.customerName = customerName;
    if (receiptUrl) saleRecord.receiptUrl = receiptUrl;

    transaction.set(salesCollectionRef, saleRecord);
    transaction.set(metadataRef, { lastFolio: nextFolio }, { merge: true });

    // 5. Update cash shift if one is currently open (DAT-02)
    if (activeShiftDoc && activeShiftDoc.exists() && activeShiftDoc.data().status === 'OPEN') {
      const shiftData = activeShiftDoc.data();
      const isCash = paymentMethod === 'CASH';
      const newShiftBalance = isCash
        ? (shiftData.currentBalance || 0) + finalTotal
        : (shiftData.currentBalance || 0);
      const newSalesIncome = (shiftData.salesIncome || 0) + finalTotal;
      const movements = shiftData.movements || [];

      movements.push({
        id: `mov_pos_${Date.now()}`,
        type: 'SALE',
        amount: finalTotal,
        notes: `Venta POS #${nextFolio} (${paymentMethod})`,
        createdAt: new Date(),
      });

      transaction.update(activeShiftDoc.ref, {
        currentBalance: newShiftBalance,
        salesIncome: newSalesIncome,
        movements,
        updatedAt: serverTimestamp(),
      });
    }

    return salesCollectionRef.id;
  });

  // Notifications triggered outside the transaction retry loop
  for (const n of notificationsToSend) {
    createNotification(businessId, n.type, n.title, n.message, n.link);
  }

  if (calculatedFinalTotal >= 100) {
    createNotification(businessId, 'SALE', 'Large Sale Completed', `A sale of $${calculatedFinalTotal.toFixed(2)} was just processed.`, '/admin/transactions');
  }

  // Invalidate caches
  invalidateCache(`sales_${businessId}`);
  if (customerId) {
    invalidateCache(`sales_${businessId}_customer_${customerId}`);
  }
  // Also invalidate products and cash shift caches
  invalidateCache(`products_${businessId}`);
  invalidateCache(`cash_shift_active_${businessId}`);
  invalidateCache(`cash_shift_${businessId}`);

  return saleId;
};
