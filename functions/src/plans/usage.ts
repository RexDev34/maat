import type { DocumentReference, Transaction } from "firebase-admin/firestore";
import { db, Timestamp } from "../shared/firestore";
import { resourceExhaustedError } from "../shared/errors";
import {
  evaluateLimit,
  limitReachedMessage,
  usagePeriod,
  type NumericLimitKey,
} from "../shared/plans";
import { businessRef, isPlanManaged, limitsOf, planIdOf, tenantIdOf, toDate, usageRef, type DocData } from "./tenant";

/** Contadores del documento businesses/{tenantId}/usage/current. */
export const USAGE_COUNTERS = {
  users: "users",
  branches: "branches",
  activeDevices: "activeDevices",
  catalogItems: "catalogItems",
  crmContacts: "crmContacts",
  serviceOrders: "serviceOrdersPerMonth",
  aiQueries: "aiQueriesPerMonth",
} as const satisfies Record<string, NumericLimitKey>;

export type UsageCounter = keyof typeof USAGE_COUNTERS;
const PERIODIC: readonly UsageCounter[] = ["serviceOrders", "aiQueries"];

export function billingCycleOf(tenant: DocData): { start: Date; end: Date } | null {
  const start = toDate(tenant.currentPeriodStart);
  const end = toDate(tenant.currentPeriodEnd);
  if (!start || !end || planIdOf(tenant) === "free") return null;
  return { start, end };
}

/**
 * Devuelve los contadores vigentes; si el periodo cambio, los mensuales arrancan en 0.
 * `patch` contiene lo que hay que escribir para dejar el periodo al dia.
 */
export function currentUsage(
  usage: DocData,
  tenant: DocData,
  now: Date
): { counters: Record<UsageCounter, number>; patch: DocData } {
  const period = usagePeriod(now, billingCycleOf(tenant));
  const rolled = usage.periodKey !== period.key;
  const counters = {} as Record<UsageCounter, number>;
  for (const c of Object.keys(USAGE_COUNTERS) as UsageCounter[]) {
    const raw = usage[c];
    const value = typeof raw === "number" && Number.isFinite(raw) && raw > 0 ? raw : 0;
    counters[c] = rolled && PERIODIC.includes(c) ? 0 : value;
  }
  const patch: DocData = rolled
    ? {
        periodKey: period.key,
        periodStart: Timestamp.fromDate(period.start),
        periodEnd: Timestamp.fromDate(period.end),
        serviceOrders: 0,
        aiQueries: 0,
      }
    : {};
  return { counters, patch };
}

async function readTenantInTx(tx: Transaction, bid: string): Promise<{ tenantId: string; tenant: DocData }> {
  const snap = await tx.get(businessRef(bid));
  const data = (snap.data() ?? {}) as DocData;
  const tenantId = tenantIdOf(bid, data);
  if (tenantId === bid) return { tenantId, tenant: data };
  const root = await tx.get(businessRef(tenantId));
  return { tenantId, tenant: (root.data() ?? {}) as DocData };
}

export interface AdjustResult {
  tenantId: string;
  value: number;
  limit: number;
  /** true si tras el ajuste el uso supera el limite (carrera entre dos creaciones). */
  exceeded: boolean;
}

/**
 * Suma `delta` a un contador de uso del tenant dentro de una transaccion. Lo usan los triggers
 * despues de que el registro ya se creo (las reglas bloquean el caso normal; esto cubre carreras).
 */
export async function adjustUsage(bid: string, counter: UsageCounter, delta: number, now = new Date()): Promise<AdjustResult> {
  return db.runTransaction(async (tx) => {
    const { tenantId, tenant } = await readTenantInTx(tx, bid);
    const ref = usageRef(tenantId);
    const usageSnap = await tx.get(ref);
    const { counters, patch } = currentUsage((usageSnap.data() ?? {}) as DocData, tenant, now);
    const value = Math.max(0, counters[counter] + delta);
    const limit = limitsOf(tenant)[USAGE_COUNTERS[counter]];
    tx.set(ref, { ...patch, [counter]: value, tenantId, updatedAt: Timestamp.fromDate(now) }, { merge: true });
    return { tenantId, value, limit, exceeded: delta > 0 && isPlanManaged(tenant) && limit !== -1 && value > limit };
  });
}

/**
 * Consume cuota ANTES de crear algo en el servidor (p. ej. una consulta de IA).
 * Lanza resource-exhausted con mensaje en espanol si no hay cupo.
 */
export async function consumeQuota(bid: string, counter: UsageCounter, units = 1, now = new Date()): Promise<AdjustResult> {
  const result = await db.runTransaction(async (tx) => {
    const { tenantId, tenant } = await readTenantInTx(tx, bid);
    const ref = usageRef(tenantId);
    const usageSnap = await tx.get(ref);
    const { counters, patch } = currentUsage((usageSnap.data() ?? {}) as DocData, tenant, now);
    const key = USAGE_COUNTERS[counter];
    const limit = limitsOf(tenant)[key];
    const evaluation = evaluateLimit(limit, counters[counter], units);
    if (!evaluation.allowed && isPlanManaged(tenant)) {
      return { blocked: true as const, tenantId, limit, planId: planIdOf(tenant), value: counters[counter] };
    }
    const value = counters[counter] + units;
    tx.set(ref, { ...patch, [counter]: value, tenantId, updatedAt: Timestamp.fromDate(now) }, { merge: true });
    return { blocked: false as const, tenantId, limit, value };
  });
  if (result.blocked) {
    resourceExhaustedError(limitReachedMessage(USAGE_COUNTERS[counter], result.planId, result.limit), {
      code: "PLAN_LIMIT_REACHED",
      limitKey: USAGE_COUNTERS[counter],
      limit: result.limit,
      used: result.value,
    });
  }
  return { tenantId: result.tenantId, value: result.value, limit: result.limit, exceeded: false };
}

/** Marca un registro recien creado como excedente (solo lectura) sin borrarlo. */
export async function markOverLimit(ref: DocumentReference, reason: NumericLimitKey): Promise<void> {
  await ref.set({ overLimit: true, overLimitReason: reason, overLimitAt: Timestamp.now() }, { merge: true });
}
