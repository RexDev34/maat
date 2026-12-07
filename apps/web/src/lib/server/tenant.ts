import type { DocumentData, Firestore, Transaction } from 'firebase-admin/firestore';
import { Timestamp } from 'firebase-admin/firestore';
import {
  NUMERIC_LIMIT_KEYS,
  PLAN_ENTITLEMENTS,
  getEffectiveLimits,
  normalizePlanId,
  usagePeriod,
  type AddOns,
  type Entitlements,
  type LimitOverrides,
  type PlanId,
} from '@maat/plans';
import { adminDb } from '@/lib/firebase-admin';
import type { VerifiedIdTokenPayload } from '@/lib/firebase-admin';
import { ApiError } from './http';

export interface TenantRef {
  tenantId: string;
  tenant: DocumentData;
}

export function db(): Firestore {
  if (!adminDb) throw new ApiError(503, 'Base de datos no disponible en el servidor.');
  return adminDb;
}

export function toDate(value: unknown): Date | null {
  if (!value) return null;
  if (value instanceof Date) return value;
  const v = value as { toDate?: () => Date };
  if (typeof v.toDate === 'function') return v.toDate();
  if (typeof value === 'string' || typeof value === 'number') {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

export function tenantIdOf(bid: string, data: DocumentData | undefined): string {
  const t = data?.tenantId;
  return typeof t === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(t) ? t : bid;
}

export function planIdOf(data: DocumentData | undefined): PlanId {
  return normalizePlanId(data?.planId ?? data?.plan);
}

export function computeLimits(data: DocumentData | undefined, planOverride?: PlanId, addOnsOverride?: AddOns): Entitlements {
  return getEffectiveLimits(
    planOverride ?? planIdOf(data),
    addOnsOverride ?? ((data?.addOns as AddOns | undefined) ?? null),
    (data?.limitOverrides as LimitOverrides | undefined) ?? null
  );
}

export function limitsOf(data: DocumentData | undefined): Entitlements {
  const stored = data?.effectiveLimits as Record<string, unknown> | undefined;
  const valid =
    stored && NUMERIC_LIMIT_KEYS.every((k) => typeof stored[k] === 'number' && (stored[k] as number) >= -1);
  return valid ? ({ ...PLAN_ENTITLEMENTS.free, ...stored } as Entitlements) : computeLimits(data);
}

export async function getTenant(bid: string, tx?: Transaction): Promise<TenantRef & { business: DocumentData }> {
  const ref = db().collection('businesses').doc(bid);
  const snap = tx ? await tx.get(ref) : await ref.get();
  if (!snap.exists) throw new ApiError(404, 'Negocio no encontrado.');
  const business = snap.data() ?? {};
  const tenantId = tenantIdOf(bid, business);
  if (tenantId === bid) return { tenantId, tenant: business, business };
  const rootRef = db().collection('businesses').doc(tenantId);
  const root = tx ? await tx.get(rootRef) : await rootRef.get();
  return { tenantId, tenant: root.data() ?? {}, business };
}

async function isSuperAdmin(user: VerifiedIdTokenPayload): Promise<boolean> {
  if (user.superAdmin === true || String(user.role || '').toUpperCase() === 'SUPER_ADMIN') return true;
  const snap = await db().collection('superAdmins').doc(user.uid).get();
  return snap.exists && snap.data()?.active !== false;
}

/** Solo el dueno del tenant (o el super-admin) administra plan, pagos y sucursales. */
export async function assertTenantOwner(user: VerifiedIdTokenPayload, bid: string): Promise<TenantRef> {
  const t = await getTenant(bid);
  if (t.tenant.ownerId === user.uid) return t;
  if (await isSuperAdmin(user)) return t;
  throw new ApiError(403, 'Solo el dueño del negocio puede administrar el plan.');
}

/** Cualquier miembro activo puede consultar el plan y el uso. */
export async function assertMember(
  user: VerifiedIdTokenPayload,
  bid: string
): Promise<TenantRef & { business: DocumentData; isOwner: boolean }> {
  const t = await getTenant(bid);
  const isOwner = t.tenant.ownerId === user.uid || t.business.ownerId === user.uid;
  if (isOwner) return { ...t, isOwner };
  const member = await db().collection('businessMembers').doc(`${bid}_${user.uid}`).get();
  if (member.exists && member.data()?.status === 'active') return { ...t, isOwner: false };
  if (await isSuperAdmin(user)) return { ...t, isOwner: false };
  throw new ApiError(403, 'No tienes acceso a este negocio.');
}

export const USAGE_KEYS = ['users', 'branches', 'activeDevices', 'catalogItems', 'crmContacts', 'serviceOrders', 'aiQueries', 'storageBytes'] as const;
export type UsageKey = (typeof USAGE_KEYS)[number];
export type UsageSnapshot = Record<UsageKey, number> & { periodKey: string; periodEnd: string };

/** Uso vigente del tenant: si el periodo ya cambio, los contadores mensuales valen 0. */
export async function readUsage(tenantId: string, tenant: DocumentData, now = new Date()): Promise<UsageSnapshot> {
  const snap = await db().collection('businesses').doc(tenantId).collection('usage').doc('current').get();
  const data = snap.data() ?? {};
  const start = toDate(tenant.currentPeriodStart);
  const end = toDate(tenant.currentPeriodEnd);
  const cycle = start && end && planIdOf(tenant) !== 'free' ? { start, end } : null;
  const period = usagePeriod(now, cycle);
  const rolled = data.periodKey !== period.key;
  const out = { periodKey: period.key, periodEnd: period.end.toISOString() } as UsageSnapshot;
  for (const k of USAGE_KEYS) {
    const raw = Number(data[k]);
    const value = Number.isFinite(raw) && raw > 0 ? raw : 0;
    out[k] = rolled && (k === 'serviceOrders' || k === 'aiQueries') ? 0 : value;
  }
  if (out.users < 1) out.users = 1;
  if (out.branches < 1) out.branches = 1;
  return out;
}

export function ts(date: Date | null | undefined): Timestamp | null {
  return date ? Timestamp.fromDate(date) : null;
}
