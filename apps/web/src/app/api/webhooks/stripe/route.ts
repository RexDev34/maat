import { NextResponse } from 'next/server';
import type Stripe from 'stripe';
import { FieldValue } from 'firebase-admin/firestore';
import { getStripe, syncTenantFromSubscription } from '@/lib/server/billing';
import { db } from '@/lib/server/tenant';

/**
 * Webhook unico de Stripe (cuenta Maat Platform).
 * - Firma verificada con STRIPE_WEBHOOK_SECRET.
 * - Idempotente por event.id (stripeWebhookEvents/{id}); si el proceso falla el candado se libera y
 *   respondemos 500 para que Stripe reintente.
 * - Cada evento vuelve a leer la suscripcion en Stripe y recalcula plan, add-ons y effectiveLimits.
 */
export const runtime = 'nodejs';

const STALE_LOCK_MS = 5 * 60 * 1000;

const HANDLED = new Set([
  'checkout.session.completed',
  'customer.subscription.created',
  'customer.subscription.updated',
  'customer.subscription.deleted',
  'customer.subscription.trial_will_end',
  'invoice.paid',
  'invoice.payment_failed',
]);

function idOf(value: string | { id: string } | null | undefined): string | null {
  if (!value) return null;
  return typeof value === 'string' ? value : value.id;
}

function subscriptionIdOf(event: Stripe.Event): string | null {
  const obj = event.data.object as unknown as Record<string, unknown>;
  switch (event.type) {
    case 'checkout.session.completed': {
      const session = event.data.object as Stripe.Checkout.Session;
      return session.mode === 'subscription' ? idOf(session.subscription) : null;
    }
    case 'invoice.paid':
    case 'invoice.payment_failed': {
      const invoice = event.data.object as Stripe.Invoice;
      return idOf(invoice.parent?.subscription_details?.subscription ?? null);
    }
    default:
      return typeof obj.id === 'string' && obj.object === 'subscription' ? obj.id : null;
  }
}

async function notifyTrialWillEnd(subscription: Stripe.Subscription) {
  const tenantId = subscription.metadata?.tenantId;
  if (!tenantId || !/^[A-Za-z0-9_-]{1,128}$/.test(tenantId)) return;
  const tenant = (await db().collection('businesses').doc(tenantId).get()).data();
  if (!tenant) return;
  const payload = {
    businessId: tenantId,
    type: 'SYSTEM',
    eventType: 'TRIAL_WILL_END',
    title: 'Tu prueba termina en 3 días',
    message: 'Tu primer cobro se hará al terminar la prueba. Puedes revisar tu plan cuando quieras.',
    link: '/admin/plan',
    isRead: false,
    createdAt: Date.now(),
  };
  await db().collection('businesses').doc(tenantId).collection('notifications').add(payload);
  if (typeof tenant?.ownerId === 'string') {
    await db().collection('users').doc(tenant.ownerId).collection('notifications').add(payload);
  }
}

async function processEvent(event: Stripe.Event) {
  if (event.type === 'customer.subscription.trial_will_end') {
    await notifyTrialWillEnd(event.data.object as Stripe.Subscription);
  }
  const subscriptionId = subscriptionIdOf(event);
  if (!subscriptionId) return;
  const paymentFailedAt =
    event.type === 'invoice.payment_failed' ? new Date(event.created * 1000) : undefined;
  await syncTenantFromSubscription(subscriptionId, { paymentFailedAt });
}

export async function POST(req: Request) {
  const webhookSecret = (process.env.STRIPE_WEBHOOK_SECRET || '').trim();
  if (!webhookSecret) {
    console.error('[stripe-webhook] STRIPE_WEBHOOK_SECRET no configurado');
    return NextResponse.json({ error: 'Webhook no configurado.' }, { status: 500 });
  }
  const signature = req.headers.get('stripe-signature');
  if (!signature) {
    return NextResponse.json({ error: 'Falta la firma de Stripe.' }, { status: 400 });
  }

  let event: Stripe.Event;
  try {
    const body = await req.text();
    event = getStripe().webhooks.constructEvent(body, signature, webhookSecret);
  } catch (error) {
    console.error('[stripe-webhook] firma invalida', (error as Error)?.message);
    return NextResponse.json({ error: 'Firma inválida.' }, { status: 400 });
  }

  if (!HANDLED.has(event.type)) {
    return NextResponse.json({ received: true, ignored: true });
  }

  const lockRef = db().collection('stripeWebhookEvents').doc(event.id);
  try {
    await lockRef.create({
      eventId: event.id,
      type: event.type,
      livemode: event.livemode,
      receivedAt: FieldValue.serverTimestamp(),
      status: 'processing',
    });
  } catch (error) {
    if ((error as { code?: number }).code !== 6) {
      console.error('[stripe-webhook] no se pudo registrar el evento', error);
      return NextResponse.json({ error: 'Error interno.' }, { status: 500 });
    }
    // ALREADY_EXISTS: entrega repetida -> sin efecto. Pero si quedo "processing" (el proceso se corto),
    // se retoma pasado un margen; mientras tanto se pide a Stripe que reintente.
    const existing = (await lockRef.get()).data();
    if (existing?.status === 'processed') {
      return NextResponse.json({ received: true, duplicate: true });
    }
    const startedAt = existing?.receivedAt?.toMillis?.() ?? 0;
    if (Date.now() - startedAt < STALE_LOCK_MS) {
      return NextResponse.json({ error: 'Evento en proceso.' }, { status: 409 });
    }
    await lockRef.set({ status: 'processing', receivedAt: FieldValue.serverTimestamp() }, { merge: true });
  }

  try {
    await processEvent(event);
    await lockRef.set({ status: 'processed', processedAt: FieldValue.serverTimestamp() }, { merge: true });
    return NextResponse.json({ received: true });
  } catch (error) {
    console.error('[stripe-webhook] fallo al procesar', event.type, event.id, error);
    await lockRef.delete().catch(() => undefined);
    return NextResponse.json({ error: 'Error al procesar el evento.' }, { status: 500 });
  }
}
