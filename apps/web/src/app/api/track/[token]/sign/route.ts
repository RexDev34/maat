import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { db } from '@/lib/firebase';
import { doc, getDoc } from 'firebase/firestore';
import { validateCustomerSignature } from '@maat/core';
import { signServiceOrderTerms } from '@/lib/service-orders';

const GENERIC_NOT_FOUND_RESPONSE = {
  error: 'Orden de servicio no encontrada o enlace inválido.',
};

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await params;

    if (!token || typeof token !== 'string' || token.trim().length === 0) {
      return NextResponse.json(GENERIC_NOT_FOUND_RESPONSE, { status: 404 });
    }

    const body = await request.json().catch(() => null);
    if (!body) {
      return NextResponse.json({ error: 'Cuerpo de solicitud inválido.' }, { status: 400 });
    }

    const { signatureData, signerName, termsAccepted, termsVersion } = body;

    if (!termsAccepted) {
      return NextResponse.json(
        { error: 'Es requisito indispensable aceptar los Términos de Servicio y la Política de Resguardo.' },
        { status: 400 }
      );
    }

    if (!signerName || typeof signerName !== 'string' || signerName.trim().length < 2) {
      return NextResponse.json(
        { error: 'El nombre del firmante es obligatorio.' },
        { status: 400 }
      );
    }

    const sigValidation = validateCustomerSignature(signatureData);
    if (!sigValidation.valid) {
      return NextResponse.json({ error: sigValidation.reason || 'Firma no válida.' }, { status: 400 });
    }

    // 1. Resolver token de seguimiento
    let lookupData: { businessId: string; orderId: string } | null = null;

    if (adminDb) {
      try {
        const lookupSnap = await adminDb.collection('publicTracking').doc(token).get();
        if (lookupSnap.exists) {
          lookupData = lookupSnap.data() as { businessId: string; orderId: string };
        }
      } catch (err) {
        console.warn('Admin SDK lookup error:', err);
      }
    }

    if (!lookupData) {
      const lookupRef = doc(db, 'publicTracking', token);
      const lookupSnap = await getDoc(lookupRef);
      if (lookupSnap.exists()) {
        lookupData = lookupSnap.data() as { businessId: string; orderId: string };
      }
    }

    if (!lookupData || !lookupData.businessId || !lookupData.orderId) {
      return NextResponse.json(GENERIC_NOT_FOUND_RESPONSE, { status: 404 });
    }

    const clientIp = request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip') || 'unknown';
    const userAgent = request.headers.get('user-agent') || 'unknown';

    // 2. Registrar la firma y aceptación de términos
    const signResult = await signServiceOrderTerms({
      businessId: lookupData.businessId,
      orderId: lookupData.orderId,
      signatureData,
      signerName: signerName.trim(),
      termsAccepted: true,
      termsVersion: termsVersion || '2026.1',
      signerIp: clientIp,
      signerUserAgent: userAgent,
    });

    return NextResponse.json({
      success: true,
      message: 'Nota de remisión firmada y aceptada exitosamente.',
      signedAt: signResult.signedAt,
    });
  } catch (error: any) {
    console.error('Error in /api/track/[token]/sign:', error);
    return NextResponse.json(
      { error: error.message || 'Error al procesar la firma digital.' },
      { status: 500 }
    );
  }
}
