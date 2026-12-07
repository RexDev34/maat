import { db } from "../shared/firestore";
import {
  NUMERIC_LIMIT_KEYS,
  PLAN_ENTITLEMENTS,
  getEffectiveLimits,
  normalizePlanId,
  type AddOns,
  type Entitlements,
  type LimitOverrides,
  type PlanId,
} from "../shared/plans";

export type DocData = Record<string, unknown>;

export const businessRef = (bid: string) => db.collection("businesses").doc(bid);
export const usageRef = (tenantId: string) =>
  db.collection("businesses").doc(tenantId).collection("usage").doc("current");

/** Campos de plan que solo escribe el servidor (reglas y pruebas los usan como lista cerrada). */
export const SERVER_PLAN_FIELDS = [
  "plan",
  "planId",
  "subscriptionStatus",
  "trialEndsAt",
  "currentPeriodStart",
  "currentPeriodEnd",
  "graceEndsAt",
  "paymentFailedAt",
  "stripeCustomerId",
  "stripeSubscriptionId",
  "addOns",
  "effectiveLimits",
  "limitOverrides",
  "tenantId",
  "isMainBranch",
  "overLimit",
  "storageBlocked",
] as const;

/** Campos que el tenant principal replica en cada sucursal. */
export const MIRRORED_PLAN_FIELDS = [
  "plan",
  "planId",
  "subscriptionStatus",
  "trialEndsAt",
  "currentPeriodEnd",
  "graceEndsAt",
  "effectiveLimits",
  "storageBlocked",
] as const;

export function tenantIdOf(bid: string, data: DocData | undefined): string {
  const t = data?.tenantId;
  return typeof t === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(t) ? t : bid;
}

/**
 * true cuando el negocio ya esta bajo el sistema de planes (lo creo el servidor o paso la migracion).
 * Los negocios heredados no se limitan hasta migrarlos (las reglas hacen lo mismo).
 */
export function isPlanManaged(data: DocData | undefined): boolean {
  return Boolean(data?.effectiveLimits && typeof data.effectiveLimits === "object");
}

export function isRootBusiness(bid: string, data: DocData | undefined): boolean {
  return tenantIdOf(bid, data) === bid;
}

function isValidEntitlements(value: unknown): value is Entitlements {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return NUMERIC_LIMIT_KEYS.every((k) => typeof v[k] === "number" && Number.isInteger(v[k]) && (v[k] as number) >= -1);
}

/** Plan normalizado (acepta el campo legado `plan` en mayusculas). */
export function planIdOf(data: DocData | undefined): PlanId {
  return normalizePlanId(data?.planId ?? data?.plan);
}

/** Limites efectivos calculados desde los insumos (no confia en `effectiveLimits` guardado). */
export function computeLimits(data: DocData | undefined): Entitlements {
  return getEffectiveLimits(
    planIdOf(data),
    (data?.addOns as AddOns | undefined) ?? null,
    (data?.limitOverrides as LimitOverrides | undefined) ?? null
  );
}

/** Limites a usar en validaciones: los guardados si son validos, si no los calculados. */
export function limitsOf(data: DocData | undefined): Entitlements {
  const stored = data?.effectiveLimits;
  if (isValidEntitlements(stored)) return { ...PLAN_ENTITLEMENTS.free, ...stored };
  return computeLimits(data);
}

export function toDate(value: unknown): Date | null {
  if (!value) return null;
  if (value instanceof Date) return value;
  const v = value as { toDate?: () => Date };
  if (typeof v.toDate === "function") return v.toDate();
  if (typeof value === "string" || typeof value === "number") {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

export async function loadTenant(bid: string): Promise<{ tenantId: string; data: DocData }> {
  const snap = await businessRef(bid).get();
  const data = (snap.data() ?? {}) as DocData;
  const tenantId = tenantIdOf(bid, data);
  if (tenantId === bid) return { tenantId, data };
  const rootSnap = await businessRef(tenantId).get();
  return { tenantId, data: (rootSnap.data() ?? {}) as DocData };
}

/** Ids de todas las sucursales del tenant (incluye el principal). */
export async function branchIdsOf(tenantId: string): Promise<string[]> {
  const snap = await db.collection("businesses").where("tenantId", "==", tenantId).get();
  const ids = new Set<string>([tenantId, ...snap.docs.map((d) => d.id)]);
  return [...ids];
}

/**
 * Serializacion estable (claves ordenadas). Firestore devuelve los mapas con otro orden de claves
 * que el objeto escrito; comparar con JSON.stringify directo hace creer que algo cambio y provoca
 * escrituras -> triggers en bucle.
 */
export function stableStringify(value: unknown): string {
  if (value === undefined) return "null";
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  const v = value as { toMillis?: () => number };
  if (typeof v.toMillis === "function") return `{"__ts":${v.toMillis()}}`;
  if (value instanceof Date) return `{"__ts":${value.getTime()}}`;
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  const obj = value as Record<string, unknown>;
  return `{${Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`)
    .join(",")}}`;
}

export function sameValue(a: unknown, b: unknown): boolean {
  return stableStringify(a) === stableStringify(b);
}

/** Lo que hay que corregir en el negocio principal; vacio si ya esta al dia (evita bucles). */
export function rootPlanPatch(bid: string, after: DocData): DocData {
  const planId = planIdOf(after);
  const limits = computeLimits(after);
  const patch: DocData = {};
  if (after.tenantId !== bid) patch.tenantId = bid;
  if (after.isMainBranch !== true) patch.isMainBranch = true;
  if (after.planId !== planId) patch.planId = planId;
  if (after.plan !== planId.toUpperCase()) patch.plan = planId.toUpperCase();
  if (!after.subscriptionStatus) patch.subscriptionStatus = "free";
  if (!sameValue(after.effectiveLimits, limits)) patch.effectiveLimits = limits;
  return patch;
}
