import fs from 'fs';
import Stripe from 'stripe';

async function main() {
  try {
    // 1. Read keys from .env.local
    const envContent = fs.readFileSync('c:/dev/projects/maat_app/apps/web/.env.local', 'utf-8');
    
    const secretKeyMatch = envContent.match(/STRIPE_SECRET_KEY="(.*?)"/);
    if (!secretKeyMatch) throw new Error("No se encontró STRIPE_SECRET_KEY en .env.local");
    const secretKey = secretKeyMatch[1];
    
    const stripe = new Stripe(secretKey, { apiVersion: '2023-10-16' });
    
    console.log("Iniciando configuración en Stripe (Live)...");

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
    // Usamos un dominio placeholder ya que actualmente corre en localhost
    const webhookEndpoint = await stripe.webhookEndpoints.create({
      url: 'https://midominio.com/api/webhook/stripe',
      enabled_events: [
        'checkout.session.completed',
        'customer.subscription.updated',
        'customer.subscription.deleted'
      ],
    });
    console.log("✅ Webhook creado:", webhookEndpoint.id);
    console.log("✅ Webhook Secret:", webhookEndpoint.secret);

    // 5. Update .env.local with new values
    let newEnvContent = envContent;
    
    // Replace Price ID
    newEnvContent = newEnvContent.replace(
      /NEXT_PUBLIC_STRIPE_PRO_PRICE_ID=".*"/, 
      `NEXT_PUBLIC_STRIPE_PRO_PRICE_ID="${price.id}"`
    );
    
    // Replace Webhook Secret
    newEnvContent = newEnvContent.replace(
      /STRIPE_WEBHOOK_SECRET=".*"/, 
      `STRIPE_WEBHOOK_SECRET="${webhookEndpoint.secret}"`
    );
    
    fs.writeFileSync('c:/dev/projects/maat_app/apps/web/.env.local', newEnvContent);
    console.log("✅ Archivo .env.local actualizado con éxito.");
    
  } catch (error) {
    console.error("❌ Error durante la configuración:", error);
  }
}

main();
