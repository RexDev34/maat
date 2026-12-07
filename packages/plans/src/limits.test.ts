import { describe, expect, it } from 'vitest';
import {
  ADD_ONS,
  PLAN_ENTITLEMENTS,
  PLAN_IDS,
  UNLIMITED,
  evaluateLimit,
  getEffectiveLimits,
  isUnlimited,
  minimumPlanForLimit,
  normalizePlanId,
  remaining,
} from './index';

describe('PLAN_ENTITLEMENTS (tabla de la especificacion)', () => {
  it('define los cuatro planes en orden', () => {
    expect(PLAN_IDS).toEqual(['free', 'starter', 'pro', 'enterprise']);
  });

  it('Free coincide con la especificacion', () => {
    expect(PLAN_ENTITLEMENTS.free).toEqual({
      users: 1,
      branches: 1,
      activeDevices: 1,
      catalogItems: 100,
      photosPerItem: 1,
      serviceOrdersPerMonth: 20,
      crmContacts: 200,
      reportHistoryDays: 30,
      aiQueriesPerMonth: 10,
      storageMB: 200,
      web: false,
      export: 'none',
      customRoles: false,
      palettes: 1,
      marketplace: 'basic',
      brandingWatermark: true,
    });
  });

  it('Starter, Pro y Enterprise coinciden con la especificacion en los valores clave', () => {
    expect(PLAN_ENTITLEMENTS.starter).toMatchObject({
      users: 3, branches: 1, activeDevices: 2, catalogItems: 1000, photosPerItem: 3,
      serviceOrdersPerMonth: 200, crmContacts: 2000, reportHistoryDays: 365,
      aiQueriesPerMonth: 100, storageMB: 2048, web: true, export: 'csv', palettes: 3,
      marketplace: 'orders', brandingWatermark: false, customRoles: false,
    });
    expect(PLAN_ENTITLEMENTS.pro).toMatchObject({
      users: 10, branches: 3, activeDevices: 6, catalogItems: 10000, photosPerItem: 7,
      serviceOrdersPerMonth: -1, crmContacts: -1, reportHistoryDays: -1,
      aiQueriesPerMonth: 500, storageMB: 10240, export: 'xlsx', customRoles: true,
      palettes: -1, marketplace: 'featured',
    });
    expect(PLAN_ENTITLEMENTS.enterprise).toMatchObject({
      users: 25, branches: 10, activeDevices: -1, catalogItems: -1, photosPerItem: 10,
      aiQueriesPerMonth: 2000, storageMB: 51200, export: 'api', marketplace: 'brand',
    });
  });

  it('la tabla esta congelada para que nadie la mute en tiempo de ejecucion', () => {
    expect(Object.isFrozen(PLAN_ENTITLEMENTS)).toBe(true);
    expect(Object.isFrozen(PLAN_ENTITLEMENTS.free)).toBe(true);
  });
});

describe('normalizePlanId', () => {
  it('acepta valores legados en mayusculas y TRIAL/FREEMIUM', () => {
    expect(normalizePlanId('PRO')).toBe('pro');
    expect(normalizePlanId(' Starter ')).toBe('starter');
    expect(normalizePlanId('FREEMIUM')).toBe('free');
    expect(normalizePlanId('TRIAL')).toBe('pro');
  });

  it('cae a free con basura', () => {
    expect(normalizePlanId(undefined)).toBe('free');
    expect(normalizePlanId(42)).toBe('free');
    expect(normalizePlanId('gold')).toBe('free');
  });
});

