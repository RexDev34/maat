import { onCall } from "firebase-functions/v2/https";
import { CALLABLE_OPTIONS } from "../shared/constants";
import { stripe } from "../stripe";
import { db, FieldValue } from "../shared/firestore";
import {
  failedPreconditionError,
  invalidArgumentError,
  notFoundError,
  permissionDeniedError,
} from "../shared/errors";
import { verifyAuthenticated, verifyBusinessMember } from "../security/authorization";
import { enforceRateLimit } from "../security/rateLimits";

const SAFE_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;

const ALLOWED_PORTAL_HOSTS = new Set<string>([
  "maat.app",
  "app.maat.com",
  "www.maat.app",
]);

const ALLOWED_SUBSCRIPTION_PRICE_IDS = new Set<string>(
  [
    process.env.STRIPE_STARTER_PRICE_ID,
    process.env.STRIPE_PRO_PRICE_ID,
    process.env.STRIPE_ENTERPRISE_PRICE_ID,
    process.env.NEXT_PUBLIC_STRIPE_STARTER_PRICE_ID,
    process.env.NEXT_PUBLIC_STRIPE_PRO_PRICE_ID,
    process.env.NEXT_PUBLIC_STRIPE_ENTERPRISE_PRICE_ID,
    "price_1Ugwhh5OwJhTlNBlJJBKetke",
    "price_1Ugwhj5OwJhTlNBl4EfyJoZN",
    "price_1Ugwhm5OwJhTlNBlA8X5sGA1",
  ].filter((v): v is string => Boolean(v && v.trim()))
);

function getSafeReturnUrl(rawUrl?: string): string {
  const fallback = "https://maat.app/billing";
  if (!rawUrl || typeof rawUrl !== "string") return fallback;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "https:") return fallback;
    if (ALLOWED_PORTAL_HOSTS.has(parsed.hostname.toLowerCase())) {
      return parsed.toString();
    }
    const configuredAppUrl = process.env.NEXT_PUBLIC_APP_URL;
    if (configuredAppUrl) {
      const configuredHost = new URL(configuredAppUrl).hostname.toLowerCase();
      if (parsed.hostname.toLowerCase() === configuredHost) {
        return parsed.toString();
      }
    }
  } catch {
    return fallback;
  }
  return fallback;
}

export interface CreatePaymentSheetRequest {
  businessId: string;
  orderId: string;
  amount?: number;
  currency?: string;
  description?: string;
  customerName?: string;
  metadata?: Record<string, any>;
}

/**
 * Creates a Stripe Customer (bound strictly to the authenticated user's UID),
 * Ephemeral Key, and PaymentIntent derived authoritatively from Firestore order data.
 */
