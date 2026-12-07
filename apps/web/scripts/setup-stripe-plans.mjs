#!/usr/bin/env node
/**
 * Crea (o reutiliza) en Stripe los productos, precios, IVA y configuracion del portal de los planes
 * MAAT segun docs/planes/especificacion-planes.md. Idempotente: busca por lookup_key antes de crear.
 * No archiva ni modifica precios existentes.
 *
 * Uso (modo prueba):
 *   STRIPE_SECRET_KEY=sk_test_... node scripts/setup-stripe-plans.mjs [--webhook-url https://.../api/webhooks/stripe]
 * Modo live requiere ademas --live.
 *
 * Imprime las variables STRIPE_PRICE_* para .env.local / secretos de App Hosting.
 * Los montos solo viven aqui (herramienta de alta) y en Stripe; la app los lee de Stripe.
 */
import Stripe from 'stripe';

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};

const key = (process.env.STRIPE_SECRET_KEY || '').trim();
if (!/^sk_(test|live)_/.test(key)) {
  console.error('Define STRIPE_SECRET_KEY (sk_test_... o sk_live_...).');
  process.exit(1);
}
if (key.startsWith('sk_live_') && !flag('--live')) {
  console.error('Llave live detectada. Repite con --live si de verdad quieres crear precios reales.');
  process.exit(1);
}

const stripe = new Stripe(key, { apiVersion: '2026-06-24.dahlia' });

// MXN en centavos, IVA aparte (tax_behavior: exclusive). Anual = precio mensual equivalente x 12.
const PLANS = [
  { plan: 'starter', name: 'MAAT Starter', monthly: 14900, annual: 119 * 12 * 100 },
  { plan: 'pro', name: 'MAAT Pro', monthly: 34900, annual: 279 * 12 * 100 },
  // Enterprise: precio base "desde"; las cotizaciones negociadas se crean como precios propios.
  { plan: 'enterprise', name: 'MAAT Enterprise', monthly: 89900, annual: null },
];
const ADDONS = [
  { addOn: 'extraUser', env: 'STRIPE_PRICE_ADDON_USER', name: 'MAAT - Usuario adicional', amount: 3900 },
  { addOn: 'extraBranch', env: 'STRIPE_PRICE_ADDON_BRANCH', name: 'MAAT - Sucursal adicional', amount: 14900 },
  { addOn: 'aiQueries200', env: 'STRIPE_PRICE_ADDON_AI200', name: 'MAAT - 200 consultas de IA', amount: 4900 },
  { addOn: 'storage10GB', env: 'STRIPE_PRICE_ADDON_STORAGE10GB', name: 'MAAT - 10 GB de almacenamiento', amount: 3900 },
];

async function ensurePrice({ lookupKey, productName, meta, amount, interval }) {
  const found = await stripe.prices.list({ lookup_keys: [lookupKey], active: true, limit: 1 });
  if (found.data[0]) return found.data[0].id;
  const product = await stripe.products.create({ name: productName, metadata: { app: 'maat-platform', ...meta } });
  const price = await stripe.prices.create({
    product: product.id,
    currency: 'mxn',
    unit_amount: amount,
    tax_behavior: 'exclusive',
    recurring: { interval },
    lookup_key: lookupKey,
    metadata: { app: 'maat-platform', ...meta },
  });
  return price.id;
}

async function ensureIva() {
  const rates = await stripe.taxRates.list({ active: true, limit: 100 });
  const found = rates.data.find((r) => r.metadata?.app === 'maat-platform' && r.percentage === 16 && !r.inclusive);
  if (found) return found.id;
  const rate = await stripe.taxRates.create({
    display_name: 'IVA',
    percentage: 16,
    inclusive: false,
    country: 'MX',
    description: 'IVA 16% México',
    metadata: { app: 'maat-platform' },
  });
  return rate.id;
}

async function ensurePortal() {
  const list = await stripe.billingPortal.configurations.list({ limit: 100 });
  const found = list.data.find((c) => c.metadata?.app === 'maat-platform' && c.active);
  if (found) return found.id;
  const config = await stripe.billingPortal.configurations.create({
    business_profile: { headline: 'Administra tu suscripción de MAAT' },
    features: {
      payment_method_update: { enabled: true },
      invoice_history: { enabled: true },
      customer_update: { enabled: true, allowed_updates: ['email', 'name', 'address', 'tax_id'] },
      // Cambios de plan y add-ons se hacen en MAAT (subir inmediato, bajar al final del periodo).
      subscription_update: { enabled: false },
      subscription_cancel: { enabled: true, mode: 'at_period_end' },
    },
    metadata: { app: 'maat-platform' },
  });
  return config.id;
}

const env = {};
for (const p of PLANS) {
  const up = p.plan.toUpperCase();
  env[`STRIPE_PRICE_${up}_MONTHLY`] = await ensurePrice({
    lookupKey: `maat_plan_${p.plan}_monthly_v2`,
    productName: p.name,
    meta: { plan: p.plan, interval: 'monthly' },
    amount: p.monthly,
    interval: 'month',
  });
  if (p.annual) {
    env[`STRIPE_PRICE_${up}_ANNUAL`] = await ensurePrice({
      lookupKey: `maat_plan_${p.plan}_annual_v2`,
      productName: `${p.name} (anual)`,
      meta: { plan: p.plan, interval: 'annual' },
      amount: p.annual,
      interval: 'year',
    });
  }
}
for (const a of ADDONS) {
  env[a.env] = await ensurePrice({
    lookupKey: `maat_addon_${a.addOn}_monthly_v2`,
    productName: a.name,
    meta: { addOn: a.addOn },
    amount: a.amount,
    interval: 'month',
  });
}
env.STRIPE_TAX_RATE_IVA = await ensureIva();
env.STRIPE_PORTAL_CONFIGURATION_ID = await ensurePortal();

const webhookUrl = option('--webhook-url');
if (webhookUrl) {
  const endpoints = await stripe.webhookEndpoints.list({ limit: 100 });
  const exists = endpoints.data.find((e) => e.url === webhookUrl);
  if (exists) {
    console.log(`Webhook ya existe (${exists.id}); su secreto se consulta en el Dashboard de Stripe.`);
  } else {
    const endpoint = await stripe.webhookEndpoints.create({
      url: webhookUrl,
      enabled_events: [
        'checkout.session.completed',
        'customer.subscription.created',
        'customer.subscription.updated',
        'customer.subscription.deleted',
        'customer.subscription.trial_will_end',
        'invoice.paid',
        'invoice.payment_failed',
      ],
      metadata: { app: 'maat-platform' },
    });
    console.log(`Webhook creado (${endpoint.id}). Guarda su secreto como STRIPE_WEBHOOK_SECRET (solo se muestra una vez):`);
    console.log(`STRIPE_WEBHOOK_SECRET=${endpoint.secret}`);
  }
}

console.log('\n# Variables para .env.local / secretos de App Hosting');
for (const [k, v] of Object.entries(env)) console.log(`${k}=${v}`);
