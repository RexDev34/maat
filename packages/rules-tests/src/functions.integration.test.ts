/**
 * Integracion de la logica de planes de Cloud Functions contra el emulador de Firestore.
 * Requiere `pnpm --filter functions build` (usa functions/lib) y se ejecuta dentro de
 * `firebase emulators:exec` (FIRESTORE_EMULATOR_HOST definido).
 */
import path from 'node:path';
import { createRequire } from 'node:module';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const LIB = path.resolve(__dirname, '../../../functions/lib');

process.env.GCLOUD_PROJECT ||= 'demo-maat';

type Fs = import('firebase-admin/firestore').Firestore;
let db: Fs;
let Timestamp: typeof import('firebase-admin/firestore').Timestamp;
let usage: typeof import('../../../functions/src/plans/usage');
let overLimit: typeof import('../../../functions/src/plans/overLimit');
let maintenance: typeof import('../../../functions/src/plans/maintenance');
let migration: typeof import('../../../functions/src/plans/migration');
let plans: typeof import('../../../functions/src/shared/plans');
let tenantMod: typeof import('../../../functions/src/plans/tenant');

const DAY = 86400000;

async function clear() {
  const res = await fetch(
    `http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${process.env.GCLOUD_PROJECT}/databases/(default)/documents`,
    { method: 'DELETE' }
  );
  if (!res.ok) throw new Error(`No se pudo limpiar el emulador: ${res.status}`);
}

async function tenant(id: string, planId: string, extra: Record<string, unknown> = {}) {
  await db.doc(`businesses/${id}`).set({
    name: id,
    ownerId: `owner_${id}`,
    tenantId: id,
    isMainBranch: true,
    planId,
    plan: planId.toUpperCase(),
    subscriptionStatus: planId === 'free' ? 'free' : 'active',
    effectiveLimits: plans.getEffectiveLimits(planId as never),
    ...extra,
  });
}

beforeAll(() => {
  if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Corre estas pruebas con firebase emulators:exec');
  ({ Timestamp } = createRequire(path.join(LIB, 'index.js'))('firebase-admin/firestore'));
  db = require(path.join(LIB, 'shared/firestore.js')).db;
  usage = require(path.join(LIB, 'plans/usage.js'));
  overLimit = require(path.join(LIB, 'plans/overLimit.js'));
  maintenance = require(path.join(LIB, 'plans/maintenance.js'));
  migration = require(path.join(LIB, 'plans/migration.js'));
  plans = require(path.join(LIB, 'shared/plans/index.js'));
  tenantMod = require(path.join(LIB, 'plans/tenant.js'));
});

beforeEach(clear);
afterAll(clear);

describe('trigger de plan sin bucles', () => {
  it('un negocio al dia leido de Firestore no genera parche (orden de claves distinto)', async () => {
    for (const planId of ['free', 'starter', 'pro', 'enterprise']) {
      await tenant(`loop_${planId}`, planId, { addOns: planId === 'pro' ? { extraUser: 2 } : {} });
      const ref = db.doc(`businesses/loop_${planId}`);
      if (planId === 'pro') await ref.set({ effectiveLimits: plans.getEffectiveLimits('pro', { extraUser: 2 }) }, { merge: true });
      const data = (await ref.get()).data()!;
      expect(tenantMod.rootPlanPatch(`loop_${planId}`, data)).toEqual({});
    }
  });

  it('si cambian los limites si genera parche', async () => {
    await tenant('loop_x', 'starter', { effectiveLimits: plans.getEffectiveLimits('free') });
    const data = (await db.doc('businesses/loop_x').get()).data()!;
    expect(Object.keys(tenantMod.rootPlanPatch('loop_x', data))).toEqual(['effectiveLimits']);
  });
});

describe('cuota de IA (aiQueriesPerMonth)', () => {
  it('Free permite 10 consultas y rechaza la 11', async () => {
    await tenant('t1', 'free');
    for (let i = 0; i < 10; i++) await usage.consumeQuota('t1', 'aiQueries');
    await expect(usage.consumeQuota('t1', 'aiQueries')).rejects.toMatchObject({ code: 'resource-exhausted' });
    expect((await db.doc('businesses/t1/usage/current').get()).data()?.aiQueries).toBe(10);
  });

  it('una sucursal consume la cuota del tenant principal', async () => {
    await tenant('t2', 'starter');
    await db.doc('businesses/b2').set({ ownerId: 'owner_t2', tenantId: 't2', isMainBranch: false });
    await usage.consumeQuota('b2', 'aiQueries', 3);
    expect((await db.doc('businesses/t2/usage/current').get()).data()?.aiQueries).toBe(3);
  });

  it('al cambiar de periodo el contador mensual vuelve a 0', async () => {
    await tenant('t3', 'free');
    await db.doc('businesses/t3/usage/current').set({ aiQueries: 10, serviceOrders: 20, periodKey: 'm-2020-01', catalogItems: 7 });
    await usage.consumeQuota('t3', 'aiQueries');
    const data = (await db.doc('businesses/t3/usage/current').get()).data();
    expect(data?.aiQueries).toBe(1);
    expect(data?.serviceOrders).toBe(0);
    expect(data?.catalogItems).toBe(7);
  });
});

