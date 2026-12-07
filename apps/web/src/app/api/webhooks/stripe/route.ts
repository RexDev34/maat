import { NextResponse } from 'next/server';
import { stripe } from '@/lib/stripe';
import { adminDb } from '@/lib/firebase-admin';

const SAFE_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;

export async function POST(req: Request) {
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  const signature = req.headers.get('stripe-signature');

  if (!webhookSecret) {
    console.error('STRIPE_WEBHOOK_SECRET is not configured.');
    return NextResponse.json({ error: 'Webhook endpoint not configured.' }, { status: 500 });
  }

  if (!signature) {
    return NextResponse.json({ error: 'Missing stripe-signature header.' }, { status: 400 });
  }

  if (!adminDb) {
    console.error('Firebase Admin DB is not initialized for Stripe webhook.');
    return NextResponse.json({ error: 'Database unavailable.' }, { status: 503 });
  }

  const body = await req.text();
  let event;

  try {
    event = stripe.webhooks.constructEvent(body, signature, webhookSecret);
  } catch (error: any) {
    console.error('Webhook signature verification failed:', error?.message);
    return NextResponse.json({ error: 'Webhook signature verification failed.' }, { status: 400 });
  }

  // Idempotency guard: skip duplicate Stripe webhook deliveries
  const eventRef = adminDb.collection('stripeWebhookEvents').doc(event.id);
  try {
    const alreadyProcessed = await adminDb.runTransaction(async (tx) => {
      const snap = await tx.get(eventRef);
      if (snap.exists) return true;
      tx.create(eventRef, {
        eventId: event.id,
        type: event.type,
        receivedAt: new Date(),
      });
      return false;
    });
    if (alreadyProcessed) {
      return NextResponse.json({ received: true, duplicate: true });
    }
  } catch (idempErr) {
    console.error('Webhook idempotency check failed:', idempErr);
    return NextResponse.json({ error: 'Internal processing error.' }, { status: 500 });
  }

  const activateSubscription = async (session: any) => {
    const businessId = typeof session.metadata?.businessId === 'string' ? session.metadata.businessId.trim() : '';
    const rawPlan = String(session.metadata?.planId || 'PRO').toUpperCase();
    const targetPlan = ['STARTER', 'PRO', 'ENTERPRISE'].includes(rawPlan) ? rawPlan : 'PRO';

    if (!SAFE_ID_RE.test(businessId)) return;

    await adminDb.collection('businesses').doc(businessId).update({
      subscriptionStatus: 'active',
      stripeSubscriptionId: session.subscription || null,
      stripeCustomerId: session.customer || null,
      plan: targetPlan,
      updatedAt: new Date(),
    });
  };

  switch (event.type) {
    case 'checkout.session.completed': {
      const session = event.data.object as any;
      // Only activate paid subscriptions (async payment methods wait for async_payment_succeeded)
      if (session.payment_status === 'paid') {
        try {
          await activateSubscription(session);
        } catch (dbError) {
          console.error('Failed to activate business subscription:', dbError);
          return NextResponse.json({ error: 'Failed to process event.' }, { status: 500 });
        }
      }
      break;
    }

    case 'checkout.session.async_payment_succeeded': {
      const session = event.data.object as any;
      try {
        await activateSubscription(session);
      } catch (dbError) {
        console.error('Failed to activate async business subscription:', dbError);
        return NextResponse.json({ error: 'Failed to process event.' }, { status: 500 });
      }
      break;
    }

    case 'customer.subscription.updated': {
      const subscription = event.data.object as any;
      try {
        const snapshot = await adminDb
          .collection('businesses')
          .where('stripeSubscriptionId', '==', subscription.id)
          .get();

        if (!snapshot.empty) {
          const status = String(subscription.status || '').toLowerCase();
          const shouldDowngrade = ['canceled', 'unpaid', 'incomplete_expired'].includes(status);
          await Promise.all(
            snapshot.docs.map((doc) =>
              doc.ref.update({
                subscriptionStatus: status || 'unknown',
                ...(shouldDowngrade ? { plan: 'FREE' } : {}),
                updatedAt: new Date(),
              })
            )
          );
        }
      } catch (dbError) {
        console.error('Failed to update subscription status:', dbError);
        return NextResponse.json({ error: 'Failed to process event.' }, { status: 500 });
      }
      break;
    }

    case 'invoice.payment_failed': {
      const invoice = event.data.object as any;
      const subscriptionId = invoice.subscription;
      if (subscriptionId) {
        try {
          const snapshot = await adminDb
            .collection('businesses')
            .where('stripeSubscriptionId', '==', subscriptionId)
            .get();
          await Promise.all(
            snapshot.docs.map((doc) =>
              doc.ref.update({
                subscriptionStatus: 'past_due',
                updatedAt: new Date(),
              })
            )
          );
        } catch (dbError) {
          console.error('Failed to mark subscription past_due:', dbError);
          return NextResponse.json({ error: 'Failed to process event.' }, { status: 500 });
        }
      }
      break;
    }

    case 'customer.subscription.deleted': {
      const subscription = event.data.object as any;
      try {
        const snapshot = await adminDb
          .collection('businesses')
          .where('stripeSubscriptionId', '==', subscription.id)
          .get();

        if (!snapshot.empty) {
          await Promise.all(
            snapshot.docs.map((doc) =>
              doc.ref.update({
                subscriptionStatus: 'canceled',
                plan: 'FREE',
                updatedAt: new Date(),
              })
            )
          );
        }
      } catch (dbError) {
        console.error('Failed to downgrade subscription:', dbError);
        return NextResponse.json({ error: 'Failed to process event.' }, { status: 500 });
      }
      break;
    }

    default:
      break;
  }

  return NextResponse.json({ received: true });
}