export const paymentsCreatePaymentSheet = onCall(
  CALLABLE_OPTIONS,
  async (request) => {
    const actor = verifyAuthenticated(request);
    const data = (request.data || {}) as CreatePaymentSheetRequest;
    const businessId = String(data.businessId || "").trim();
    const orderId = String(data.orderId || "").trim();

    if (!SAFE_ID_RE.test(businessId) || !SAFE_ID_RE.test(orderId)) {
      invalidArgumentError("Se requieren businessId y orderId válidos.");
    }

    await enforceRateLimit({
      businessId,
      actorUid: actor.uid,
      bucket: "payment_sheet",
      maxRequests: 10,
      windowMs: 60_000,
    });

    // Resolve authoritative order balance and ownership server-side
    const orderRef = db
      .collection("businesses")
      .doc(businessId)
      .collection("serviceOrders")
      .doc(orderId);
    const orderSnap = await orderRef.get();
    if (!orderSnap.exists) {
      notFoundError("Orden de servicio no encontrada.");
    }

    const orderData = orderSnap.data() || {};
    const isOrderOwner =
      orderData.customerId === actor.uid || orderData.linkedUserId === actor.uid;

    if (!isOrderOwner) {
      // Allow business staff to initiate payment sheet on counter if member
      try {
        await verifyBusinessMember(request, businessId);
      } catch {
        permissionDeniedError("No tienes permiso para iniciar un pago sobre esta orden.");
      }
    }

    const isAlreadyCents = orderData.amountUnit === "cents";
    const mult = isAlreadyCents ? 1 : 100;
    const totalCents = Math.round(Number(orderData.totalQuoted ?? orderData.total ?? 0) * mult);
    const paidCents = Math.round(Number(orderData.amountPaid ?? orderData.paid ?? 0) * mult);
    const authoritativeBalanceCents =
      orderData.balanceDue != null
        ? Math.round(Number(orderData.balanceDue) * mult)
        : Math.max(0, totalCents - paidCents);

    if (!Number.isFinite(authoritativeBalanceCents) || authoritativeBalanceCents <= 0) {
      failedPreconditionError("La orden no tiene saldo pendiente por liquidar.");
    }

    const currency = String(orderData.currency || "mxn").toLowerCase();
    const folio = String(orderData.folio || orderId.slice(-6).toUpperCase());
    const description = `Pago de Orden de Servicio ${folio}`;

    // Sanitize optional caller metadata and place authoritative keys LAST so they can never be overwritten
    const metadata: Record<string, string> = {};
    if (data.metadata && typeof data.metadata === "object") {
      for (const [k, v] of Object.entries(data.metadata)) {
        if (v != null && /^[a-zA-Z0-9_-]{1,40}$/.test(k)) {
          metadata[k] = String(v).slice(0, 200);
        }
      }
    }
    metadata.description = description;
    metadata.businessId = businessId;
    metadata.orderId = orderId;
    metadata.userId = actor.uid;

    // Bind Stripe customer strictly to users/{actor.uid} — NEVER look up arbitrary customers by email
    const userRef = db.collection("users").doc(actor.uid);
    const userSnap = await userRef.get();
    let customerId = userSnap.exists ? String(userSnap.data()?.stripeCustomerId || "").trim() : "";

    if (!customerId) {
      const customer = await stripe.customers.create({
        email: actor.email || undefined,
        name: String(data.customerName || actor.name || "Cliente MAAT").slice(0, 120),
        metadata: { userId: actor.uid },
      });
      customerId = customer.id;
      await userRef.set(
        {
          stripeCustomerId: customerId,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
    }

    const ephemeralKey = await stripe.ephemeralKeys.create(
      { customer: customerId },
      { apiVersion: "2026-06-24.dahlia" as any }
    );

    const paymentIntent = await stripe.paymentIntents.create({
      amount: authoritativeBalanceCents,
      currency,
      customer: customerId,
      description,
      automatic_payment_methods: {
        enabled: true,
      },
      metadata,
    });

    const amountMajorUnits = authoritativeBalanceCents / 100;

    return {
      paymentIntentClientSecret: paymentIntent.client_secret,
      customerEphemeralKeySecret: ephemeralKey.secret,
      customerId,
      orderId,
      businessId,
      amount: amountMajorUnits,
      currency,
      paymentIntent: paymentIntent.client_secret,
      clientSecret: paymentIntent.client_secret,
      ephemeralKey: ephemeralKey.secret,
      customer: customerId,
      publishableKey:
        process.env.STRIPE_PUBLISHABLE_KEY ||
        process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ||
        "",
    };
  }
);

/**
 * Creates a Stripe Billing Subscription strictly for an authorized business OWNER/ADMIN.
 */
export const paymentsCreateSubscription = onCall(
  CALLABLE_OPTIONS,
  async (request) => {
    const actor = verifyAuthenticated(request);
    const data = (request.data || {}) as {
      priceId?: string;
      businessId?: string;
      customerName?: string;
    };

    const businessId = String(data.businessId || "").trim();
    const priceId = String(data.priceId || "").trim();

    if (!SAFE_ID_RE.test(businessId)) {
      invalidArgumentError("Se requiere businessId válido.");
    }
    if (!priceId || !ALLOWED_SUBSCRIPTION_PRICE_IDS.has(priceId)) {
      invalidArgumentError("El priceId proporcionado no es un plan válido.");
    }

    await verifyBusinessMember(request, businessId, ["OWNER", "ADMIN"]);

    const bizRef = db.collection("businesses").doc(businessId);
    const bizSnap = await bizRef.get();
    if (!bizSnap.exists) {
      notFoundError("Negocio no encontrado.");
    }

    let customerId = String(bizSnap.data()?.stripeCustomerId || "").trim();
    if (!customerId) {
      const customer = await stripe.customers.create({
        email: actor.email || undefined,
        name: String(data.customerName || bizSnap.data()?.name || "Suscriptor MAAT").slice(0, 120),
        metadata: {
          userId: actor.uid,
          businessId,
        },
      });
      customerId = customer.id;
      await bizRef.set(
        {
          stripeCustomerId: customerId,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
    }

    const subscription = await stripe.subscriptions.create({
      customer: customerId,
      items: [{ price: priceId }],
      payment_behavior: "default_incomplete",
      payment_settings: { save_default_payment_method: "on_subscription" },
      expand: ["latest_invoice.payment_intent"],
      metadata: {
        userId: actor.uid,
        businessId,
      },
    });

    const latestInvoice = subscription.latest_invoice as any;
    const clientSecret = latestInvoice?.payment_intent?.client_secret || null;

    return {
      subscriptionId: subscription.id,
      customerId,
      status: subscription.status,
      clientSecret,
    };
  }
);

/**
 * Creates a Stripe Customer Billing Portal session URL strictly for an authorized business OWNER/ADMIN.
 */
export const paymentsCreateCustomerPortalSession = onCall(
  CALLABLE_OPTIONS,
  async (request) => {
    verifyAuthenticated(request);
    const data = (request.data || {}) as {
      businessId?: string;
      returnUrl?: string;
    };

    const businessId = String(data.businessId || "").trim();
    if (!SAFE_ID_RE.test(businessId)) {
      invalidArgumentError("Se requiere businessId válido.");
    }

    await verifyBusinessMember(request, businessId, ["OWNER", "ADMIN"]);

    const bizSnap = await db.collection("businesses").doc(businessId).get();
    if (!bizSnap.exists) {
      notFoundError("Negocio no encontrado.");
    }

    const customerId = String(bizSnap.data()?.stripeCustomerId || "").trim();
    if (!customerId) {
      failedPreconditionError("Este negocio aún no tiene una cuenta de facturación activa en Stripe.");
    }

    const session = await stripe.billingPortal.sessions.create({
      customer: customerId,
      return_url: getSafeReturnUrl(data.returnUrl),
    });

    return {
      url: session.url,
    };
  }
);

/**
 * Creates a Stripe Invoice strictly for an authorized business OWNER/ADMIN using the business's own Stripe customer.
 */
export const paymentsCreateInvoice = onCall(
  CALLABLE_OPTIONS,
  async (request) => {
    const actor = verifyAuthenticated(request);
    const data = (request.data || {}) as {
      businessId?: string;
      items?: Array<{ description: string; amount: number; currency?: string; quantity?: number }>;
      autoAdvance?: boolean;
      daysUntilDue?: number;
    };

    const businessId = String(data.businessId || "").trim();
    const items = Array.isArray(data.items) ? data.items : [];

    if (!SAFE_ID_RE.test(businessId)) {
      invalidArgumentError("Se requiere businessId válido.");
    }
    if (items.length === 0 || items.length > 50) {
      invalidArgumentError("Se requiere entre 1 y 50 conceptos válidos para la factura.");
    }

    await verifyBusinessMember(request, businessId, ["OWNER", "ADMIN"]);

    const bizSnap = await db.collection("businesses").doc(businessId).get();
    if (!bizSnap.exists) {
      notFoundError("Negocio no encontrado.");
    }

    const customerId = String(bizSnap.data()?.stripeCustomerId || "").trim();
    if (!customerId) {
      failedPreconditionError("Este negocio no tiene un customerId de Stripe vinculado.");
    }

    // Validate all line items up front before creating any invoice object
    const sanitizedItems = items.map((item) => {
      const amount = Number(item.amount);
      const quantity = Math.floor(Number(item.quantity ?? 1));
      if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000) {
        invalidArgumentError("Cada concepto debe tener un monto positivo válido.");
      }
      if (!Number.isFinite(quantity) || quantity < 1 || quantity > 1000) {
        invalidArgumentError("La cantidad debe estar entre 1 y 1000.");
      }
      return {
        description: String(item.description || "Servicio MAAT").trim().slice(0, 200),
        unitAmountCents: Math.round(amount * 100),
        quantity,
        currency: String(item.currency || "mxn").toLowerCase(),
      };
    });

    const daysUntilDue =
      typeof data.daysUntilDue === "number" && data.daysUntilDue >= 1 && data.daysUntilDue <= 90
        ? Math.floor(data.daysUntilDue)
        : 7;

    // Default to send_invoice rather than silent charge_automatically
    const invoice = await stripe.invoices.create({
      customer: customerId,
      collection_method: "send_invoice",
      days_until_due: daysUntilDue,
      auto_advance: data.autoAdvance === true,
      metadata: {
        businessId,
        createdBy: actor.uid,
      },
    });

    for (const item of sanitizedItems) {
      await stripe.invoiceItems.create({
        customer: customerId,
        invoice: invoice.id,
        description: item.description,
        amount: item.unitAmountCents * item.quantity,
        currency: item.currency,
      });
    }

    const finalized =
      data.autoAdvance === true
        ? await stripe.invoices.finalizeInvoice(invoice.id)
        : invoice;

    return {
      invoiceId: finalized.id,
      status: finalized.status,
      hostedInvoiceUrl: finalized.hosted_invoice_url || null,
      invoicePdf: finalized.invoice_pdf || null,
      amountDue: (finalized.amount_due || 0) / 100,
      currency: finalized.currency,
    };
  }
);
