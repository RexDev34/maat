// GENERADO desde packages/plans/src por scripts/sync-to-functions.mjs. NO EDITAR A MANO.
import { minimumPlanForFeature, type FeatureKey } from './features';
import { isUnlimited, minimumPlanForLimit } from './limits';
import { PLAN_NAMES, type NumericLimitKey, type PlanId } from './plans';

/** Etiquetas de negocio en espanol de Mexico para cada limite. */
export const LIMIT_LABELS: Readonly<Record<NumericLimitKey, string>> = Object.freeze({
  users: 'usuarios',
  branches: 'sucursales',
  activeDevices: 'cajas abiertas',
  catalogItems: 'productos',
  photosPerItem: 'fotos por producto',
  serviceOrdersPerMonth: 'órdenes de servicio del mes',
  crmContacts: 'clientes',
  reportHistoryDays: 'días de historial',
  aiQueriesPerMonth: 'consultas de IA del mes',
  storageMB: 'MB de almacenamiento',
  palettes: 'paletas',
});

const fmt = new Intl.NumberFormat('es-MX');

export function limitReachedMessage(key: NumericLimitKey, planId: PlanId, limit: number): string {
  const label = LIMIT_LABELS[key];
  if (isUnlimited(limit)) return `Tu plan ${PLAN_NAMES[planId]} no tiene límite de ${label}.`;
  const next = minimumPlanForLimit(key, limit + 1, planId);
  const base = `Llegaste al límite de ${fmt.format(limit)} ${label} de tu plan ${PLAN_NAMES[planId]}.`;
  if (!next) return `${base} Contacta a tu ejecutivo para ampliarlo.`;
  return `${base} Mejora a ${PLAN_NAMES[next]} para agregar más.`;
}

export function limitWarningMessage(key: NumericLimitKey, used: number, limit: number): string {
  const pct = limit > 0 ? Math.floor((used / limit) * 100) : 100;
  return `Llevas ${fmt.format(used)} de ${fmt.format(limit)} ${LIMIT_LABELS[key]} de tu plan (${pct}%).`;
}

export function featureLockedMessage(feature: FeatureKey): string {
  return `Disponible desde ${PLAN_NAMES[minimumPlanForFeature(feature)]}.`;
}
