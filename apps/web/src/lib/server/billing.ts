import Stripe from 'stripe';
import { FieldValue, type DocumentData } from 'firebase-admin/firestore';
import {
  buildPriceCatalog,
  firstPaymentFailure,
  getEffectiveLimits,
  resolveSubscriptionState,
  type AddOns,
  type LimitOverrides,
  type PlanId,
  type PriceCatalog,
  type StripeSubscriptionStatus,
} from '@maat/plans';
import { ApiError } from './http';
import { db, toDate, ts } from './tenant';

const STRIPE_API_VERSION = '2026-06-24.dahlia' as const;
let stripeClient: Stripe | null = null;

/** Cliente de Stripe; falla cerrado si no hay llave real configurada (nunca usa llaves falsas). */
export function getStripe(): Stripe {
  const key = (process.env.STRIPE_SECRET_KEY || '').trim();
  if (!/^(sk|rk)_(test|live)_[A-Za-z0-9]+$/.test(key)) {
    throw new ApiError(503, 'El servicio de pagos no está configurado. Contacta a soporte.');
  }
  stripeClient ??= new Stripe(key, {
    apiVersion: STRIPE_API_VERSION,
    appInfo: { name: 'MAAT Business Platform', version: '1.0.0' },
  });
  return stripeClient;
}

let catalogCache: PriceCatalog | null = null;
export function priceCatalog(): PriceCatalog {
  catalogCache ??= buildPriceCatalog(process.env);
  return catalogCache;
}

export function appOrigin(): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL || process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';
  try {
    const url = new URL(configured);
    const isLocal = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
    if (process.env.NODE_ENV === 'production' && url.protocol !== 'https:' && !isLocal) throw new Error('https requerido');
    return url.origin;
  } catch {
    throw new ApiError(503, 'NEXT_PUBLIC_APP_URL no está configurada correctamente.');
  }
}

/** Tasa de IVA (Tax Rate de Stripe) aplicada a cada concepto; precios en MXN + IVA. */
export function taxRates(): string[] | undefined {
  const id = (process.env.STRIPE_TAX_RATE_IVA || '').trim();
  return /^txr_[A-Za-z0-9]+$/.test(id) ? [id] : undefined;
}

export interface PlanWrite {
  planId: PlanId;
  subscriptionStatus: 'trialing' | 'active' | 'past_due' | 'canceled' | 'free';
  addOns: AddOns;
  limitOverrides?: LimitOverrides | null;
  extra?: DocumentData;
}

/**
 * Escribe el plan en el negocio principal (con effectiveLimits ya calculados). El trigger
 * onBusinessPlanWritten replica a sucursales y marca overLimit si bajan los limites.
 */
export async function writeTenantPlan(tenantId: string, write: PlanWrite): Promise<void> {
  await db()
    .collection('businesses')
    .doc(tenantId)
    .set(
      {
        planId: write.planId,
        plan: write.planId.toUpperCase(),
        subscriptionStatus: write.subscriptionStatus,
        addOns: write.addOns,
        effectiveLimits: getEffectiveLimits(write.planId, write.addOns, write.limitOverrides ?? null),
        planUpdatedAt: FieldValue.serverTimestamp(),
        ...write.extra,
      },
      { merge: true }
    );
}

function itemsOf(sub: Stripe.Subscription) {
  return sub.items.data.map((item) => ({
    id: item.id,
    priceId: typeof item.price === 'string' ? item.price : item.price.id,
    quantity: item.quantity ?? 1,
    start: item.current_period_start,
    end: item.current_period_end,
  }));
}

function idOf(value: string | { id: string } | null | undefined): string | null {
  if (!value) return null;
  return typeof value === 'string' ? value : value.id;
}

/** Encuentra el tenant de una suscripcion: metadata -> customer guardado. */
export async function findTenantIdForSubscription(sub: Stripe.Subscription): Promise<string | null> {
  const fromMeta = sub.metadata?.tenantId || sub.metadata?.businessId;
  if (fromMeta && /^[A-Za-z0-9_-]{1,128}$/.test(fromMeta)) return fromMeta;
  const customerId = idOf(sub.customer);
  if (!customerId) return null;
  const snap = await db().collection('businesses').where('stripeCustomerId', '==', customerId).limit(1).get();
  return snap.empty ? null : snap.docs[0]!.id;
}

/**
 * Fuente de verdad: la suscripcion tal como esta en Stripe (se vuelve a leer, no se confia en el
 * payload del evento). Calcula plan, add-ons, estado, periodo y gracia y lo escribe en el tenant.
 */
