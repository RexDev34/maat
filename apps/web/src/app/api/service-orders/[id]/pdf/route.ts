import { NextRequest, NextResponse } from 'next/server';
import { adminDb, verifyFirebaseIdToken } from '@/lib/firebase-admin';
import { ServiceOrder } from '@maat/types';
import { generateRemissionPdf, computeOrderContentHash } from '@/lib/pdf-generator';

const SAFE_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: orderId } = await params;
    const { searchParams } = new URL(request.url);
    const businessId = searchParams.get('businessId')?.trim() || '';

    if (!SAFE_ID_RE.test(orderId) || !SAFE_ID_RE.test(businessId)) {
      return NextResponse.json(
        { error: 'ID de orden o de negocio inválido.' },
        { status: 400 }
      );
    }

    // Strict Bearer header authentication only — never accept auth tokens in URL query strings
    const authHeader = request.headers.get('authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json(
        { error: 'No autorizado: Se requiere header Authorization Bearer válido.' },
        { status: 401 }
      );
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      return NextResponse.json(
        { error: 'No autorizado: Token de sesión vacío.' },
        { status: 401 }
      );
    }

    if (!adminDb) {
      return NextResponse.json(
        { error: 'Servicio de base de datos no disponible.' },
        { status: 503 }
      );
    }

    const decoded = await verifyFirebaseIdToken(token, true);
    if (!decoded) {
      return NextResponse.json(
        { error: 'Token de sesión inválido o expirado.' },
        { status: 401 }
      );
    }

    const callerUid = decoded.uid;

    // 2. Fetch business and service order in parallel
    const [businessDoc, orderDoc] = await Promise.all([
      adminDb.collection('businesses').doc(businessId).get(),
      adminDb
        .collection('businesses')
        .doc(businessId)
        .collection('serviceOrders')
        .doc(orderId)
        .get(),
    ]);

    if (!businessDoc.exists) {
      return NextResponse.json({ error: 'Negocio no encontrado.' }, { status: 404 });
    }
    if (!orderDoc.exists) {
      return NextResponse.json({ error: 'Orden no encontrada.' }, { status: 404 });
    }

    const businessData = businessDoc.data() || {};
    const orderData = orderDoc.data()!;
    let isAuthorized =
      businessData.ownerId === callerUid ||
      orderData.customerId === callerUid ||
      orderData.linkedUserId === callerUid;

    if (!isAuthorized) {
      const topLevelMemberDoc = await adminDb
        .collection('businessMembers')
        .doc(`${businessId}_${callerUid}`)
        .get();

      const activeTopLevel =
        topLevelMemberDoc.exists &&
        topLevelMemberDoc.data()?.businessId === businessId &&
        topLevelMemberDoc.data()?.userId === callerUid &&
        topLevelMemberDoc.data()?.status === 'active';

      if (activeTopLevel) {
        isAuthorized = true;
      }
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
      estimatedDeliveryAt: orderData.estimatedDeliveryAt?.toDate
        ? orderData.estimatedDeliveryAt.toDate()
        : orderData.estimatedDeliveryAt,
      deliveredAt: orderData.deliveredAt?.toDate ? orderData.deliveredAt.toDate() : orderData.deliveredAt,
      warrantyEndsAt: orderData.warrantyEndsAt?.toDate
        ? orderData.warrantyEndsAt.toDate()
        : orderData.warrantyEndsAt,
    } as ServiceOrder;

    const businessSettings = {
      ...(businessData.settings || {}),
      name: businessData.name || businessData.settings?.name || 'Mi Negocio',
      phone: businessData.phone || businessData.settings?.phone || '',
      whatsapp: businessData.whatsapp || businessData.settings?.whatsapp || '',
      address: businessData.address || businessData.settings?.address || '',
      city: businessData.city || businessData.settings?.city || '',
      state: businessData.state || businessData.settings?.state || '',
      currency: businessData.settings?.currency || businessData.currency || 'MXN',
      taxRate: businessData.settings?.taxRate || 0,
      logoUrl: businessData.settings?.logoUrl || businessData.logoUrl || '',
      receiptTagline: businessData.settings?.receiptTagline || '',
      receiptFooterMessage: businessData.settings?.receiptFooterMessage || '',
      receiptPolicies: businessData.settings?.receiptPolicies || '',
      receiptPaperWidth: businessData.settings?.receiptPaperWidth === '58mm' ? '58mm' : '80mm',
    };

    const origin = new URL(request.url).origin;
    const trackingUrl = order.publicTrackingToken
      ? `${origin}/track/${order.publicTrackingToken}`
      : undefined;

    const currentHash = computeOrderContentHash(order);
    const pdfBuffer = await generateRemissionPdf(order, businessSettings, trackingUrl);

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

    // Sanitize Content-Disposition filename to prevent header injection
    const safeFolio = String(order.folio || orderDoc.id)
      .replace(/[^a-zA-Z0-9_-]/g, '')
      .slice(0, 64) || orderDoc.id;

    return new NextResponse(pdfBuffer, {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="Nota-Remision-${safeFolio}.pdf"`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, no-cache, no-store',
      },
    });
  } catch (error) {
    console.error('Error generating remission PDF:', error);
    return NextResponse.json(
      { error: 'Error al generar la nota de remisión en PDF.' },
      { status: 500 }
    );
  }
}
