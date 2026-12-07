import fs from 'fs';
import path from 'path';
import Stripe from 'stripe';

async function main() {
  try {
    // 1. Read keys from .env.local using relative workspace path
    const envPath = path.resolve(process.cwd(), '.env.local');
    const envContent = fs.readFileSync(envPath, 'utf-8');
    
    const secretKeyMatch = envContent.match(/STRIPE_SECRET_KEY="(.*?)"/);
    if (!secretKeyMatch) throw new Error("No se encontró STRIPE_SECRET_KEY en .env.local");
    const secretKey = secretKeyMatch[1];
    
    const stripe = new Stripe(secretKey, { apiVersion: '2026-06-24.dahlia' });
    
    console.log("Iniciando configuración en Stripe...");

    // 2. Create Product
    console.log("Creando Producto 'Membresía Pro'...");
    const product = await stripe.products.create({
      name: 'Membresía Pro',
      description: 'Acceso a todas las características para negocios en crecimiento.',
    });
    console.log("✅ Producto creado:", product.id);

    // 3. Create Price (Monthly, e.g., $29.00 USD as placeholder)
    console.log("Creando Precio recurrente (Mensual)...");
    const price = await stripe.prices.create({
      product: product.id,
      unit_amount: 2900,
      currency: 'usd',
      recurring: { interval: 'month' },
    });
    console.log("✅ Precio creado:", price.id);

    // 4. Create Webhook Endpoint
    console.log("Creando Webhook Endpoint...");
    const webhookUrl = process.env.STRIPE_WEBHOOK_URL || 'https://maat.app/api/webhooks/stripe';
    const webhookEndpoint = await stripe.webhookEndpoints.create({
      url: webhookUrl,
      enabled_events: [
        'checkout.session.completed',
        'checkout.session.async_payment_succeeded',
        'customer.subscription.updated',
        'customer.subscription.deleted',
        'invoice.payment_failed'
      ],
    });
    console.log("✅ Webhook creado:", webhookEndpoint.id);
    // Never print webhookEndpoint.secret to stdout

    // 5. Update .env.local with new values
    let newEnvContent = envContent;
    
    newEnvContent = newEnvContent.replace(
      /NEXT_PUBLIC_STRIPE_PRO_PRICE_ID=".*"/, 
      `NEXT_PUBLIC_STRIPE_PRO_PRICE_ID="${price.id}"`
    );
    
    newEnvContent = newEnvContent.replace(
      /STRIPE_WEBHOOK_SECRET=".*"/, 
      `STRIPE_WEBHOOK_SECRET="${webhookEndpoint.secret}"`
    );
    
    fs.writeFileSync(envPath, newEnvContent);
    console.log("✅ Archivo .env.local actualizado con éxito.");
    
  } catch (error) {
    console.error("❌ Error durante la configuración:", error);
  }
}

main();
