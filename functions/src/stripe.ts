import Stripe from 'stripe';

const stripeSecretKey = process.env.STRIPE_SECRET_KEY || 'sk_test_mock';
export const stripe = new Stripe(stripeSecretKey, {
  apiVersion: '2026-06-24.dahlia', // the latest version at the time of typing
});

/**
 * Creates a Stripe customer for a given MAAT business.
 */
export async function createStripeCustomer(email: string, businessName: string, businessId: string) {
  const customer = await stripe.customers.create({
    email,
    name: businessName,
    metadata: {
      businessId,
    },
  });
  return customer;
}
