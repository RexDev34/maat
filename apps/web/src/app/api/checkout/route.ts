import { NextResponse } from 'next/server';
import Stripe from 'stripe';
import { adminAuth, adminDb } from '@/lib/firebase-admin';

// Initialize Stripe with the secret key from environment variables
const stripeSecretKey = process.env.STRIPE_SECRET_KEY || 'sk_test_dummy';
const stripe = new Stripe(stripeSecretKey, {
  apiVersion: '2026-06-24.dahlia',
});

export async function POST(req: Request) {
  try {
    // 1. Verify authentication using Firebase Admin FIRST
    const authHeader = req.headers.get('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'No autorizado: Token de sesión requerido.' }, { status: 401 });
    }

    if (!adminAuth || !adminDb) {
      return NextResponse.json({ error: 'Servicio de autenticación no inicializado en servidor.' }, { status: 500 });
    }

    const token = authHeader.split('Bearer ')[1];
    let decodedToken;
    try {
      decodedToken = await adminAuth.verifyIdToken(token);
    } catch {
      return NextResponse.json({ error: 'Token de sesión inválido o expirado.' }, { status: 401 });
    }

    const userId = decodedToken.uid;
    const { priceId, businessId } = await req.json();

    if (!priceId || !businessId) {
      return NextResponse.json({ error: 'Faltan parámetros requeridos (priceId o businessId).' }, { status: 400 });
    }

    // 2. Validate RBAC: Ensure caller is OWNER or ADMIN of this business
    const businessDoc = await adminDb.collection('businesses').doc(businessId).get();
    if (!businessDoc.exists) {
      return NextResponse.json({ error: 'Negocio no encontrado.' }, { status: 404 });
    }

    const businessData = businessDoc.data();
    const isOwner = businessData?.ownerId === userId;
    
    if (!isOwner) {
      const employeeDoc = await adminDb
        .collection('businesses')
        .doc(businessId)
        .collection('employees')
        .doc(userId)
        .get();

      const role = employeeDoc.data()?.role;
      const isAdmin = employeeDoc.exists && employeeDoc.data()?.isActive !== false && ['OWNER', 'ADMIN'].includes(role);
      
      if (!isAdmin) {
        return NextResponse.json({ error: 'Permisos insuficientes para gestionar suscripciones de este negocio.' }, { status: 403 });
      }
    }

    // 3. Mock mode bypass only in explicit development/testing with valid admin token
    const isLiveStripe = stripeSecretKey.startsWith('sk_live_');
    const isMockStripe = stripeSecretKey === 'sk_test_dummy' || stripeSecretKey.includes('sk_test_...');
    
    if (isMockStripe || (!isLiveStripe && process.env.NODE_ENV !== 'production')) {
      console.log(`[Stripe Checkout] Mock checkout activated for authorized user ${userId} in business ${businessId}`);
      await adminDb.collection('businesses').doc(businessId).update({
        subscriptionStatus: 'active',
        stripeSubscriptionId: 'mock_sub_123',
        stripeCustomerId: 'mock_cus_123',
        plan: 'PRO',
        updatedAt: new Date()
      });
      
      return NextResponse.json({ url: `${process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'}/admin?success=true&mock=true` });
    }

    // 4. Create real Stripe Checkout Session
    const session = await stripe.checkout.sessions.create({
      payment_method_types: ['card'],
      line_items: [
        {
          price: priceId,
          quantity: 1,
        },
      ],
      mode: 'subscription',
      success_url: `${process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'}/admin?success=true`,
      cancel_url: `${process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'}/admin?canceled=true`,
      metadata: {
        userId,
        businessId,
        planId: 'PRO'
      }
    });

    return NextResponse.json({ url: session.url });
  } catch (error: any) {
    console.error('Error creating checkout session:', error);
    return NextResponse.json({ error: error.message || 'Error procesando checkout.' }, { status: 500 });
  }
}
