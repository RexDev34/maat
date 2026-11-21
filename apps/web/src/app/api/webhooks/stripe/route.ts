import { NextResponse } from 'next/server';
import { stripe } from '@/lib/stripe';
import { adminDb } from '@/lib/firebase-admin';

export async function POST(req: Request) {
  const body = await req.text();
  const signature = req.headers.get('stripe-signature') as string;

  let event;

  try {
    event = stripe.webhooks.constructEvent(
      body,
      signature,
      process.env.STRIPE_WEBHOOK_SECRET as string
    );
  } catch (error: any) {
    console.error('Webhook signature verification failed.', error.message);
    return NextResponse.json({ error: 'Webhook signature verification failed.' }, { status: 400 });
  }

  // Handle the event
  switch (event.type) {
    case 'checkout.session.completed': {
      const session = event.data.object as any;
      const businessId = session.metadata?.businessId;
      
      if (businessId) {
        try {
          await adminDb.collection('businesses').doc(businessId).update({
            subscriptionStatus: 'active',
            stripeSubscriptionId: session.subscription,
            stripeCustomerId: session.customer,
            plan: 'PRO',
            updatedAt: new Date()
          });
          console.log(`Successfully upgraded business ${businessId} to PRO.`);
        } catch (dbError) {
          console.error(`Failed to update business ${businessId}:`, dbError);
        }
      }
      break;
    }
    
    case 'customer.subscription.deleted': {
      const subscription = event.data.object as any;
      // In a real app, query business by stripeSubscriptionId and downgrade them
      try {
        const businessesRef = adminDb.collection('businesses');
        const snapshot = await businessesRef.where('stripeSubscriptionId', '==', subscription.id).get();
        
        if (!snapshot.empty) {
          await Promise.all(
            snapshot.docs.map(async (doc: any) => {
              await doc.ref.update({
                subscriptionStatus: 'canceled',
                plan: 'FREE',
                updatedAt: new Date()
              });
            })
          );
        }
      } catch (dbError) {
        console.error('Failed to downgrade subscription:', dbError);
      }
      break;
    }
    
    default:
      console.log(`Unhandled event type ${event.type}`);
  }

  return NextResponse.json({ received: true });
}
