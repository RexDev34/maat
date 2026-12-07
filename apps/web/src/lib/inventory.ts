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
import { CursorPage, fetchCollectionPage, fetchCollectionWithDeltaSync } from './delta-sync';
import { uploadCompressedBusinessAsset } from './storage-uploads';

export interface NicheFieldDefinition {
  key: string;
  label: string;
  type: 'text' | 'select' | 'boolean' | 'number';
  options?: string[];
  placeholder?: string;
  description?: string;
}

export interface NicheSchema {
  id: string;
  name: string;
  fields: NicheFieldDefinition[];
}

export const NICHE_SCHEMAS: Record<string, NicheSchema> = {
  celulares: {
    id: 'celulares',
    name: 'Reparación y Venta de Celulares',
    fields: [
      {
        key: 'tipoPieza',
        label: 'Tipo de Refacción / Pieza',
        type: 'select',
        options: [
          'Pantalla / Display',
          'Batería',
          'Tapa / Carcasa',
          'Centro de Carga',
          'Flexor',
          'Cámara Trasera',
          'Cámara Frontal',
          'Lente de Cámara',
          'Bocina / Auricular',
          'Botón / Huella',
          'Accesorio / Funda',
          'Mica / Cristal Templado',
          'Cargador / Cable',
          'Otro'
        ]
      },
      {
        key: 'calidad',
        label: 'Calidad de Pantalla / Pieza',
        type: 'select',
        options: ['Original', 'OLED', 'Incell', 'TFT / Copia', 'AAA', 'Genérica', 'No Aplica']
      },
      {
        key: 'conMarco',
        label: '¿Con Marco (Frame)?',
        type: 'boolean'
      },
      {
        key: 'modeloCompatible',
        label: 'Modelo / Nomenclatura Técnica',
        type: 'text',
        placeholder: 'Ej. Samsung A55 5G (SM-A556B), iPhone 13 Pro (A2638)'
      }
    ]
  },
  computo: {
    id: 'computo',
    name: 'Cómputo y Electrónica',
    fields: [
      {
        key: 'tipoComponente',
        label: 'Tipo de Componente',
        type: 'select',
        options: ['Disco Duro / SSD', 'Memoria RAM', 'Tarjeta Madre', 'Procesador', 'Teclado', 'Batería Laptop', 'Cargador', 'Pantalla Laptop', 'Accesorio', 'Otro']
      },
      {
        key: 'especificaciones',
        label: 'Especificaciones Clave',
        type: 'text',
        placeholder: 'Ej. 16GB DDR4 3200MHz, NVMe 1TB M.2'
      },
      {
        key: 'marca',
        label: 'Marca / Fabricante',
        type: 'text',
        placeholder: 'Ej. Kingston, Crucial, Dell, HP'
      }
    ]
  },
  taller_mecanico: {
    id: 'taller_mecanico',
    name: 'Taller Mecánico / Refaccionaria',
    fields: [
      {
        key: 'sistemaVehiculo',
        label: 'Sistema del Vehículo',
        type: 'select',
        options: ['Frenos', 'Suspensión', 'Motor', 'Eléctrico', 'Transmisión', 'Enfriamiento', 'Fluidos / Aceites', 'Filtros', 'Carrocería']
      },
      {
        key: 'vehiculoCompatible',
        label: 'Vehículo Compatible (Año/Modelo)',
        type: 'text',
        placeholder: 'Ej. Nissan Versa 2018-2022 1.6L'
      },
      {
        key: 'numeroParte',
        label: 'Número de Parte (OEM / Aftermarket)',
        type: 'text',
        placeholder: 'Ej. 41060-1HJ0A'
      }
    ]
  },
  abarrotes: {
    id: 'abarrotes',
    name: 'Tienda de Abarrotes / Comercio General',
    fields: [
      {
        key: 'presentacion',
        label: 'Presentación / Contenido',
        type: 'text',
        placeholder: 'Ej. 500g, 1L, Paquete 6 piezas'
      },
      {
        key: 'fechaCaducidad',
        label: 'Fecha de Caducidad Relevante',
        type: 'text',
        placeholder: 'AAAA-MM-DD'
      }
    ]
  },
  general: {
    id: 'general',
    name: 'Comercio General',
    fields: [
      {
        key: 'marca',
        label: 'Marca',
        type: 'text',
        placeholder: 'Marca del producto'
      },
      {
        key: 'variante',
        label: 'Variante (Talla, Color, etc.)',
        type: 'text',
        placeholder: 'Ej. Talla M, Color Azul'
      }
    ]
  }
};

