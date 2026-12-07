// GENERADO desde packages/plans/src por scripts/sync-to-functions.mjs. NO EDITAR A MANO.
import { hasFeature, minimumPlanForFeature, type FeatureKey } from './features';
import { evaluateLimit, isUnlimited, minimumPlanForLimit, type AddOns, type LimitEvaluation } from './limits';
import { limitReachedMessage, limitWarningMessage, featureLockedMessage } from './messages';
import { PLAN_ENTITLEMENTS, PLAN_NAMES, type Entitlements, type NumericLimitKey, type PlanId } from './plans';
import type { SubscriptionStatus } from './subscription';

/** Contrato de GET /api/plan (lo consumen usePlan en web y movil). */
export interface PlanStatus {
  businessId: string;
  tenantId: string;
  isMainBranch: boolean;
  branchOverLimit: boolean;
  planId: PlanId;
  planName: string;
  subscriptionStatus: SubscriptionStatus;
  limits: Entitlements;
  addOns: AddOns;
  usage: {
    users: number;
    branches: number;
    activeDevices: number;
    catalogItems: number;
    crmContacts: number;
    serviceOrders: number;
    aiQueries: number;
    storageBytes: number;
    periodKey: string;
    periodEnd: string;
  };
  storageBlocked: boolean;
  trial: { active: boolean; endsAt: string | null; daysRemaining: number; canStart: boolean };
  billing: {
    isOwner: boolean;
    hasCustomer: boolean;
    hasSubscription: boolean;
    interval: 'monthly' | 'annual' | null;
    currentPeriodEnd: string | null;
    cancelAtPeriodEnd: boolean;
    pendingPlanId: PlanId | null;
    pendingChangeAt: string | null;
    graceEndsAt: string | null;
  };
}

/** Limites con contador de uso (los demas son por registro, p. ej. fotos por producto). */
export const METERED_LIMITS = [
  'users',
  'branches',
  'activeDevices',
  'catalogItems',
  'crmContacts',
  'serviceOrdersPerMonth',
  'aiQueriesPerMonth',
  'storageMB',
] as const;
export type MeteredLimitKey = (typeof METERED_LIMITS)[number];

export function usedFor(status: Pick<PlanStatus, 'usage'>, key: MeteredLimitKey): number {
  const u = status.usage;
  switch (key) {
    case 'serviceOrdersPerMonth':
      return u.serviceOrders;
    case 'aiQueriesPerMonth':
      return u.aiQueries;
    case 'storageMB':
      return Math.ceil((u.storageBytes || 0) / (1024 * 1024));
    default:
      return u[key];
  }
}

export interface LimitState extends LimitEvaluation {
  key: MeteredLimitKey;
  limit: number;
  used: number;
  unlimited: boolean;
  /** Mensaje listo para mostrar (aviso al 80%, bloqueo al 100%) o null si todo bien. */
  message: string | null;
  /** Plan minimo que permitiria una unidad mas (null si ya es el maximo). */
  upgradeTo: PlanId | null;
}

export interface PlanView {
  status: PlanStatus;
  planId: PlanId;
  planName: string;
  can(feature: FeatureKey): boolean;
  remaining(key: MeteredLimitKey): number;
  limitState(key: MeteredLimitKey): LimitState;
  /** Valida crear `units` registros. Solo informativo: el servidor es quien bloquea. */
  check(key: MeteredLimitKey, units?: number): LimitState;
  featureMessage(feature: FeatureKey): string | null;
  minimumPlanFor(feature: FeatureKey): PlanId;
  warnings(): LimitState[];
}

export function createPlanView(status: PlanStatus): PlanView {
  const limits: Entitlements = { ...PLAN_ENTITLEMENTS.free, ...status.limits };
  const state = (key: MeteredLimitKey, units = 1): LimitState => {
    const limit = limits[key as NumericLimitKey];
    const used = usedFor(status, key);
    const evaluation = evaluateLimit(limit, used, units);
    const message =
      evaluation.status === 'blocked' || !evaluation.allowed
        ? limitReachedMessage(key, status.planId, limit)
        : evaluation.status === 'warning'
          ? limitWarningMessage(key, used, limit)
          : null;
    return {
      ...evaluation,
      key,
      limit,
      used,
      unlimited: isUnlimited(limit),
      message,
      upgradeTo: minimumPlanForLimit(key, used + units, status.planId),
    };
  };
  return {
    status,
    planId: status.planId,
    planName: PLAN_NAMES[status.planId],
    can: (feature) => hasFeature(status.planId, feature),
    remaining: (key) => state(key).remaining,
    limitState: (key) => state(key, 0),
    check: (key, units = 1) => state(key, units),
    featureMessage: (feature) => (hasFeature(status.planId, feature) ? null : featureLockedMessage(feature)),
    minimumPlanFor: (feature) => minimumPlanForFeature(feature),
    // Limites de una sola unidad (el dueno, la sucursal principal, una caja) no generan aviso
    // permanente: se informan al intentar crear el registro que excede.
    warnings: () =>
      METERED_LIMITS.map((k) => state(k, 0)).filter((s) => s.status !== 'ok' && s.limit > 1),
  };
}
