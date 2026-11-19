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
    const { priceId, businessId } = await req.json();

    // Development / Mock mode bypass
    const isLiveStripe = stripeSecretKey.startsWith('sk_live_');
    const isMockStripe = stripeSecretKey === 'sk_test_dummy' || stripeSecretKey.includes('sk_test_...');
    
    if (isMockStripe || (!isLiveStripe && (!adminAuth || !adminDb))) {
      console.log('Using mock Stripe checkout bypass due to mock keys or missing admin init');
      
      if (adminDb) {
        await adminDb.collection('businesses').doc(businessId).update({
          subscriptionStatus: 'active',
          stripeSubscriptionId: 'mock_sub_123',
          stripeCustomerId: 'mock_cus_123',
          plan: 'PRO'
        });
      } else {
        console.warn('adminDb is not initialized. Bypassing Firestore update.');
      }
      
      return NextResponse.json({ url: `${process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'}/admin?success=true&mock=true` });
    }

    // Verify authentication using Firebase Admin
    const authHeader = req.headers.get('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (!adminAuth) {
      return NextResponse.json({ error: 'Firebase Admin SDK not initialized. Ensure FIREBASE_PRIVATE_KEY is correctly set in .env.local' }, { status: 500 });
    }

    const token = authHeader.split('Bearer ')[1];
    let decodedToken;
    try {
      decodedToken = await adminAuth.verifyIdToken(token);
    } catch (err) {
      return NextResponse.json({ error: 'Invalid token' }, { status: 401 });
    }

    const userId = decodedToken.uid;

    if (!priceId || !businessId) {
      return NextResponse.json({ error: 'Missing priceId or businessId' }, { status: 400 });
    }

    // Create a Checkout Session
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
        planId: 'PRO' // We are mapping this session to the PRO plan
      }
    });

    return NextResponse.json({ url: session.url });
  } catch (error: any) {
    console.error('Error creating checkout session:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
