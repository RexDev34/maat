import { db } from './firebase';
import {
  collection,
  doc,
  runTransaction,
  serverTimestamp,
  getDoc,
  getDocs,
  getDocsFromServer,
  query,
  orderBy,
  limit,
  where,
  startAfter,
  DocumentSnapshot,
} from 'firebase/firestore';
import { Product } from './inventory';
import { CashShift } from '@maat/types';
import { createNotification } from './notifications';
import { getCachedData, invalidateCache, peekCachedData, updateCachedData } from './cache';
import { generateLocalId } from '@maat/core';
import { uploadCompressedBusinessAsset } from './storage-uploads';

export type PaymentMethod = 'CASH' | 'CARD' | 'TRANSFER';

export interface CartItem {
  product: any; // Can be Product or Service
  quantity: number;
}

export interface SaleExtraMetadata {
  customerPhone?: string;
  customerAddress?: string;
  authorizationCode?: string;
  taxRate?: number;
  /** QR de clientes (opcional, solo con el flag clientQrEnabled). */
  ticketToken?: string;
  pendingClientQrToken?: string;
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
    isService?: boolean;
  }[];
  subtotal: number;
  tax: number;
  taxRate?: number;
  total: number;
  discount?: number;
  discountPercent?: number;
  paymentMethod: PaymentMethod;
  authorizationCode?: string;
  amountPaid: number;
  change: number;
  cashierId: string;
  customerId?: string;
  customerName?: string;
  customerPhone?: string;
  customerAddress?: string;
  receiptUrl?: string;
  syncedFrom?: 'offline';
  localId?: string;
  createdAt?: any;
  /** QR de clientes: los llena el dispositivo al vender / el servidor al sincronizar. Todos opcionales. */
  ticketToken?: string;
  pendingClientQrToken?: string;
  clientQrStatus?: 'linked' | 'invalid' | 'limit' | 'error';
  status?: 'CANCELLED' | 'REFUNDED';
}

export interface OfflineSale {
  localId: string;
  businessId: string;
  cartItems: CartItem[];
  paymentMethod: PaymentMethod;
  authorizationCode?: string;
  amountPaid: number;
  change: number;
  cashierId: string;
  tax: number;
  taxRate?: number;
  customerId?: string;
  customerName?: string;
  customerPhone?: string;
  customerAddress?: string;
  receiptUrl?: string;
  subtotal: number;
  total: number;
  createdAt: string;
  synced: boolean;
  ticketToken?: string;
  pendingClientQrToken?: string;
}

const OFFLINE_SALES_KEY = (bid: string) => `maat_offline_sales_${bid}`;

export const getOfflineSales = (businessId: string): OfflineSale[] => {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(OFFLINE_SALES_KEY(businessId));
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    console.error('Error reading offline sales:', e);
    return [];
  }
};

export const saveOfflineSale = (businessId: string, sale: OfflineSale): void => {
  if (typeof window === 'undefined') return;
  try {
    const sales = getOfflineSales(businessId);
    sales.push(sale);
    localStorage.setItem(OFFLINE_SALES_KEY(businessId), JSON.stringify(sales));
  } catch (e) {
    console.error('Error saving offline sale:', e);
  }
};

export const removeOfflineSale = (businessId: string, localId: string): void => {
  if (typeof window === 'undefined') return;
  try {
    const sales = getOfflineSales(businessId).filter(s => s.localId !== localId);
    localStorage.setItem(OFFLINE_SALES_KEY(businessId), JSON.stringify(sales));
  } catch (e) {
    console.error('Error removing offline sale:', e);
  }
};

export const uploadReceiptImage = async (
  businessId: string,
  file: File,
  businessName?: string
): Promise<string> => {
  return uploadCompressedBusinessAsset({
    businessId,
    businessName,
    subfolder: 'receipts',
    file,
    filePrefix: 'receipt',
  });
};

const SALES_TTL_MS = 5 * 60 * 1000;
const SALES_STATS_TTL_MS = 5 * 60 * 1000;
const SUPERSET_SALES_LIMITS = [200, 100, 50];