export async function syncTenantFromSubscription(subscriptionId: string, opts: { paymentFailedAt?: Date | null } = {}): Promise<{ tenantId: string; planId: PlanId } | null> {
  const stripe = getStripe();
  const sub = await stripe.subscriptions.retrieve(subscriptionId);
  const tenantId = await findTenantIdForSubscription(sub);
  if (!tenantId) {
    console.error('[billing] suscripcion sin tenant', { subscriptionId });
    return null;
  }
  const tenantRef = db().collection('businesses').doc(tenantId);
  const tenantSnap = await tenantRef.get();
  // La cuenta de Stripe puede compartirse con pruebas locales u otros entornos: nunca crear un negocio
  // a partir de un aviso que apunta a uno que no existe aqui.
  if (!tenantSnap.exists) {
    console.warn('[billing] suscripcion de un negocio que no existe en este entorno', { subscriptionId, tenantId });
    return null;
  }
  const tenant = tenantSnap.data() ?? {};

  // Una suscripcion vieja (reemplazada) no debe pisar a la actual.
  if (tenant.stripeSubscriptionId && tenant.stripeSubscriptionId !== sub.id && sub.status === 'canceled') {
    return { tenantId, planId: tenant.planId };
  }

  const items = itemsOf(sub);
  const parsed = priceCatalog().parseItems(items);
  const status = sub.status as StripeSubscriptionStatus;
  const live = ['active', 'trialing', 'past_due'].includes(status);
  if (live && !parsed.planId) {
    // Precio no mapeado: no degradar a un cliente que paga por un error de configuracion.
    throw new Error(`Precio de plan no mapeado en variables de entorno: ${parsed.unknownPriceIds.join(', ')}`);
  }

  const paymentFailedAt = firstPaymentFailure({
    stripeStatus: status,
    previousStatus: tenant.subscriptionStatus,
    previousFailedAt: toDate(tenant.paymentFailedAt),
    eventFailedAt: opts.paymentFailedAt ?? null,
    now: new Date(),
  });
  const state = resolveSubscriptionState({
    now: new Date(),
    stripeStatus: status,
    planId: parsed.planId,
    paymentFailedAt,
  });

  const start = items.length ? Math.min(...items.map((i) => i.start)) : null;
  const end = items.length ? Math.min(...items.map((i) => i.end)) : null;
  const ended = !live;

  await writeTenantPlan(tenantId, {
    planId: state.planId,
    subscriptionStatus: state.subscriptionStatus,
    addOns: ended ? {} : parsed.addOns,
    limitOverrides: tenant.limitOverrides ?? null,
    extra: {
      stripeCustomerId: idOf(sub.customer),
      stripeSubscriptionId: ended ? null : sub.id,
      billingInterval: parsed.interval,
      currentPeriodStart: ended || !start ? null : ts(new Date(start * 1000)),
      currentPeriodEnd: ended || !end ? null : ts(new Date(end * 1000)),
      trialEndsAt: sub.trial_end && status === 'trialing' ? ts(new Date(sub.trial_end * 1000)) : tenant.trialEndsAt ?? null,
      cancelAtPeriodEnd: Boolean(sub.cancel_at_period_end),
      paymentFailedAt: ts(paymentFailedAt),
      graceEndsAt: ts(state.graceEndsAt),
      // El cambio programado sigue pendiente solo si aun hay schedule y el plan vigente no es el destino.
      pendingPlanId:
        idOf(sub.schedule) && tenant.pendingPlanId && tenant.pendingPlanId !== state.planId
          ? tenant.pendingPlanId
          : null,
    },
  });
  return { tenantId, planId: state.planId };
}

/** Reutiliza o crea el Customer del tenant (uno por tenant, guardado en el negocio principal). */
export async function ensureCustomer(tenantId: string, tenant: DocumentData, email?: string): Promise<string> {
  if (typeof tenant.stripeCustomerId === 'string' && tenant.stripeCustomerId.startsWith('cus_')) {
    return tenant.stripeCustomerId;
  }
  const customer = await getStripe().customers.create(
    {
      email,
      name: typeof tenant.name === 'string' ? tenant.name.slice(0, 120) : undefined,
      metadata: { tenantId, businessId: tenantId },
    },
    { idempotencyKey: `customer-${tenantId}` }
  );
  await db().collection('businesses').doc(tenantId).set({ stripeCustomerId: customer.id }, { merge: true });
  return customer.id;
}

export function subscriptionItemsFor(planPriceId: string, addOns: AddOns): Array<{ price: string; quantity: number }> {
  const catalog = priceCatalog();
  const items = [{ price: planPriceId, quantity: 1 }];
  for (const [addOn, qty] of Object.entries(addOns)) {
    if (!qty) continue;
    const price = catalog.priceForAddOn(addOn as keyof AddOns);
    if (!price) throw new ApiError(503, 'Ese complemento aún no está disponible para compra.');
    items.push({ price, quantity: qty });
  }
  return items;
}
