/**
 * Cliente de planes para la web. NO define limites: todo sale de GET /api/plan, que calcula con
 * @maat/plans en el servidor. Las validaciones de aqui solo sirven para avisar antes de intentar;
 * quien bloquea es el servidor (reglas de Firestore y Cloud Functions).
 */
import {
  createPlanView,
  type BillingInterval,
  type AddOns,
  type MeteredLimitKey,
  type PlanId,
  type PlanStatus,
  type PlanView,
} from '@maat/plans';
import { auth } from './firebase';
import { getCachedData, invalidateCache } from './cache';

/** Nombre legado en mayusculas que aun usan algunas pantallas. */
export type PlanType = 'TRIAL' | 'FREE' | 'STARTER' | 'PRO' | 'ENTERPRISE';

const PLAN_CACHE_MS = 60 * 1000;
const cacheKey = (businessId: string) => `plan_status_${businessId}`;

export class PlanApiError extends Error {
  constructor(public readonly status: number, message: string, public readonly code?: string) {
    super(message);
  }
}

async function authedFetch<T = Record<string, unknown>>(path: string, init: RequestInit = {}): Promise<T> {
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new PlanApiError(401, 'Inicia sesión para continuar.');
  const res = await fetch(path, {
    ...init,
    headers: { ...(init.headers || {}), Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new PlanApiError(res.status, body?.error || 'Ocurrió un error. Intenta de nuevo.', body?.code);
  return body as T;
}

export async function fetchPlanStatus(businessId: string, opts: { force?: boolean } = {}): Promise<PlanStatus> {
  if (opts.force) invalidateCache(cacheKey(businessId));
  return getCachedData(
    cacheKey(businessId),
    () => authedFetch<PlanStatus>(`/api/plan?businessId=${encodeURIComponent(businessId)}`),
    PLAN_CACHE_MS
  );
}

export function invalidatePlanStatus(businessId: string) {
  invalidateCache(cacheKey(businessId));
}

export async function getPlanView(businessId: string): Promise<PlanView> {
  return createPlanView(await fetchPlanStatus(businessId));
}

export const getActivePlan = async (businessId: string): Promise<PlanType> => {
  if (!businessId) return 'FREE';
  try {
    const status = await fetchPlanStatus(businessId);
    if (status.trial.active) return 'TRIAL';
    return status.planId.toUpperCase() as PlanType;
  } catch (err) {
    console.error('No se pudo leer el plan', err);
    return 'FREE';
  }
};

export type ResourceType = 'products' | 'services' | 'customers' | 'staff' | 'serviceOrders' | 'branches';

const RESOURCE_LIMIT: Record<ResourceType, MeteredLimitKey> = {
  products: 'catalogItems',
  services: 'catalogItems',
  customers: 'crmContacts',
  staff: 'users',
  serviceOrders: 'serviceOrdersPerMonth',
  branches: 'branches',
};

/** Aviso previo (no bloquea por si mismo). Si no se puede consultar, deja que el servidor decida. */
export const canCreate = async (businessId: string, resourceType: ResourceType): Promise<boolean> => {
  try {
    const view = createPlanView(await fetchPlanStatus(businessId, { force: true }));
    return view.check(RESOURCE_LIMIT[resourceType]).allowed;
  } catch (err) {
    console.error(`No se pudo validar el limite de ${resourceType}`, err);
    return true;
  }
};

/** Compatibilidad con el panel de IA: la cuota comercial es aiQueriesPerMonth. */
export const getPlanEntitlements = async (businessId: string) => {
  const status = await fetchPlanStatus(businessId);
  const aiQueries = status.limits.aiQueriesPerMonth;
  const monthly = aiQueries === -1 ? Infinity : aiQueries;
  return {
    plan: (status.trial.active ? 'TRIAL' : status.planId.toUpperCase()) as PlanType,
    limits: {
      monthlyAiReplies: monthly,
      monthlyCopilotRequests: monthly,
      aiQueriesUsed: status.usage.aiQueries,
      customInstructionsAllowed: status.planId === 'pro' || status.planId === 'enterprise',
    },
  };
};
export type PlanLimits = Awaited<ReturnType<typeof getPlanEntitlements>>['limits'];

// --- Acciones de cobro (solo dueno) ---------------------------------------------------------

export async function startCheckout(businessId: string, planId: Exclude<PlanId, 'free'>, interval: BillingInterval, addOns: AddOns = {}) {
  const { url } = await authedFetch<{ url: string }>('/api/billing/checkout', {
    method: 'POST',
    body: JSON.stringify({ businessId, planId, interval, addOns }),
  });
  return url as string;
}

export async function changeSubscription(businessId: string, planId: PlanId, opts: { interval?: BillingInterval; addOns?: AddOns } = {}) {
  const res = await authedFetch('/api/billing/subscription', {
    method: 'POST',
    body: JSON.stringify({ businessId, planId, ...opts }),
  });
  invalidatePlanStatus(businessId);
  return res as { ok: true; effective: 'now' | 'period_end'; effectiveAt?: string };
}

export async function openBillingPortal(businessId: string) {
  const { url } = await authedFetch<{ url: string }>('/api/billing/portal', { method: 'POST', body: JSON.stringify({ businessId }) });
  return url as string;
}

export async function startProTrial(businessId: string) {
  const res = await authedFetch('/api/billing/trial', { method: 'POST', body: JSON.stringify({ businessId }) });
  invalidatePlanStatus(businessId);
  return res as { ok: true; trialEndsAt: string; days: number };
}

export async function getPrices() {
  return getCachedData('billing_prices', () => authedFetch('/api/billing/prices'), 60 * 60 * 1000);
}

export async function createBranch(businessId: string, data: Record<string, unknown>) {
  const res = await authedFetch('/api/branches', { method: 'POST', body: JSON.stringify({ businessId, ...data }) });
  invalidatePlanStatus(businessId);
  return res as { ok: true; businessId: string };
}
