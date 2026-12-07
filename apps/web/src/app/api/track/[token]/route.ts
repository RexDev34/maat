import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { db } from '@/lib/firebase';
import { doc, getDoc } from 'firebase/firestore';
import { isPublicTrackingValid, filterPublicTrackingData } from '@maat/core';
import { ServiceOrder } from '@maat/types';

// Mensaje neutro idéntico para prevenir enumeración de órdenes y tokens
const GENERIC_NOT_FOUND_RESPONSE = {
  error: 'Orden de servicio no encontrada o enlace no disponible.',
};

const BIZ_NAME_CACHE_TTL_MS = 10 * 60_000;
const BIZ_NAME_CACHE_MAX = 200;
const businessNameCache = new Map<string, { name: string; expiresAt: number }>();

function getCachedBusinessName(businessId: string): string | null {
  const entry = businessNameCache.get(businessId);
  if (!entry) return null;
  if (Date.now() >= entry.expiresAt) {
    businessNameCache.delete(businessId);
    return null;
  }
  return entry.name;
}

function setCachedBusinessName(businessId: string, name: string): void {
  if (businessNameCache.has(businessId)) {
    businessNameCache.delete(businessId);
  } else if (businessNameCache.size >= BIZ_NAME_CACHE_MAX) {
    const oldest = businessNameCache.keys().next().value;
    if (oldest) businessNameCache.delete(oldest);
  }
  businessNameCache.set(businessId, {
    name,
    expiresAt: Date.now() + BIZ_NAME_CACHE_TTL_MS,
  });
}

async function fetchOrderDoc(businessId: string, orderId: string): Promise<any | null> {
  if (adminDb) {
    try {
      const orderSnap = await adminDb
        .collection('businesses')
        .doc(businessId)
        .collection('serviceOrders')
        .doc(orderId)
        .get();
      if (orderSnap.exists) return orderSnap.data();
    } catch (err) {
      console.warn('Admin SDK order fetch fallback:', err);
    }
  }
  const orderRef = doc(db, `businesses/${businessId}/serviceOrders`, orderId);
  const orderSnap = await getDoc(orderRef);
  return orderSnap.exists() ? orderSnap.data() : null;
}

async function fetchBusinessName(businessId: string): Promise<string | null> {
  const cached = getCachedBusinessName(businessId);
  if (cached !== null) return cached;

  try {
    let resolvedName: string | null = null;
    if (adminDb) {
      const bizSnap = await adminDb.collection('businesses').doc(businessId).get();
      if (bizSnap.exists) {
        resolvedName = bizSnap.data()?.name || 'Taller de Servicio';
      }
    } else {
      const bizRef = doc(db, 'businesses', businessId);
      const bizSnap = await getDoc(bizRef);
      if (bizSnap.exists()) {
        resolvedName = bizSnap.data()?.name || 'Taller de Servicio';
      }
    }
    if (resolvedName) {
      setCachedBusinessName(businessId, resolvedName);
    }
    return resolvedName;
  } catch {
    return null;
  }
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await params;

    if (!token || typeof token !== 'string' || token.trim().length === 0) {
      return NextResponse.json(GENERIC_NOT_FOUND_RESPONSE, { status: 404 });
    }

    let lookupData: { businessId: string; orderId: string } | null = null;

    // 1. Intentar resolver el lookup usando Admin SDK
    if (adminDb) {
      try {
        const lookupSnap = await adminDb.collection('publicTracking').doc(token).get();
        if (lookupSnap.exists) {
          lookupData = lookupSnap.data() as { businessId: string; orderId: string };
        }
      } catch (adminErr) {
        console.warn('Admin SDK lookup error, falling back to Client SDK:', adminErr);
      }
    }

    // Fallback a Client SDK si Admin no está conectado (ej. emulador local)
    if (!lookupData) {
      try {
        const lookupRef = doc(db, 'publicTracking', token);
        const lookupSnap = await getDoc(lookupRef);
        if (lookupSnap.exists()) {
          lookupData = lookupSnap.data() as { businessId: string; orderId: string };
        }
      } catch (clientErr) {
        console.error('Client SDK lookup error:', clientErr);
      }
    }

    if (!lookupData || !lookupData.businessId || !lookupData.orderId) {
      return NextResponse.json(GENERIC_NOT_FOUND_RESPONSE, { status: 404 });
    }

    const { businessId, orderId } = lookupData;

    // 2. Obtener orden y nombre del negocio en paralelo (o desde caché de instancia)
    const [orderData, businessName] = await Promise.all([
      fetchOrderDoc(businessId, orderId),
      fetchBusinessName(businessId),
    ]);

    if (!orderData) {
      return NextResponse.json(GENERIC_NOT_FOUND_RESPONSE, { status: 404 });
    }

    // 3. Validar token correspondiente y caducidad temporal
    if (orderData.publicTrackingToken !== token) {
      return NextResponse.json(GENERIC_NOT_FOUND_RESPONSE, { status: 404 });
    }

    const closedDate = orderData.deliveredAt
      ? (orderData.deliveredAt.toDate ? orderData.deliveredAt.toDate() : new Date(orderData.deliveredAt))
      : orderData.cancelledAt
      ? (orderData.cancelledAt.toDate ? orderData.cancelledAt.toDate() : new Date(orderData.cancelledAt))
      : orderData.abandonedAt
      ? (orderData.abandonedAt.toDate ? orderData.abandonedAt.toDate() : new Date(orderData.abandonedAt))
      : null;

    const isValid = isPublicTrackingValid(orderData.status, closedDate, new Date(), 30);
    if (!isValid) {
      return NextResponse.json(GENERIC_NOT_FOUND_RESPONSE, { status: 404 });
    }

    // 4. Proyectar datos públicos estrictamente filtrados
    const typedOrder: ServiceOrder = {
      ...orderData,
      id: orderId,
      businessId,
    };

    const publicTracking = filterPublicTrackingData(typedOrder);
    if (businessName) {
      publicTracking.businessName = businessName;
    }

    return NextResponse.json(
      {
        success: true,
        order: {
          ...publicTracking,
          businessId,
          orderId,
        },
      },
      {
        headers: {
          'Cache-Control': 'public, max-age=15, stale-while-revalidate=30',
        },
      }
    );
  } catch (error) {
    console.error('Error handling public tracking request:', error);
    return NextResponse.json(GENERIC_NOT_FOUND_RESPONSE, { status: 404 });
  }
}
