// GENERADO desde packages/plans/src por scripts/sync-to-functions.mjs. NO EDITAR A MANO.
import { minimumPlanForFeature, type FeatureKey } from './features';
import { isUnlimited, minimumPlanForLimit } from './limits';
import { PLAN_ENTITLEMENTS, PLAN_NAMES, type NumericLimitKey, type PlanId } from './plans';

/** Etiquetas de negocio en espanol de Mexico para cada limite. */
export const LIMIT_LABELS: Readonly<Record<NumericLimitKey, string>> = Object.freeze({
  users: 'usuarios',
  branches: 'establecimientos',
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

/** Forma singular de cada etiqueta (para "1 establecimiento", "1 usuario"). */
export const LIMIT_LABELS_SINGULAR: Readonly<Record<NumericLimitKey, string>> = Object.freeze({
  users: 'usuario',
  branches: 'establecimiento',
  activeDevices: 'caja abierta',
  catalogItems: 'producto',
  photosPerItem: 'foto por producto',
  serviceOrdersPerMonth: 'orden de servicio del mes',
  crmContacts: 'cliente',
  reportHistoryDays: 'día de historial',
  aiQueriesPerMonth: 'consulta de IA del mes',
  storageMB: 'MB de almacenamiento',
  palettes: 'paleta',
});

const fmt = new Intl.NumberFormat('es-MX');

/** "1 establecimiento", "3 establecimientos" (no se usa para ilimitados). */
export function countLabel(key: NumericLimitKey, n: number): string {
  return `${fmt.format(n)} ${n === 1 ? LIMIT_LABELS_SINGULAR[key] : LIMIT_LABELS[key]}`;
}

export function limitReachedMessage(key: NumericLimitKey, planId: PlanId, limit: number): string {
  const label = LIMIT_LABELS[key];
  if (isUnlimited(limit)) return `Tu plan ${PLAN_NAMES[planId]} no tiene límite de ${label}.`;
  const next = minimumPlanForLimit(key, limit + 1, planId);
  const base = `Llegaste al límite de ${countLabel(key, limit)} de tu plan ${PLAN_NAMES[planId]}.`;
  if (!next) return `${base} Contacta a tu ejecutivo para ampliarlo.`;
  return `${base} Mejora a ${PLAN_NAMES[next]} para agregar más.`;
}

export function limitWarningMessage(key: NumericLimitKey, used: number, limit: number): string {
  const pct = limit > 0 ? Math.floor((used / limit) * 100) : 100;
  return `Llevas ${fmt.format(used)} de ${countLabel(key, limit)} de tu plan (${pct}%).`;
}

export function featureLockedMessage(feature: FeatureKey): string {
  return `Disponible desde ${PLAN_NAMES[minimumPlanForFeature(feature)]}.`;
}

/**
 * Resumen de cada plan para la landing y comparativas, generado desde la tabla de limites
 * (nunca se escribe a mano para que no contradiga lo que el servidor aplica).
 */
export function planHighlights(planId: PlanId): string[] {
  const e = PLAN_ENTITLEMENTS[planId];
  const n = (key: NumericLimitKey, unlimitedText: string) =>
    isUnlimited(e[key]) ? unlimitedText : countLabel(key, e[key]);
  const lines = [
    n('branches', 'Establecimientos ilimitados'),
    n('users', 'Usuarios ilimitados'),
    isUnlimited(e.catalogItems) ? 'Productos ilimitados' : `Hasta ${countLabel('catalogItems', e.catalogItems)}`,
    isUnlimited(e.serviceOrdersPerMonth)
      ? 'Órdenes de servicio ilimitadas'
      : `${countLabel('serviceOrdersPerMonth', e.serviceOrdersPerMonth).replace(' del mes', '')} al mes`,
    isUnlimited(e.crmContacts) ? 'Clientes ilimitados' : `Hasta ${countLabel('crmContacts', e.crmContacts)}`,
    `${fmt.format(e.aiQueriesPerMonth)} consultas de IA al mes`,
    e.web ? 'App móvil y panel web' : 'Solo app móvil (POS, sin internet y fiado)',
  ];
  return lines;
}
