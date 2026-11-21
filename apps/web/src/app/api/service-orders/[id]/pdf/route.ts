import { NextRequest, NextResponse } from 'next/server';
import { adminAuth, adminDb } from '@/lib/firebase-admin';
import { ServiceOrder } from '@maat/types';
import { generateRemissionPdf, computeOrderContentHash } from '@/lib/pdf-generator';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: orderId } = await params;
    const { searchParams } = new URL(request.url);
    const businessId = searchParams.get('businessId');

    if (!orderId || !businessId) {
      return NextResponse.json(
        { error: 'ID de orden y de negocio requeridos.' },
        { status: 400 }
      );
    }

    // 1. Autenticación estricta (Bearer header o parámetro de token de sesión)
    const authHeader = request.headers.get('authorization');
    const token = authHeader?.startsWith('Bearer ')
      ? authHeader.split('Bearer ')[1]
      : searchParams.get('token');

    if (!token) {
      return NextResponse.json(
        { error: 'No autorizado: Se requiere sesión activa para descargar el PDF.' },
        { status: 401 }
      );
    }

    if (!adminAuth || !adminDb) {
      return NextResponse.json(
        { error: 'Servicio de base de datos de administración no inicializado.' },
        { status: 500 }
      );
    }

    let decoded;
    try {
      decoded = await adminAuth.verifyIdToken(token);
    } catch {
      return NextResponse.json(
        { error: 'Token de sesión inválido o expirado.' },
        { status: 401 }
      );
    }

    const callerUid = decoded.uid;

    // 2. Obtener documento de negocio para verificar membrete y propiedad
    const businessDoc = await adminDb.collection('businesses').doc(businessId).get();
    if (!businessDoc.exists) {
      return NextResponse.json({ error: 'Negocio no encontrado.' }, { status: 404 });
    }

    const businessData = businessDoc.data() || {};
    let isAuthorized = businessData.ownerId === callerUid;

    // 3. Verificar membresía de staff si no es el dueño
    if (!isAuthorized) {
      const employeeDoc = await adminDb
        .collection('businesses')
        .doc(businessId)
        .collection('employees')
        .doc(callerUid)
        .get();

      if (employeeDoc.exists && employeeDoc.data()?.isActive !== false) {
        isAuthorized = true;
      }
    }

    // 4. Obtener orden con Admin SDK
    const orderDoc = await adminDb
      .collection('businesses')
      .doc(businessId)
      .collection('serviceOrders')
      .doc(orderId)
      .get();

    if (!orderDoc.exists) {
      return NextResponse.json({ error: 'Orden no encontrada.' }, { status: 404 });
    }

    const orderData = orderDoc.data()!;
    // El cliente titular de la orden también está autorizado
    if (!isAuthorized && orderData.customerId === callerUid) {
      isAuthorized = true;
    }

    if (!isAuthorized) {
      return NextResponse.json(
        { error: 'Acceso denegado: No tienes permisos para acceder a esta orden.' },
        { status: 403 }
      );
    }

    const order: ServiceOrder = {
      ...orderData,
      id: orderDoc.id,
      createdAt: orderData.createdAt?.toDate ? orderData.createdAt.toDate() : orderData.createdAt,
      deliveredAt: orderData.deliveredAt?.toDate ? orderData.deliveredAt.toDate() : orderData.deliveredAt,
      warrantyEndsAt: orderData.warrantyEndsAt?.toDate
        ? orderData.warrantyEndsAt.toDate()
        : orderData.warrantyEndsAt,
    } as ServiceOrder;

    const businessSettings = businessData.settings || {
      name: businessData.name || 'Mi Negocio',
      phone: businessData.phone || '',
      email: businessData.email || '',
      address: businessData.address || '',
      currency: businessData.currency || 'MXN',
    };

    // 5. Generar PDF fresco
    const currentHash = computeOrderContentHash(order);
    const pdfBuffer = generateRemissionPdf(order, businessSettings);

    // Actualizar hash si cambió
    if (order.pdfHash !== currentHash) {
      try {
        await orderDoc.ref.update({
          pdfHash: currentHash,
          pdfGeneratedAt: new Date(),
        });
      } catch (e) {
        console.warn('Could not update order pdfHash metadata:', e);
      }
    }

    // 6. Retornar el archivo PDF directamente como respuesta binaria
    return new NextResponse(pdfBuffer, {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="Nota-Remision-${order.folio || orderDoc.id}.pdf"`,
        'Cache-Control': 'private, no-cache, no-store',
      },
    });
  } catch (error: any) {
    console.error('Error generating remission PDF:', error);
    return NextResponse.json(
      { error: 'Error al generar la nota de remisión en PDF.' },
      { status: 500 }
    );
  }
}