export interface Product {
  /** Excede el plan actual: visible pero en solo lectura (lo marca el servidor). */
  overLimit?: boolean;
  overLimitReason?: string;
  id?: string;
  name: string;
  description?: string;
  sku: string;
  barcode?: string;
  price: number;
  cost: number;
  stock: number;
  minStockAlert: number;
  category: string;
  isActive: boolean;
  imageUrl?: string;
  imageUrls?: string[];
  nicheId?: string;
  attributes?: Record<string, any>;
  supplier?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

// Compress and upload a product image to businesses/{BusinessName}/products/
export const uploadProductImage = async (
  businessId: string,
  file: File,
  businessName?: string
): Promise<string> => {
  return uploadCompressedBusinessAsset({
    businessId,
    businessName,
    subfolder: 'products',
    file,
    filePrefix: 'product',
  });
};

const PRODUCTS_TTL_MS = 10 * 60 * 1000;

const mapProductDoc = (docSnap: QueryDocumentSnapshot): Product => ({
  id: docSnap.id,
  ...docSnap.data(),
  createdAt: docSnap.data().createdAt?.toDate(),
  updatedAt: docSnap.data().updatedAt?.toDate(),
} as Product);

const sortProductsDesc = (items: Product[]): Product[] =>
  [...items].sort((a, b) => {
    const tA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const tB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    return tB - tA;
  });

// Get products for a specific business using TTL cache + incremental Delta Sync
export const getProducts = async (businessId: string, maxLimit = 500): Promise<Product[]> => {
  if (!businessId) return [];
  return fetchCollectionWithDeltaSync<Product>({
    cacheKey: `products_${businessId}`,
    collectionPath: `businesses/${businessId}/products`,
    maxLimit,
    orderByField: 'createdAt',
    orderDirection: 'desc',
    ttlMs: PRODUCTS_TTL_MS,
    mapDoc: mapProductDoc,
    sortItems: sortProductsDesc,
  });
};

// Cursor-paginated product loader for large inventories
export const getProductsPage = async (
  businessId: string,
  pageSize = 30,
  cursor?: DocumentSnapshot | null
): Promise<CursorPage<Product>> => {
  if (!businessId) return { items: [], lastDoc: null, hasMore: false };
  return fetchCollectionPage<Product>({
    collectionPath: `businesses/${businessId}/products`,
    orderByField: 'createdAt',
    orderDirection: 'desc',
    pageSize,
    cursor,
    mapDoc: mapProductDoc,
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

  const now = new Date();
  updateCachedData<Product[]>(`products_${businessId}`, (list) => [
    { id: docRef.id, ...product, createdAt: now, updatedAt: now },
    ...list,
  ]);
  invalidateCache(`count_products_${businessId}`);
  invalidateCache(`dashboard_low_stock_${businessId}`);
  return docRef.id;
};

// Update an existing product
export const updateProduct = async (businessId: string, productId: string, data: Partial<Product>): Promise<void> => {
  const productRef = doc(db, `businesses/${businessId}/products`, productId);
  await updateDoc(productRef, {
    ...data,
    updatedAt: serverTimestamp()
  });

  const now = new Date();
  updateCachedData<Product[]>(`products_${businessId}`, (list) =>
    list.map((p) => (p.id === productId ? { ...p, ...data, updatedAt: now } : p))
  );
  invalidateCache(`dashboard_low_stock_${businessId}`);
};

// Delete a product
export const deleteProduct = async (businessId: string, productId: string): Promise<void> => {
  const productRef = doc(db, `businesses/${businessId}/products`, productId);
  await deleteDoc(productRef);

  updateCachedData<Product[]>(`products_${businessId}`, (list) =>
    list.filter((p) => p.id !== productId)
  );
  invalidateCache(`count_products_${businessId}`);
  invalidateCache(`dashboard_low_stock_${businessId}`);
};
