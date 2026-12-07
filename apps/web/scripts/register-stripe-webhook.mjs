#!/usr/bin/env node
/**
 * Registra el webhook de Stripe y guarda su secreto directo en App Hosting (STRIPE_WEBHOOK_SECRET),
 * sin mostrarlo en pantalla. Corre desde apps/web:
 *
 *   STRIPE_SECRET_KEY=sk_test_... node scripts/register-stripe-webhook.mjs \
 *     --url https://<tu-app>/api/webhooks/stripe
 *
 * Con llave live agrega --live. Requiere `firebase login`.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Stripe from 'stripe';

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : fallback;
};
const url = option('--url');
const project = option('--project', 'maat-business-platform');
const backend = option('--backend', 'maat-web');
const key = (process.env.STRIPE_SECRET_KEY || '').trim();

const fail = (msg) => {
  console.error(msg);
  process.exit(1);
};
if (!/^sk_(test|live)_/.test(key)) fail('Define STRIPE_SECRET_KEY (sk_test_... o sk_live_...).');
if (key.startsWith('sk_live_') && !args.includes('--live')) fail('Llave live detectada: repite con --live.');
if (!url || !url.startsWith('https://') || !url.endsWith('/api/webhooks/stripe')) {
  fail('Pasa --url https://<tu-app>/api/webhooks/stripe');
}

const stripe = new Stripe(key, { apiVersion: '2026-06-24.dahlia' });
const existing = (await stripe.webhookEndpoints.list({ limit: 100 })).data.find((e) => e.url === url);
if (existing) {
  fail(`Ya existe un webhook para esa URL (${existing.id}). Su secreto solo se ve en el Dashboard de Stripe.`);
}

const endpoint = await stripe.webhookEndpoints.create({
  url,
  api_version: '2026-06-24.dahlia',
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

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'maat-whsec-'));
const file = path.join(dir, 'secret');
let ok = false;
try {
  fs.writeFileSync(file, endpoint.secret, { mode: 0o600 });
  const set = spawnSync(
    'firebase',
    ['apphosting:secrets:set', 'STRIPE_WEBHOOK_SECRET', '--data-file', file, '--project', project],
    { stdio: 'inherit' }
  );
  ok = set.status === 0;
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}

if (!ok) {
  await stripe.webhookEndpoints.del(endpoint.id);
  fail('No se pudo guardar el secreto; se elimino el webhook recien creado. Vuelve a intentarlo.');
}

console.log(`\nWebhook ${endpoint.id} registrado. Dando acceso al backend ${backend}...`);
spawnSync(
  'firebase',
  ['apphosting:secrets:grantaccess', 'STRIPE_WEBHOOK_SECRET', '--backend', backend, '--project', project],
  { stdio: 'inherit' }
);