describe('getEffectiveLimits', () => {
  it('devuelve una copia de la tabla para cada plan sin add-ons', () => {
    for (const plan of PLAN_IDS) {
      const limits = getEffectiveLimits(plan);
      expect(limits).toEqual(PLAN_ENTITLEMENTS[plan]);
      expect(limits).not.toBe(PLAN_ENTITLEMENTS[plan]);
    }
  });

  it('plan desconocido -> Free', () => {
    expect(getEffectiveLimits('platinum' as never)).toEqual(PLAN_ENTITLEMENTS.free);
  });

  it('usuario adicional suma 1 por unidad en Starter y Pro', () => {
    expect(getEffectiveLimits('starter', { extraUser: 2 }).users).toBe(5);
    expect(getEffectiveLimits('pro', { extraUser: 1 }).users).toBe(11);
  });

  it('sucursal adicional suma sucursal y 2 dispositivos en Pro', () => {
    const limits = getEffectiveLimits('pro', { extraBranch: 2 });
    expect(limits.branches).toBe(5);
    expect(limits.activeDevices).toBe(10);
  });

  it('Starter NO puede sumar sucursales (debe subir a Pro)', () => {
    const limits = getEffectiveLimits('starter', { extraBranch: 3 });
    expect(limits.branches).toBe(1);
    expect(limits.activeDevices).toBe(2);
  });

  it('Free ignora cualquier add-on', () => {
    expect(getEffectiveLimits('free', { extraUser: 5, aiQueries200: 3, storage10GB: 1 })).toEqual(
      PLAN_ENTITLEMENTS.free
    );
  });

  it('consultas de IA y almacenamiento multiplican por cantidad', () => {
    const limits = getEffectiveLimits('starter', { aiQueries200: 3, storage10GB: 2 });
    expect(limits.aiQueriesPerMonth).toBe(100 + 600);
    expect(limits.storageMB).toBe(2048 + 20480);
  });

  it('Enterprise acepta sucursal y almacenamiento pero no usuario ni IA', () => {
    const limits = getEffectiveLimits('enterprise', {
      extraBranch: 1,
      storage10GB: 1,
      extraUser: 4,
      aiQueries200: 4,
    });
    expect(limits.branches).toBe(11);
    expect(limits.storageMB).toBe(51200 + 10240);
    expect(limits.users).toBe(25);
    expect(limits.aiQueriesPerMonth).toBe(2000);
  });

  it('un limite ilimitado sigue ilimitado aunque compre add-ons', () => {
    expect(getEffectiveLimits('enterprise', { extraBranch: 3 }).activeDevices).toBe(UNLIMITED);
  });

  it('ignora cantidades invalidas (negativas, decimales, no numericas)', () => {
    const limits = getEffectiveLimits('pro', {
      extraUser: -3,
      aiQueries200: 1.5,
      storage10GB: Number.NaN,
      extraBranch: '2' as unknown as number,
    });
    expect(limits).toEqual(PLAN_ENTITLEMENTS.pro);
  });

  it('ignora add-ons desconocidos', () => {
    expect(getEffectiveLimits('pro', { superPower: 9 } as never)).toEqual(PLAN_ENTITLEMENTS.pro);
  });

  it('limitOverrides solo aplican en Enterprise', () => {
    expect(getEffectiveLimits('pro', {}, { users: 99 }).users).toBe(10);
    expect(getEffectiveLimits('enterprise', {}, { users: 40, catalogItems: 500 })).toMatchObject({
      users: 40,
      catalogItems: 500,
    });
  });

  it('los add-ons se suman encima del override de Enterprise', () => {
    expect(getEffectiveLimits('enterprise', { extraBranch: 2 }, { branches: 20 }).branches).toBe(22);
  });

  it('override puede volver ilimitado un limite', () => {
    expect(getEffectiveLimits('enterprise', {}, { users: -1 }).users).toBe(UNLIMITED);
  });

  it('override invalido se ignora campo por campo', () => {
    const limits = getEffectiveLimits('enterprise', {}, {
      users: -7,
      branches: 2.5,
      export: 'pdf' as never,
      web: 'yes' as never,
      storageMB: 1000,
    });
    expect(limits.users).toBe(25);
    expect(limits.branches).toBe(10);
    expect(limits.export).toBe('api');
    expect(limits.web).toBe(true);
    expect(limits.storageMB).toBe(1000);
  });

  it('ADD_ONS documenta el efecto por unidad', () => {
    expect(ADD_ONS.extraBranch.effect).toEqual({ branches: 1, activeDevices: 2 });
    expect(ADD_ONS.extraBranch.plans).toEqual(['pro', 'enterprise']);
  });
});

describe('evaluateLimit', () => {
  it('ok por debajo del 80%', () => {
    expect(evaluateLimit(100, 10)).toMatchObject({ allowed: true, status: 'ok', remaining: 90 });
  });

  it('aviso no bloqueante al 80%', () => {
    expect(evaluateLimit(100, 80)).toMatchObject({ allowed: true, status: 'warning' });
    expect(evaluateLimit(20, 16)).toMatchObject({ allowed: true, status: 'warning' });
  });

  it('bloquea solo la creacion al 100%', () => {
    expect(evaluateLimit(100, 99)).toMatchObject({ allowed: true, status: 'warning', remaining: 1 });
    expect(evaluateLimit(100, 100)).toMatchObject({ allowed: false, status: 'blocked', remaining: 0 });
    expect(evaluateLimit(100, 140)).toMatchObject({ allowed: false, status: 'blocked', remaining: 0 });
  });

  it('respeta solicitudes de varias unidades (registro N+1)', () => {
    expect(evaluateLimit(10, 9, 1).allowed).toBe(true);
    expect(evaluateLimit(10, 9, 2).allowed).toBe(false);
  });

  it('ilimitado nunca bloquea', () => {
    expect(evaluateLimit(UNLIMITED, 1_000_000)).toMatchObject({
      allowed: true,
      status: 'ok',
      remaining: Infinity,
      ratio: 0,
    });
    expect(isUnlimited(-1)).toBe(true);
    expect(remaining(-1, 5)).toBe(Infinity);
  });

  it('uso invalido se trata como 0', () => {
    expect(evaluateLimit(5, Number.NaN).remaining).toBe(5);
    expect(evaluateLimit(5, -3).remaining).toBe(5);
  });
});

describe('minimumPlanForLimit', () => {
  it('sugiere el plan mas barato que permite la cantidad', () => {
    expect(minimumPlanForLimit('catalogItems', 101)).toBe('starter');
    expect(minimumPlanForLimit('catalogItems', 1001)).toBe('pro');
    expect(minimumPlanForLimit('catalogItems', 20000)).toBe('enterprise');
    expect(minimumPlanForLimit('branches', 2)).toBe('pro');
    expect(minimumPlanForLimit('users', 1)).toBe('free');
  });

  it('null si ningun plan lo permite', () => {
    expect(minimumPlanForLimit('users', 500)).toBeNull();
  });
});

describe('clampReportRange (historial de reportes)', () => {
  const now = new Date('2026-12-06T12:00:00Z');
  it('Free ve 30 dias; lo anterior se oculta sin borrarse', async () => {
    const { clampReportRange } = await import('./index');
    const r = clampReportRange(new Date('2026-01-01T00:00:00Z'), now, 30, now);
    expect(r.clipped).toBe(true);
    expect(r.start.toISOString()).toBe('2026-11-06T12:00:00.000Z');
  });
  it('dentro del historial no cambia', async () => {
    const { clampReportRange } = await import('./index');
    const start = new Date('2026-12-01T00:00:00Z');
    expect(clampReportRange(start, now, 30, now)).toMatchObject({ start, clipped: false });
  });
  it('ilimitado no recorta', async () => {
    const { clampReportRange } = await import('./index');
    expect(clampReportRange(new Date(0), now, -1, now).clipped).toBe(false);
  });
});
