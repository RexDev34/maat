import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { adminDb } from '@/lib/firebase-admin';
import { isPublicTrackingValid, validateCustomerSignature } from '@maat/core';

const SAFE_TOKEN_RE = /^[A-Za-z0-9_-]{8,128}$/;
const TERMINAL_ORDER_STATUSES = new Set(['ENTREGADO', 'CANCELADO', 'ABANDONADO']);

const GENERIC_NOT_FOUND_RESPONSE = {
  error: 'Orden de servicio no encontrada o enlace inválido.',
};

function timingSafeEqualString(a: string, b: string): boolean {
  if (!a || !b) return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await params;

    if (!token || typeof token !== 'string' || !SAFE_TOKEN_RE.test(token.trim())) {
      return NextResponse.json(GENERIC_NOT_FOUND_RESPONSE, { status: 404 });
    }

    const cleanToken = token.trim();
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Cuerpo de solicitud inválido.' }, { status: 400 });
    }

    const { signatureData, signerName, termsAccepted, termsVersion } = body;

    if (termsAccepted !== true) {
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

    const safeSignerName = signerName.trim().slice(0, 120);
    const safeTermsVersion =
      typeof termsVersion === 'string' && termsVersion.trim().length > 0
        ? termsVersion.trim().slice(0, 32)
        : '2026.1';

    const sigValidation = validateCustomerSignature(signatureData);
    if (!sigValidation.valid) {
      return NextResponse.json({ error: sigValidation.reason || 'Firma no válida.' }, { status: 400 });
    }

    if (!adminDb) {
      return NextResponse.json(
        { error: 'Servicio no disponible temporalmente.' },
        { status: 503 }
      );
    }

    // 1. Resolve publicTracking lookup strictly via Admin SDK
    const lookupSnap = await adminDb.collection('publicTracking').doc(cleanToken).get();
    if (!lookupSnap.exists) {
      return NextResponse.json(GENERIC_NOT_FOUND_RESPONSE, { status: 404 });
    }

    const lookupData = lookupSnap.data() as { businessId?: string; orderId?: string };
    const businessId = typeof lookupData?.businessId === 'string' ? lookupData.businessId.trim() : '';
    const orderId = typeof lookupData?.orderId === 'string' ? lookupData.orderId.trim() : '';

    if (!SAFE_TOKEN_RE.test(businessId) || !SAFE_TOKEN_RE.test(orderId)) {
      return NextResponse.json(GENERIC_NOT_FOUND_RESPONSE, { status: 404 });
    }

    const clientIp = (
      request.headers.get('x-forwarded-for')?.split(',')[0] ||
      request.headers.get('x-real-ip') ||
      'unknown'
    ).slice(0, 64);
    const userAgent = (request.headers.get('user-agent') || 'unknown').slice(0, 256);

    const orderRef = adminDb
      .collection('businesses')
      .doc(businessId)
      .collection('serviceOrders')
      .doc(orderId);

    const signedAt = new Date();

    // 2. Atomically validate active token, non-terminal status, and immutability (prevent re-signing)
    const txOutcome = await adminDb.runTransaction(async (tx) => {
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists) {
        return { status: 404 as const, body: GENERIC_NOT_FOUND_RESPONSE };
      }

      const orderData = orderSnap.data() || {};
      const storedToken =
        typeof orderData.publicTrackingToken === 'string'
          ? orderData.publicTrackingToken.trim()
          : '';

      // Fail closed if token is missing or regenerated/stale
      if (!storedToken || !timingSafeEqualString(storedToken, cleanToken)) {
        return { status: 404 as const, body: GENERIC_NOT_FOUND_RESPONSE };
      }

      const status = String(orderData.status || 'RECIBIDO').toUpperCase();
      if (TERMINAL_ORDER_STATUSES.has(status)) {
        return {
          status: 409 as const,
          body: { error: 'No se puede firmar una orden ya entregada, cancelada o abandonada.' },
        };
      }

      const closedDate = orderData.deliveredAt
        ? orderData.deliveredAt.toDate
          ? orderData.deliveredAt.toDate()
          : new Date(orderData.deliveredAt)
        : orderData.cancelledAt
        ? orderData.cancelledAt.toDate
          ? orderData.cancelledAt.toDate()
          : new Date(orderData.cancelledAt)
        : orderData.abandonedAt
        ? orderData.abandonedAt.toDate
          ? orderData.abandonedAt.toDate()
          : new Date(orderData.abandonedAt)
        : null;

      if (!isPublicTrackingValid(orderData.status, closedDate, signedAt, 30)) {
        return { status: 404 as const, body: GENERIC_NOT_FOUND_RESPONSE };
      }

      if (orderData.termsAccepted === true || orderData.signedAt) {
        return {
          status: 409 as const,
          body: { error: 'Esta nota de remisión ya fue firmada previamente.' },
        };
      }

      const history = Array.isArray(orderData.history) ? [...orderData.history] : [];
      history.push({
        id: `evt_${Date.now()}_customer_signed`,
        type: 'TERMS_SIGNED',
        description: `Cliente firmó y aceptó la nota de remisión (${safeSignerName})`,
        byUserId: 'public-customer',
        byUserName: safeSignerName,
        timestamp: signedAt,
        metadata: {
          termsVersion: safeTermsVersion,
          signerIp: clientIp,
        },
      });

      tx.update(orderRef, {
        customerSignature: signatureData.trim(),
        signedAt,
        signedByUserName: safeSignerName,
        termsAccepted: true,
        termsAcceptedAt: signedAt,
        termsVersion: safeTermsVersion,
        signerIp: clientIp,
        signerUserAgent: userAgent,
        history,
        updatedAt: signedAt,
      });

      return {
        status: 200 as const,
        body: {
          success: true,
          message: 'Nota de remisión firmada y aceptada exitosamente.',
          signedAt: signedAt.toISOString(),
        },
      };
    });

    return NextResponse.json(txOutcome.body, { status: txOutcome.status });
  } catch (error) {
    console.error('Error in /api/track/[token]/sign:', error);
    return NextResponse.json(
      { error: 'Error al procesar la firma digital.' },
      { status: 500 }
    );
  }
}