export interface DailySalesStat {
  id: string;
  date: string; // YYYY-MM-DD
  salesCount: number;
  revenue: number;
  cashRevenue: number;
  cardRevenue: number;
  transferRevenue: number;
  offlineSalesCount?: number;
  estimatedProfit?: number;
}

export interface SalesSummaryStat {
  totalSalesCount: number;
  totalRevenue: number;
  cashRevenue: number;
  cardRevenue: number;
  transferRevenue: number;
  offlineSalesCount?: number;
  estimatedProfit?: number;
}

/**
 * Reads pre-aggregated daily sales stats maintained by `onSaleCreated` (`businesses/{bid}/stats/daily_YYYY-MM-DD`).
 * Dramatically cuts Dashboard and Report reads compared to scanning raw `sales` documents.
 */
export const getDailySalesStats = async (
  businessId: string,
  days = 30
): Promise<DailySalesStat[]> => {
  if (!businessId) return [];
  const safeDays = Math.min(Math.max(days, 1), 365);

  return getCachedData(
    `sales_stats_${businessId}_daily_${safeDays}`,
    async () => {
      const start = new Date();
      start.setUTCDate(start.getUTCDate() - safeDays);
      const startKey = start.toISOString().split('T')[0];

      const statsRef = collection(db, `businesses/${businessId}/stats`);
      const q = query(
        statsRef,
        where('date', '>=', startKey),
        orderBy('date', 'desc'),
        limit(safeDays + 2)
      );
      const snap = await getDocs(q);
      return snap.docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            date: String(data.date || d.id.replace(/^daily_/, '')),
            salesCount: Number(data.salesCount || 0),
            revenue: Number(data.revenue || 0),
            cashRevenue: Number(data.cashRevenue || 0),
            cardRevenue: Number(data.cardRevenue || 0),
            transferRevenue: Number(data.transferRevenue || 0),
            offlineSalesCount: Number(data.offlineSalesCount || 0),
            estimatedProfit: Number(data.estimatedProfit || 0),
          } as DailySalesStat;
        })
        .reverse();
    },
    SALES_STATS_TTL_MS
  );
};

/**
 * Reads the single pre-aggregated summary document (`businesses/{bid}/stats/summary`).
 */
export const getSalesSummary = async (
  businessId: string
): Promise<SalesSummaryStat | null> => {
  if (!businessId) return null;
  return getCachedData(
    `sales_stats_${businessId}_summary`,
    async () => {
      const snap = await getDoc(doc(db, `businesses/${businessId}/stats`, 'summary'));
      if (!snap.exists()) return null;
      const data = snap.data();
      return {
        totalSalesCount: Number(data.totalSalesCount || 0),
        totalRevenue: Number(data.totalRevenue || 0),
        cashRevenue: Number(data.cashRevenue || 0),
        cardRevenue: Number(data.cardRevenue || 0),
        transferRevenue: Number(data.transferRevenue || 0),
        offlineSalesCount: Number(data.offlineSalesCount || 0),
        estimatedProfit: Number(data.estimatedProfit || 0),
      };
    },
    SALES_STATS_TTL_MS
  );
};

export interface SalesPageResult {
  items: Sale[];
  lastDoc: DocumentSnapshot | null;
  hasMore: boolean;
}

/**
 * Cursor-paginated sales reader for transaction tables without scanning hundreds of docs up front.
 */
export const getSalesPage = async (
  businessId: string,
  pageSize = 25,
  cursor?: DocumentSnapshot | null
): Promise<SalesPageResult> => {
  if (!businessId) return { items: [], lastDoc: null, hasMore: false };
  const salesRef = collection(db, `businesses/${businessId}/sales`);
  const constraints: any[] = [orderBy('createdAt', 'desc'), limit(pageSize + 1)];
  if (cursor) {
    constraints.splice(1, 0, startAfter(cursor));
  }
  const snap = await getDocs(query(salesRef, ...constraints));
  const hasMore = snap.docs.length > pageSize;
  const pageDocs = hasMore ? snap.docs.slice(0, pageSize) : snap.docs;
  return {
    items: pageDocs.map((docSnap) => ({
      id: docSnap.id,
      ...docSnap.data(),
      createdAt: docSnap.data().createdAt?.toDate(),
    })) as Sale[],
    lastDoc: pageDocs.length > 0 ? pageDocs[pageDocs.length - 1] : null,
    hasMore,
  };
};

