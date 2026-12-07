import { NextResponse } from 'next/server';
import Stripe from 'stripe';
import {
  adminDb,
  hasServiceAccountCredentials,
  readFirestoreDocumentForUser,
  verifyFirebaseIdToken,
} from '@/lib/firebase-admin';

const SAFE_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;

const stripeSecretKey = process.env.STRIPE_SECRET_KEY || '';
const stripe = stripeSecretKey
  ? new Stripe(stripeSecretKey, {
      apiVersion: '2026-06-24.dahlia',
    })
  : null;

const PAID_PLAN_PRICE_MAP: Record<'STARTER' | 'PRO' | 'ENTERPRISE', string> = {
  STARTER: process.env.NEXT_PUBLIC_STRIPE_STARTER_PRICE_ID || 'price_1Ugwhh5OwJhTlNBlJJBKetke',
  PRO: process.env.NEXT_PUBLIC_STRIPE_PRO_PRICE_ID || 'price_1Ugwhj5OwJhTlNBl4EfyJoZN',
  ENTERPRISE: process.env.NEXT_PUBLIC_STRIPE_ENTERPRISE_PRICE_ID || 'price_1Ugwhm5OwJhTlNBlA8X5sGA1',
};

function getTrustedAppOrigin(): string {
  const configured =
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.NEXT_PUBLIC_SITE_URL ||
    (process.env.NODE_ENV === 'production' ? 'https://maat.app' : 'http://localhost:3000');

  try {
    const parsed = new URL(configured);
    if (process.env.NODE_ENV === 'production' && parsed.protocol !== 'https:') {
      return 'https://maat.app';
    }
    return parsed.origin;
  } catch {
    return process.env.NODE_ENV === 'production' ? 'https://maat.app' : 'http://localhost:3000';
  }
}

export async function POST(req: Request) {
  try {
    // 1. Verify authentication FIRST
    const authHeader = req.headers.get('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'No autorizado: Token de sesión requerido.' }, { status: 401 });
    }

    const token = authHeader.split('Bearer ')[1];
    const decodedToken = await verifyFirebaseIdToken(token);
    if (!decodedToken) {
      return NextResponse.json({ error: 'Token de sesión inválido o expirado.' }, { status: 401 });
    }

    const userId = decodedToken.uid;
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Cuerpo de solicitud inválido.' }, { status: 400 });
    }

    const businessId = typeof body.businessId === 'string' ? body.businessId.trim() : '';
    if (!SAFE_ID_RE.test(businessId)) {
      return NextResponse.json({ error: 'El identificador de negocio es inválido.' }, { status: 400 });
    }

    const rawPlanId = typeof body.planId === 'string' ? body.planId.trim().toUpperCase() : '';
    if (rawPlanId !== 'STARTER' && rawPlanId !== 'PRO' && rawPlanId !== 'ENTERPRISE') {
      return NextResponse.json({ error: 'Plan de suscripción inválido.' }, { status: 400 });
    }

    const resolvedPlanId: 'STARTER' | 'PRO' | 'ENTERPRISE' = rawPlanId;
    const resolvedPriceId = PAID_PLAN_PRICE_MAP[resolvedPlanId];

    if (!resolvedPriceId) {
      return NextResponse.json({ error: 'Plan no disponible en este momento.' }, { status: 503 });
    }

    // 2. Validate RBAC: Ensure caller is SUPER_ADMIN, OWNER, or ADMIN of this business
    const businessDoc = await readFirestoreDocumentForUser(`businesses/${businessId}`, token);
    if (!businessDoc.exists) {
      return NextResponse.json({ error: 'Negocio no encontrado.' }, { status: 404 });
    }

    const businessData = businessDoc.data;
    const isOwner = businessData?.ownerId === userId;
    let isSuperAdmin =
      decodedToken.superAdmin === true ||
      String(decodedToken.role || '').toUpperCase() === 'SUPER_ADMIN';

    if (!isOwner && !isSuperAdmin) {
      const superAdminDoc = await readFirestoreDocumentForUser(`superAdmins/${userId}`, token);
      if (superAdminDoc.exists && superAdminDoc.data?.active !== false) {
        isSuperAdmin = true;
      }
    }

    if (!isOwner && !isSuperAdmin) {
      const topLevelMemberDoc = await readFirestoreDocumentForUser(
        `businessMembers/${businessId}_${userId}`,
        token
      );

      const isAdminRecord = (docRes: { exists: boolean; data: Record<string, any> | null }) => {
        if (!docRes.exists || !docRes.data) return false;
        if (docRes.data.status !== 'active') return false;
        const role = String(docRes.data.role || '').toUpperCase();
        return role === 'OWNER' || role === 'ADMIN';
      };

      if (!isAdminRecord(topLevelMemberDoc)) {
        return NextResponse.json(
          { error: 'Permisos insuficientes para gestionar suscripciones de este negocio.' },
          { status: 403 }
        );
      }
    }

    const isInvalidStripeKey =
      !stripe ||
      !stripeSecretKey ||
      stripeSecretKey === 'sk_test_dummy' ||
      stripeSecretKey.includes('sk_test_...');

    // Never trust request Origin header — use configured trusted origin only
    const trustedOrigin = getTrustedAppOrigin();

    if (isInvalidStripeKey) {
      // Fail closed in production; allow mock checkout ONLY in explicit local dev opt-in
      if (process.env.NODE_ENV === 'development' && process.env.ALLOW_MOCK_STRIPE === 'true') {
        if (adminDb && hasServiceAccountCredentials) {
          await adminDb.collection('businesses').doc(businessId).update({
            subscriptionStatus: 'active',
            stripeSubscriptionId: `mock_sub_${resolvedPlanId.toLowerCase()}`,
            stripeCustomerId: 'mock_cus_dev',
            plan: resolvedPlanId,
            updatedAt: new Date(),
          });
        }
        return NextResponse.json({
          url: `${trustedOrigin}/admin?success=true&mock=true&plan=${resolvedPlanId}`,
        });
      }

      return NextResponse.json(
        { error: 'Servicio de pagos no configurado. Contacta al administrador.' },
        { status: 503 }
      );
    }

    // 4. Create real Stripe Checkout Session
    const session = await stripe.checkout.sessions.create({
      payment_method_types: ['card'],
      ...(decodedToken.email ? { customer_email: decodedToken.email } : {}),
      line_items: [
        {
          price: resolvedPriceId,
          quantity: 1,
        },
      ],
      mode: 'subscription',
      success_url: `${trustedOrigin}/admin?success=true&plan=${resolvedPlanId}`,
      cancel_url: `${trustedOrigin}/admin?canceled=true`,
      metadata: {
        userId,
        businessId,
        planId: resolvedPlanId,
      },
      subscription_data: {
        metadata: {
          userId,
          businessId,
          planId: resolvedPlanId,
        },
      },
    });

    return NextResponse.json({ url: session.url });
  } catch (error) {
    console.error('Error creating checkout session:', error);
    return NextResponse.json({ error: 'Error procesando checkout.' }, { status: 500 });
  }
}
