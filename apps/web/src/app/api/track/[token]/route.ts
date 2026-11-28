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
    let orderData: any = null;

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

    // 2. Obtener la orden de servicio
    if (adminDb) {
      try {
        const orderSnap = await adminDb
          .collection('businesses')
          .doc(businessId)
          .collection('serviceOrders')
          .doc(orderId)
          .get();

        if (orderSnap.exists) {
          orderData = orderSnap.data();
        }
      } catch (err) {
        console.warn('Admin SDK order fetch fallback:', err);
      }
    }

    if (!orderData) {
      const orderRef = doc(db, `businesses/${businessId}/serviceOrders`, orderId);
      const orderSnap = await getDoc(orderRef);
      if (orderSnap.exists()) {
        orderData = orderSnap.data();
      }
    }

    if (!orderData) {
      return NextResponse.json(GENERIC_NOT_FOUND_RESPONSE, { status: 404 });
    }

    // 3. Validar token correspondiente y caducidad temporal
    // Si el token fue regenerado y el lookup quedó desfasado:
    if (orderData.publicTrackingToken !== token) {
      return NextResponse.json(GENERIC_NOT_FOUND_RESPONSE, { status: 404 });
    }

    // Convertir fechas para validación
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

    // Adjuntar nombre del negocio
    try {
      if (adminDb) {
        const bizSnap = await adminDb.collection('businesses').doc(businessId).get();
        if (bizSnap.exists) {
          publicTracking.businessName = bizSnap.data()?.name || 'Taller de Servicio';
        }
      } else {
        const bizRef = doc(db, 'businesses', businessId);
        const bizSnap = await getDoc(bizRef);
        if (bizSnap.exists()) {
          publicTracking.businessName = bizSnap.data()?.name || 'Taller de Servicio';
        }
      }
    } catch {
      // Ignorar fallback
    }

    return NextResponse.json({
      success: true,
      order: publicTracking,
    });
  } catch (error) {
    console.error('Error handling public tracking request:', error);
    return NextResponse.json(GENERIC_NOT_FOUND_RESPONSE, { status: 404 });
  }
}
