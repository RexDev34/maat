import Stripe from 'stripe';

export const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || 'sk_test_dummy', {
  apiVersion: '2026-06-24.dahlia',
  appInfo: {
    name: 'MAAT Business Platform',
    version: '0.1.0',
  },
});