describe('carreras: el registro que rebasa queda overLimit', () => {
  it('adjustUsage reporta exceso', async () => {
    await tenant('t4', 'free');
    await db.doc('businesses/t4/usage/current').set({ catalogItems: 100 });
    const res = await usage.adjustUsage('t4', 'catalogItems', 1);
    expect(res).toMatchObject({ exceeded: true, value: 101, limit: 100 });
  });
});

describe('bajar de plan: overLimit sin borrar', () => {
  it('marca los productos y clientes mas recientes; el dueno nunca', async () => {
    await tenant('t5', 'free', { ownerId: 'dueno5' });
    const batch = db.batch();
    for (let i = 0; i < 103; i++) {
      batch.set(db.doc(`businesses/t5/products/p${String(i).padStart(3, '0')}`), { name: `P${i}`, createdAt: new Date(2026, 0, 1, 0, i) });
    }
    batch.set(db.doc('businessMembers/t5_dueno5'), { businessId: 't5', userId: 'dueno5', role: 'OWNER', status: 'active', createdAt: new Date(2026, 0, 1) });
    batch.set(db.doc('businessMembers/t5_caja'), { businessId: 't5', userId: 'caja', role: 'CASHIER', status: 'active', createdAt: new Date(2026, 1, 1) });
    await batch.commit();

    const changed = await overLimit.reconcileOverLimit('t5');
    expect(changed).toMatchObject({ catalogItems: 3, users: 1 });

    const products = await db.collection('businesses/t5/products').get();
    expect(products.size).toBe(103);
    const over = products.docs.filter((d) => d.data().overLimit === true).map((d) => d.id).sort();
    expect(over).toEqual(['p100', 'p101', 'p102']);
    expect((await db.doc('businessMembers/t5_dueno5').get()).data()?.overLimit).toBeUndefined();
    expect((await db.doc('businessMembers/t5_caja').get()).data()?.overLimit).toBe(true);
    expect((await db.doc('businesses/t5/usage/current').get()).data()).toMatchObject({ catalogItems: 103, users: 2 });
  });

  it('al subir de plan se quita la marca', async () => {
    await tenant('t6', 'free');
    await db.doc('businesses/t6/products/x').set({ name: 'X', overLimit: true, overLimitReason: 'catalogItems' });
    await overLimit.reconcileOverLimit('t6');
    expect((await db.doc('businesses/t6/products/x').get()).data()?.overLimit).toBeUndefined();
  });

  it('la sucursal principal nunca queda en solo lectura', async () => {
    await tenant('t7', 'free', { createdAt: new Date(2026, 5, 1) });
    await db.doc('businesses/b7').set({ ownerId: 'owner_t7', tenantId: 't7', isMainBranch: false, createdAt: new Date(2025, 0, 1) });
    await overLimit.reconcileOverLimit('t7');
    expect((await db.doc('businesses/t7').get()).data()?.overLimit).toBeUndefined();
    expect((await db.doc('businesses/b7').get()).data()?.overLimit).toBe(true);
  });
});

describe('job diario', () => {
  it('vence la prueba local a Free y avisa', async () => {
    await tenant('t8', 'pro', { subscriptionStatus: 'trialing', trialEndsAt: Timestamp.fromMillis(Date.now() - 1000), ownerId: 'o8' });
    await maintenance.processTrials(new Date());
    const t = (await db.doc('businesses/t8').get()).data();
    expect(t).toMatchObject({ planId: 'free', subscriptionStatus: 'free' });
    expect(t?.effectiveLimits.catalogItems).toBe(100);
    expect((await db.collection('users/o8/notifications').get()).size).toBe(1);
  });

  it('aviso del dia 10 una sola vez', async () => {
    const ends = Date.now() + 4.5 * DAY; // dia 10 de 14
    await tenant('t9', 'pro', { subscriptionStatus: 'trialing', trialEndsAt: Timestamp.fromMillis(ends), ownerId: 'o9' });
    await maintenance.processTrials(new Date());
    await maintenance.processTrials(new Date());
    expect((await db.collection('businesses/t9/notifications').get()).size).toBe(1);
    expect((await db.doc('businesses/t9').get()).data()?.trialNoticesSent).toEqual(['day10']);
  });

  it('gracia vencida por falta de pago -> Free', async () => {
    await tenant('t10', 'pro', { subscriptionStatus: 'past_due', graceEndsAt: Timestamp.fromMillis(Date.now() - DAY) });
    await tenant('t11', 'pro', { subscriptionStatus: 'past_due', graceEndsAt: Timestamp.fromMillis(Date.now() + DAY) });
    await maintenance.processGracePeriods(new Date());
    expect((await db.doc('businesses/t10').get()).data()?.planId).toBe('free');
    expect((await db.doc('businesses/t11').get()).data()?.planId).toBe('pro');
  });
});