export const getSales = async (businessId: string, limitCount = 50): Promise<Sale[]> => {
  if (!businessId) return [];

  for (const superset of SUPERSET_SALES_LIMITS) {
    if (superset >= limitCount) {
      const cached = peekCachedData<Sale[]>(`sales_${businessId}_${superset}`, SALES_TTL_MS);
      if (cached) {
        return cached.slice(0, limitCount);
      }
    }
  }

  return getCachedData(
    `sales_${businessId}_${limitCount}`,
    async () => {
      const salesRef = collection(db, `businesses/${businessId}/sales`);
      const q = query(salesRef, orderBy('createdAt', 'desc'), limit(limitCount));
      let snapshot;
      try {
        snapshot = await getDocs(q);
      } catch {
        snapshot = await getDocsFromServer(q);
      }

      return snapshot.docs.map((docSnap) => ({
        id: docSnap.id,
        ...docSnap.data(),
        createdAt: docSnap.data().createdAt?.toDate(),
      })) as Sale[];
    },
    SALES_TTL_MS
  );
};

export const getSalesByDateRange = async (businessId: string, startDate: Date, endDate: Date): Promise<Sale[]> => {
  if (!businessId) return [];

  // Derive from already-cached recent sales when the cached window covers [startDate, endDate]
  for (const superset of SUPERSET_SALES_LIMITS) {
    const cached = peekCachedData<Sale[]>(`sales_${businessId}_${superset}`, SALES_TTL_MS);
    if (!cached) continue;
    const oldest = cached[cached.length - 1]?.createdAt
      ? new Date(cached[cached.length - 1].createdAt).getTime()
      : null;
    const isCompleteHistory = cached.length < superset;
    const coversStart = isCompleteHistory || (oldest !== null && oldest <= startDate.getTime());
    if (coversStart) {
      return cached.filter((s) => {
        const ts = s.createdAt ? new Date(s.createdAt).getTime() : 0;
        return ts >= startDate.getTime() && ts <= endDate.getTime();
      });
    }
  }

  // Bucket start/end so repeated clicks reuse the same cache key instead of busting per millisecond
  const startBucket = Math.floor(startDate.getTime() / 60_000);
  const endBucket = Math.floor(endDate.getTime() / 300_000);
  const cacheKey = `sales_${businessId}_range_${startBucket}_${endBucket}`;
  return getCachedData(
    cacheKey,
    async () => {
      const salesRef = collection(db, `businesses/${businessId}/sales`);
      const q = query(
        salesRef,
        where('createdAt', '>=', startDate),
        where('createdAt', '<=', endDate),
        orderBy('createdAt', 'desc'),
        limit(1000)
      );

      const snapshot = await getDocs(q);

      return snapshot.docs.map((docSnap) => ({
        id: docSnap.id,
        ...docSnap.data(),
        createdAt: docSnap.data().createdAt?.toDate(),
      })) as Sale[];
    },
    SALES_TTL_MS
  );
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
 * Processes a sale online: Saves the transaction and updates inventory stock atomically.
 */
export const processSaleOnline = async (
  businessId: string, 
  cartItems: CartItem[], 
  paymentMethod: PaymentMethod,
  amountPaid: number,
  change: number,
  cashierId: string,
  tax: number,
  customerId?: string,
  customerName?: string,
  receiptUrl?: string,
  offlineLocalId?: string,
  discount = 0,
  extra?: SaleExtraMetadata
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

  // Resolve open cash shift ref from active cache when available (transaction verifies live status)
  const cachedShift = peekCachedData<CashShift | null>(
    `cash_shift_active_${businessId}`,
    2 * 60 * 1000
  );
  let activeShiftRef = cachedShift?.id
    ? doc(db, `businesses/${businessId}/cashShifts`, cachedShift.id)
    : null;
  if (!activeShiftRef) {
    const shiftsRef = collection(db, `businesses/${businessId}/cashShifts`);
    const openShiftQuery = query(shiftsRef, where('status', '==', 'OPEN'), limit(1));
    const openShiftSnap = await getDocs(openShiftQuery);
    activeShiftRef = !openShiftSnap.empty ? openShiftSnap.docs[0].ref : null;
  }

  const notificationsToSend: Array<{ type: 'LOW_STOCK' | 'SALE'; title: string; message: string; link: string }> = [];
  let calculatedFinalTotal = 0;
  let committedStockMap = new Map<string, number>();
  let committedSalePreview: Sale | null = null;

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
      committedStockMap.set(pDoc.id, newStock);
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

    const finalTotal = Math.max(0, subtotal - (discount || 0) + tax);
    calculatedFinalTotal = finalTotal;

    // 4. Create the sale document
    const salesCollectionRef = doc(collection(db, `businesses/${businessId}/sales`));

    const saleRecord: Sale = {
      folio: nextFolio,
      items: saleItems,
      subtotal,
      tax,
      total: finalTotal,
      discount: discount || 0,
      paymentMethod,
      amountPaid,
      change,
      cashierId,
      createdAt: serverTimestamp()
    };

    if (customerId) saleRecord.customerId = customerId;
    if (customerName) saleRecord.customerName = customerName;
    if (extra?.customerPhone) saleRecord.customerPhone = extra.customerPhone;
    if (extra?.customerAddress) saleRecord.customerAddress = extra.customerAddress;
    if (extra?.authorizationCode) saleRecord.authorizationCode = extra.authorizationCode;
    if (typeof extra?.taxRate === 'number' && extra.taxRate > 0) saleRecord.taxRate = extra.taxRate;
    if (receiptUrl) saleRecord.receiptUrl = receiptUrl;
    if (extra?.ticketToken) saleRecord.ticketToken = extra.ticketToken;
    if (extra?.pendingClientQrToken) saleRecord.pendingClientQrToken = extra.pendingClientQrToken;
    if (offlineLocalId) {
      saleRecord.syncedFrom = 'offline';
      saleRecord.localId = offlineLocalId;
    }

    transaction.set(salesCollectionRef, saleRecord);
    transaction.set(metadataRef, { lastFolio: nextFolio }, { merge: true });
    committedSalePreview = {
      ...saleRecord,
      id: salesCollectionRef.id,
      createdAt: new Date(),
    };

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
        notes: `Venta POS #${nextFolio} (${paymentMethod})${offlineLocalId ? ' [Sync Offline]' : ''}`,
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

  // Patch products and recent sales lists in-place to avoid re-reading 200+ docs after checkout
  if (committedStockMap.size > 0) {
    const now = new Date();
    updateCachedData<Product[]>(`products_${businessId}`, (list) =>
      list.map((p) =>
        p.id && committedStockMap.has(p.id)
          ? { ...p, stock: committedStockMap.get(p.id)!, updatedAt: now }
          : p
      )
    );
  }
  if (committedSalePreview) {
    const previewSale = committedSalePreview;
    for (const lim of [20, 50, 100, 200]) {
      updateCachedData<Sale[]>(`sales_${businessId}_${lim}`, (list) =>
        [previewSale, ...list].slice(0, lim)
      );
    }
    if (customerId) {
      updateCachedData<Sale[]>(`sales_${businessId}_customer_${customerId}_50`, (list) =>
        [previewSale, ...list].slice(0, 50)
      );
    }
  }
  invalidateCache(`sales_${businessId}_range_`);
  invalidateCache(`sales_stats_${businessId}`);
  invalidateCache(`dashboard_low_stock_${businessId}`);
  invalidateCache(`cash_shift_active_${businessId}`);
  invalidateCache(`cash_shift_${businessId}`);

  return saleId;
};

/**
 * Synchronizes queued offline sales to Firestore.
 */
export const syncOfflineSales = async (
  businessId: string
): Promise<{ synced: number; failed: number }> => {
  if (typeof window === 'undefined' || !navigator.onLine) {
    return { synced: 0, failed: 0 };
  }
  const pending = getOfflineSales(businessId);
  if (pending.length === 0) return { synced: 0, failed: 0 };

  let synced = 0;
  let failed = 0;

  for (const sale of pending) {
    try {
      await processSaleOnline(
        businessId,
        sale.cartItems,
        sale.paymentMethod,
        sale.amountPaid,
        sale.change,
        sale.cashierId,
        sale.tax,
        sale.customerId,
        sale.customerName,
        sale.receiptUrl,
        sale.localId,
        0,
        {
          customerPhone: sale.customerPhone,
          customerAddress: sale.customerAddress,
          authorizationCode: sale.authorizationCode,
          taxRate: sale.taxRate,
          ticketToken: sale.ticketToken,
          pendingClientQrToken: sale.pendingClientQrToken,
        }
      );
      removeOfflineSale(businessId, sale.localId);
      synced++;
    } catch (err) {
      console.error(`Failed to sync offline sale ${sale.localId}:`, err);
      failed++;
    }
  }

  return { synced, failed };
};

/**
 * Processes a sale: Attempts online transaction first. If the client is offline
 * or a network error occurs, queues the sale locally and returns a local sale ID.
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
  receiptUrl?: string,
  discount = 0,
  extra?: SaleExtraMetadata
): Promise<string> => {
  const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;

  const subtotal = cartItems.reduce((sum, item) => sum + (item.product.price * item.quantity), 0);
  const total = Math.max(0, subtotal - (discount || 0) + tax);

  if (isOffline) {
    const localId = generateLocalId();
    const offlineRecord: OfflineSale = {
      localId,
      businessId,
      cartItems,
      paymentMethod,
      authorizationCode: extra?.authorizationCode,
      amountPaid,
      change,
      cashierId,
      tax,
      taxRate: extra?.taxRate,
      customerId,
      customerName,
      customerPhone: extra?.customerPhone,
      customerAddress: extra?.customerAddress,
      receiptUrl,
      subtotal,
      total,
      createdAt: new Date().toISOString(),
      synced: false,
      ticketToken: extra?.ticketToken,
      pendingClientQrToken: extra?.pendingClientQrToken,
    };
    saveOfflineSale(businessId, offlineRecord);
    return `offline_${localId}`;
  }

  try {
    return await processSaleOnline(
      businessId,
      cartItems,
      paymentMethod,
      amountPaid,
      change,
      cashierId,
      tax,
      customerId,
      customerName,
      receiptUrl,
      undefined,
      discount,
      extra
    );
  } catch (err: any) {
    const isNetworkError =
      !navigator.onLine ||
      err?.code === 'unavailable' ||
      err?.code === 'failed-precondition' ||
      err?.message?.includes('offline') ||
      err?.message?.includes('network');

    if (isNetworkError) {
      console.warn("Network error during sale, saving offline:", err);
      const localId = generateLocalId();
      const offlineRecord: OfflineSale = {
        localId,
        businessId,
        cartItems,
        paymentMethod,
        authorizationCode: extra?.authorizationCode,
        amountPaid,
        change,
        cashierId,
        tax,
        taxRate: extra?.taxRate,
        customerId,
        customerName,
        customerPhone: extra?.customerPhone,
        customerAddress: extra?.customerAddress,
        receiptUrl,
        subtotal,
        total,
        createdAt: new Date().toISOString(),
        synced: false,
        ticketToken: extra?.ticketToken,
        pendingClientQrToken: extra?.pendingClientQrToken,
      };
      saveOfflineSale(businessId, offlineRecord);
      return `offline_${localId}`;
    }

    throw err;
  }
};
