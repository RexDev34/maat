import { NextResponse } from 'next/server';
import Stripe from 'stripe';
import { adminDb } from '@/lib/firebase-admin';

const stripeSecretKey = process.env.STRIPE_SECRET_KEY || '';
const stripeWebhookSecret = process.env.STRIPE_WEBHOOK_SECRET || '';

const stripe = new Stripe(stripeSecretKey, {
  apiVersion: '2023-10-16' as any,
});

export async function POST(req: Request) {
  const body = await req.text();
  const signature = req.headers.get('stripe-signature') as string;

  let event: Stripe.Event;

  try {
    event = stripe.webhooks.constructEvent(body, signature, stripeWebhookSecret);
  } catch (err: any) {
    console.error(`Webhook signature verification failed.`, err.message);
    return NextResponse.json({ error: err.message }, { status: 400 });
  }

  // Handle the checkout.session.completed event
  if (event.type === 'checkout.session.completed') {
    const session = event.data.object as Stripe.Checkout.Session;
    
    // Retrieve metadata
    const businessId = session.metadata?.businessId;
    const planId = session.metadata?.planId;

    if (businessId && planId) {
      try {
        const businessRef = adminDb.collection('businesses').doc(businessId);
        
        await businessRef.update({
          plan: planId,
          stripeSubscriptionId: session.subscription as string,
          stripeCustomerId: session.customer as string,
          updatedAt: new Date()
        });

        console.log(`Successfully upgraded business ${businessId} to ${planId}`);
      } catch (error) {
        console.error('Error updating business plan in Firestore', error);
        return NextResponse.json({ error: 'Error updating database' }, { status: 500 });
      }
    } else {
      console.warn('Missing metadata in Stripe session', session.id);
    }
  }

  return NextResponse.json({ received: true });
}
