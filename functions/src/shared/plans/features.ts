// GENERADO desde packages/plans/src por scripts/sync-to-functions.mjs. NO EDITAR A MANO.
import { PLAN_ENTITLEMENTS, isPlanAtLeast, normalizePlanId, type PlanId } from './plans';

/**
 * Plan minimo de cada funcion (tabla "funciones_por_plan" de la especificacion).
 * Cada celda suma respecto al plan anterior: tener un plan implica tener todo lo inferior.
 *
 * Regla no negociable: registrar ventas y cobros NUNCA depende del plan.
 */
export const FEATURE_MIN_PLAN = Object.freeze({
  // POS
  'pos.quickSale': 'free',
  'pos.paymentMethods': 'free',
  'pos.digitalTicket': 'free',
  'pos.offline': 'free',
  'pos.cashCut': 'starter',
  'pos.discounts': 'starter',
  'pos.printedTicket': 'starter',
  'pos.barcodeScanner': 'starter',
  'pos.multiRegister': 'pro',
  'pos.returns': 'pro',
  'pos.tips': 'pro',
  'pos.layaway': 'pro',
  'pos.branchPriceLists': 'enterprise',
  'pos.priceRules': 'enterprise',
  // Inventario
  'inventory.stock': 'free',
  'inventory.lowStockAlert': 'free',
  'inventory.variants': 'starter',
  'inventory.units': 'starter',
  'inventory.entries': 'starter',
  'inventory.suppliers': 'starter',
  'inventory.purchases': 'pro',
  'inventory.transfers': 'pro',
  'inventory.kardex': 'pro',
  'inventory.physicalCounts': 'pro',
  'inventory.lots': 'enterprise',
  'inventory.serialNumbers': 'enterprise',
  'inventory.multiWarehouse': 'enterprise',
  // Ordenes de servicio
  'serviceOrders.basic': 'free',
  'serviceOrders.customerNotice': 'free',
  'serviceOrders.checklist': 'starter',
  'serviceOrders.photos': 'starter',
  'serviceOrders.signature': 'starter',
  'serviceOrders.technicians': 'pro',
  'serviceOrders.warranties': 'pro',
  'serviceOrders.linkedParts': 'pro',
  'serviceOrders.customWorkflows': 'enterprise',
  // CRM y fiado
  'crm.credit': 'free',
  'crm.history': 'free',
  'crm.whatsappReminders': 'starter',
  'crm.segments': 'pro',
  'crm.loyalty': 'pro',
  'crm.campaigns': 'pro',
  'crm.multiBranch': 'enterprise',
  // Gastos y finanzas
  'finance.expenses': 'free',
  'finance.recurringExpenses': 'starter',
  'finance.cashFlow': 'starter',
  'finance.profitByProduct': 'pro',
  'finance.costCenters': 'enterprise',
  // Dashboard KPI
  'dashboard.daySummary': 'free',
  'dashboard.standard': 'starter',
  'dashboard.full': 'pro',
  'dashboard.branchComparison': 'pro',
  'dashboard.custom': 'enterprise',
  // Marketplace
  'marketplace.basicProfile': 'free',
  'marketplace.catalogLink': 'free',
  'marketplace.onlineOrders': 'starter',
  'marketplace.reviews': 'starter',
  'marketplace.featured': 'pro',
  'marketplace.promotions': 'pro',
  'marketplace.brandPage': 'enterprise',
  // IA de decisiones
  'ai.basicTips': 'free',
  'ai.purchaseSuggestions': 'starter',
  'ai.priceSuggestions': 'starter',
  'ai.forecasts': 'pro',
  'ai.alerts': 'pro',
  'ai.branchModels': 'enterprise',
  // Logros / trofeos
  'rewards.basicBadges': 'free',
  'rewards.publicTrophies': 'starter',
  'rewards.cityRanking': 'pro',
  'rewards.branchAchievements': 'enterprise',
  // Marca
  'branding.logoOnTickets': 'enterprise',
  // Roles y permisos
  'roles.cashier': 'starter',
  'roles.custom': 'pro',
  'audit.log': 'enterprise',
  // Exportacion
  'export.csv': 'starter',
  'export.xlsx': 'pro',
  'export.api': 'enterprise',
  'export.scheduled': 'enterprise',
  // Plataforma
  'web.access': 'starter',
  // Soporte
  'support.helpCenter': 'free',
  'support.chat': 'starter',
  'support.priority': 'pro',
  'support.dedicated': 'enterprise',
} as const satisfies Record<string, PlanId>);

export type FeatureKey = keyof typeof FEATURE_MIN_PLAN;

export function isFeatureKey(value: unknown): value is FeatureKey {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(FEATURE_MIN_PLAN, value);
}

export function minimumPlanForFeature(feature: FeatureKey): PlanId {
  return FEATURE_MIN_PLAN[feature];
}

export function hasFeature(planId: PlanId, feature: FeatureKey): boolean {
  if (!isFeatureKey(feature)) return false;
  return isPlanAtLeast(normalizePlanId(planId), FEATURE_MIN_PLAN[feature]);
}

/**
 * Entitlements del modulo de Recompensas derivados del plan (claves del skill maat-rewards-context).
 * Cupos de badges: decision de implementacion documentada en docs/planes/decisiones.md.
 */
export interface RewardsEntitlements {
  rewards_palette_tier: PlanId;
  rewards_featured_badges: number;
  rewards_ticket_badges: number;
  rewards_ranking_trophy: boolean;
  rewards_share_unbranded: boolean;
}

const REWARDS_BADGE_QUOTAS: Readonly<Record<PlanId, { featured: number; ticket: number }>> = Object.freeze({
  free: { featured: 3, ticket: 0 },
  starter: { featured: 5, ticket: 1 },
  pro: { featured: 8, ticket: 3 },
  enterprise: { featured: 12, ticket: 3 },
});

export function getRewardsEntitlements(planId: PlanId): RewardsEntitlements {
  const plan = normalizePlanId(planId);
  const quotas = REWARDS_BADGE_QUOTAS[plan];
  return {
    rewards_palette_tier: plan,
    rewards_featured_badges: quotas.featured,
    rewards_ticket_badges: quotas.ticket,
    rewards_ranking_trophy: hasFeature(plan, 'rewards.cityRanking'),
    rewards_share_unbranded: !PLAN_ENTITLEMENTS[plan].brandingWatermark,
  };
}