describe('negocios aun sin migrar no se limitan', () => {
  it('ni los contadores marcan exceso ni la IA se bloquea', async () => {
    await db.doc('businesses/viejo').set({ ownerId: 'u', plan: 'FREE' });
    await db.doc('businesses/viejo/usage/current').set({ catalogItems: 500 });
    expect((await usage.adjustUsage('viejo', 'catalogItems', 1)).exceeded).toBe(false);
    for (let i = 0; i < 12; i++) await usage.consumeQuota('viejo', 'aiQueries');
  });
});

describe('migracion idempotente', () => {
  it('agrupa sucursales, da una sola prueba por cuenta y no borra nada', async () => {
    const recent = new Date(Date.now() - 3 * DAY);
    await db.doc('businesses/a').set({ name: 'A', ownerId: 'u1', plan: 'FREE', createdAt: recent });
    await db.doc('businesses/b').set({ name: 'B', ownerId: 'u1', plan: 'FREE', createdAt: new Date(Date.now() - DAY) });
    await db.doc('businesses/c').set({ name: 'C', ownerId: 'u2', plan: 'FREE', createdAt: new Date(2025, 0, 1) });
    await db.doc('businesses/d').set({ name: 'D', ownerId: 'u3', plan: 'PRO', subscriptionStatus: 'active', stripeSubscriptionId: 'sub_123', createdAt: new Date(2025, 0, 1) });
    await db.doc('users/u2').set({ trialUsed: false });

    const first = await migration.migratePlans(db, { dryRun: false });
    const snapshot = async () =>
      Object.fromEntries((await db.collection('businesses').get()).docs.map((d) => {
        const { planMigratedAt: _m, ...rest } = d.data();
        return [d.id, { ...rest, effectiveLimits: undefined }];
      }));
    const afterFirst = await snapshot();

    expect(afterFirst.a).toMatchObject({ tenantId: 'a', isMainBranch: true, planId: 'pro', subscriptionStatus: 'trialing' });
    expect(afterFirst.b).toMatchObject({ tenantId: 'a', isMainBranch: false });
    expect(afterFirst.c).toMatchObject({ planId: 'free', subscriptionStatus: 'free' });
    expect(afterFirst.d).toMatchObject({ planId: 'pro', subscriptionStatus: 'active' });
    expect((await db.doc('users/u1').get()).data()?.trialUsed).toBe(true);
    expect(first.actions.filter((x) => x.startTrial)).toHaveLength(1);

    const second = await migration.migratePlans(db, { dryRun: false });
    expect(second.actions.filter((x) => x.startTrial)).toHaveLength(0);
    expect(await snapshot()).toEqual(afterFirst);
    expect((await db.collection('businesses').get()).size).toBe(4);
  });

  it('dry-run anticipa lo que quedaria en solo lectura', async () => {
    await db.doc('businesses/gr').set({ ownerId: 'ug', plan: 'FREE', createdAt: new Date(2025, 0, 1) });
    const batch = db.batch();
    for (let i = 0; i < 105; i++) batch.set(db.doc(`businesses/gr/products/p${i}`), { createdAt: new Date(2025, 0, 1, 0, i) });
    batch.set(db.doc('businessMembers/gr_emp'), { businessId: 'gr', userId: 'emp', role: 'CASHIER', status: 'active' });
    await batch.commit();
    const report = await migration.migratePlans(db, { dryRun: true });
    expect(report.actions[0]?.readOnly).toEqual({ branches: 0, catalogItems: 5, crmContacts: 0, users: 1 });
    expect((await db.doc('businesses/gr/products/p104').get()).data()?.overLimit).toBeUndefined();
  });

  it('mide el almacenamiento y las cajas abiertas al migrar', async () => {
    await db.doc('businesses/al').set({ ownerId: 'ua', plan: 'FREE', createdAt: new Date(2025, 0, 1) });
    await db.doc('businesses/al/cashShifts/s1').set({ status: 'OPEN' });
    await migration.migratePlans(db, { dryRun: false, measureStorage: async () => 300 * 1024 * 1024 });
    const usageDoc = (await db.doc('businesses/al/usage/current').get()).data();
    expect(usageDoc).toMatchObject({ storageBytes: 300 * 1024 * 1024, activeDevices: 1 });
    expect((await db.doc('businesses/al').get()).data()?.storageBlocked).toBe(true);
  });

  it('dry-run no escribe', async () => {
    await db.doc('businesses/z').set({ name: 'Z', ownerId: 'u9', plan: 'FREE', createdAt: new Date() });
    const report = await migration.migratePlans(db, { dryRun: true });
    expect(report.actions).toHaveLength(1);
    expect((await db.doc('businesses/z').get()).data()?.planId).toBeUndefined();
  });
});
