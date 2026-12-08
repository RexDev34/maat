import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  Timestamp,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  deleteDoc,
  writeBatch,
  collection,
} from 'firebase/firestore';
import { ref, uploadBytes } from 'firebase/storage';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import { getEffectiveLimits } from '@maat/plans';

const ROOT = path.resolve(__dirname, '../../..');
const BID = 'biz1';
const OWNER = 'owner1';
const CASHIER = 'cashier1';
const READONLY = 'extra1';

let env: RulesTestEnvironment;

const free = getEffectiveLimits('free');
const starter = getEffectiveLimits('starter');

async function seed(opts: {
  limits?: ReturnType<typeof getEffectiveLimits>;
  usage?: Record<string, unknown>;
  storageBlocked?: boolean;
}) {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, `businesses/${BID}`), {
      name: 'Taller Uno',
      ownerId: OWNER,
      tenantId: BID,
      isMainBranch: true,
      planId: 'free',
      plan: 'FREE',
      subscriptionStatus: 'free',
      effectiveLimits: opts.limits ?? free,
      storageBlocked: opts.storageBlocked ?? false,
    });
    await setDoc(doc(db, `businesses/${BID}/usage/current`), {
      tenantId: BID,
      users: 1,
      branches: 1,
      catalogItems: 0,
      crmContacts: 0,
      serviceOrders: 0,
      activeDevices: 0,
      periodEnd: Timestamp.fromDate(new Date(Date.now() + 86400000)),
      ...opts.usage,
    });
    await setDoc(doc(db, `businessMembers/${BID}_${CASHIER}`), {
      businessId: BID, userId: CASHIER, role: 'CASHIER', status: 'active',
    });
    await setDoc(doc(db, `businessMembers/${BID}_${READONLY}`), {
      businessId: BID, userId: READONLY, role: 'CASHIER', status: 'active', overLimit: true,
    });
    await setDoc(doc(db, `businesses/${BID}/products/p1`), { name: 'Pantalla', stock: 10, price: 100 });
    await setDoc(doc(db, `businesses/${BID}/products/pOver`), {
      name: 'Funda', stock: 5, price: 50, overLimit: true, overLimitReason: 'catalogItems',
    });
    await setDoc(doc(db, `users/${OWNER}`), { email: 'o@test.mx', trialUsed: true });
  });
}

const owner = () => env.authenticatedContext(OWNER).firestore();
const cashier = () => env.authenticatedContext(CASHIER).firestore();
const readonlyMember = () => env.authenticatedContext(READONLY).firestore();

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-maat',
    firestore: { rules: readFileSync(path.join(ROOT, 'firestore/firestore.rules'), 'utf8') },
    storage: { rules: readFileSync(path.join(ROOT, 'storage.rules'), 'utf8') },
  });
});

afterAll(async () => {
  await env?.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
});

describe('campos de plan: el cliente no puede escribirlos', () => {
  beforeEach(() => seed({}));

  for (const field of ['planId', 'plan', 'subscriptionStatus', 'effectiveLimits', 'limitOverrides', 'addOns', 'trialEndsAt', 'tenantId', 'storageBlocked']) {
    it(`rechaza cambiar ${field}`, async () => {
      await assertFails(updateDoc(doc(owner(), `businesses/${BID}`), { [field]: field === 'effectiveLimits' ? getEffectiveLimits('enterprise') : 'pro' }));
    });
  }

  it('permite editar datos normales del negocio', async () => {
    await assertSucceeds(updateDoc(doc(owner(), `businesses/${BID}`), { name: 'Taller Dos' }));
  });

  it('rechaza escribir trialUsed en el usuario', async () => {
    await assertFails(updateDoc(doc(owner(), `users/${OWNER}`), { trialUsed: false }));
    await assertFails(setDoc(doc(env.authenticatedContext('nuevo').firestore(), 'users/nuevo'), { trialUsed: false }));
  });

  it('rechaza escribir contadores de uso', async () => {
    await assertFails(setDoc(doc(owner(), `businesses/${BID}/usage/current`), { catalogItems: 0 }));
  });

  it('el miembro puede leer su uso', async () => {
    await assertSucceeds(getDoc(doc(cashier(), `businesses/${BID}/usage/current`)));
  });

  it('el cliente no puede crear negocios ni sucursales', async () => {
    await assertFails(setDoc(doc(owner(), 'businesses/nueva'), { name: 'X', ownerId: OWNER, plan: 'FREE' }));
  });
});

describe('registro N+1 de cada limite se rechaza', () => {
  it('producto 101 en Free', async () => {
    await seed({ usage: { catalogItems: 99 } });
    await assertSucceeds(setDoc(doc(owner(), `businesses/${BID}/products/n100`), { name: 'A', stock: 1 }));
    await seed({ usage: { catalogItems: 100 } });
    await assertFails(setDoc(doc(owner(), `businesses/${BID}/products/n101`), { name: 'B', stock: 1 }));
  });

  it('servicio cuenta como catalogo', async () => {
    await seed({ usage: { catalogItems: 100 } });
    await assertFails(setDoc(doc(owner(), `businesses/${BID}/services/s1`), { name: 'Reparacion' }));
  });

  it('cliente 201 en Free', async () => {
    await seed({ usage: { crmContacts: 200 } });
    await assertFails(setDoc(doc(cashier(), `businesses/${BID}/customers/c201`), { name: 'Ana' }));
    await seed({ usage: { crmContacts: 199 } });
    await assertSucceeds(setDoc(doc(cashier(), `businesses/${BID}/customers/c200`), { name: 'Ana' }));
  });

  it('orden de servicio 21 del mes en Free', async () => {
    await seed({ usage: { serviceOrders: 20 } });
    await assertFails(setDoc(doc(cashier(), `businesses/${BID}/serviceOrders/o21`), { businessId: BID, status: 'RECIBIDO' }));
  });

  it('si el periodo ya termino el contador mensual cuenta como 0', async () => {
    await seed({ usage: { serviceOrders: 20, periodEnd: Timestamp.fromDate(new Date(Date.now() - 1000)) } });
    await assertSucceeds(setDoc(doc(cashier(), `businesses/${BID}/serviceOrders/o1`), { businessId: BID, status: 'RECIBIDO' }));
  });

  it('segunda caja abierta en Free; cerrar siempre se permite', async () => {
    await seed({ usage: { activeDevices: 1 } });
    await assertFails(setDoc(doc(cashier(), `businesses/${BID}/cashShifts/s2`), { status: 'OPEN' }));
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), `businesses/${BID}/cashShifts/s1`), { status: 'OPEN' }));
    await assertSucceeds(updateDoc(doc(cashier(), `businesses/${BID}/cashShifts/s1`), { status: 'CLOSED' }));
  });

  it('usuario extra en Free (solo dueno)', async () => {
    await seed({});
    await assertFails(setDoc(doc(owner(), `businessMembers/${BID}_nuevo`), {
      businessId: BID, userId: 'nuevo', role: 'CASHIER', status: 'active',
    }));
  });

  it('Starter: cajero si, administrador no (roles personalizados desde Pro)', async () => {
    await seed({ limits: starter, usage: { users: 1 } });
    await assertSucceeds(setDoc(doc(owner(), `businessMembers/${BID}_caja2`), {
      businessId: BID, userId: 'caja2', role: 'CASHIER', status: 'active',
    }));
    await assertFails(setDoc(doc(owner(), `businessMembers/${BID}_admin2`), {
      businessId: BID, userId: 'admin2', role: 'ADMIN', status: 'active',
    }));
  });

  it('fotos por producto', async () => {
    await seed({ limits: starter });
    await assertSucceeds(setDoc(doc(owner(), `businesses/${BID}/products/f3`), { name: 'F', imageUrls: ['a', 'b', 'c'] }));
    await assertFails(setDoc(doc(owner(), `businesses/${BID}/products/f4`), { name: 'F', imageUrls: ['a', 'b', 'c', 'd'] }));
  });

  it('el cliente no puede crear registros con overLimit', async () => {
    await seed({});
    await assertFails(setDoc(doc(owner(), `businesses/${BID}/products/x`), { name: 'X', overLimit: false }));
  });
});

describe('ventas y cobros nunca se limitan', () => {
  it('vender con catalogo y clientes al tope funciona (incluye productos en solo lectura)', async () => {
    await seed({ usage: { catalogItems: 100, crmContacts: 200, activeDevices: 1 } });
    const db = cashier();
    const batch = writeBatch(db);
    batch.set(doc(collection(db, `businesses/${BID}/sales`)), { total: 150, items: 2, createdAt: serverTimestamp() });
    batch.update(doc(db, `businesses/${BID}/products/p1`), { stock: 9, updatedAt: serverTimestamp() });
    batch.update(doc(db, `businesses/${BID}/products/pOver`), { stock: 4, updatedAt: serverTimestamp() });
    batch.set(doc(db, `businesses/${BID}/metadata/sales`), { lastFolio: 1 });
    await assertSucceeds(batch.commit());
  });

  it('un usuario en solo lectura puede vender pero no editar el catalogo', async () => {
    await seed({});
    await assertSucceeds(setDoc(doc(readonlyMember(), `businesses/${BID}/sales/v1`), { total: 10 }));
    await assertSucceeds(updateDoc(doc(readonlyMember(), `businesses/${BID}/products/p1`), { stock: 8 }));
    await assertFails(updateDoc(doc(readonlyMember(), `businesses/${BID}/products/p1`), { price: 1 }));
  });
});

describe('bajar de plan: solo lectura, nunca se borra', () => {
  beforeEach(() => seed({}));

  it('un producto overLimit no se puede editar', async () => {
    await assertFails(updateDoc(doc(owner(), `businesses/${BID}/products/pOver`), { name: 'Otro' }));
  });

  it('el cliente no puede quitarse la marca overLimit', async () => {
    await assertFails(updateDoc(doc(owner(), `businesses/${BID}/products/pOver`), { overLimit: false }));
  });

  it('el dueno si puede borrarlo para liberar espacio', async () => {
    await assertSucceeds(deleteDoc(doc(owner(), `businesses/${BID}/products/pOver`)));
  });
});

describe('Storage: cuota del plan', () => {
  it('rechaza subir cuando storageBlocked y permite cuando hay cuota', async () => {
    await seed({ storageBlocked: true });
    const blocked = env.authenticatedContext(OWNER).storage();
    await assertFails(uploadBytes(ref(blocked, `businesses/${BID}/products/p1.png`), new Uint8Array([1, 2, 3]), { contentType: 'image/png' }));
    await seed({ storageBlocked: false });
    const ok = env.authenticatedContext(OWNER).storage();
    await assertSucceeds(uploadBytes(ref(ok, `businesses/${BID}/products/p1.png`), new Uint8Array([1, 2, 3]), { contentType: 'image/png' }));
  });
});

describe('establecimiento excedente (tras bajar de plan)', () => {
  beforeEach(async () => {
    await seed({});
    await env.withSecurityRulesDisabled((ctx) =>
      setDoc(doc(ctx.firestore(), `businesses/${BID}`), { overLimit: true }, { merge: true })
    );
  });

  it('no permite altas de catalogo, clientes ni ordenes', async () => {
    await assertFails(setDoc(doc(owner(), `businesses/${BID}/products/n1`), { name: 'A', stock: 1 }));
    await assertFails(setDoc(doc(owner(), `businesses/${BID}/services/s1`), { name: 'S' }));
    await assertFails(setDoc(doc(cashier(), `businesses/${BID}/customers/c1`), { name: 'Ana' }));
    await assertFails(setDoc(doc(cashier(), `businesses/${BID}/serviceOrders/o1`), { businessId: BID, status: 'RECIBIDO' }));
    await assertFails(updateDoc(doc(owner(), `businesses/${BID}/products/p1`), { price: 1 }));
  });

  it('vender y cobrar sigue funcionando', async () => {
    await assertSucceeds(setDoc(doc(cashier(), `businesses/${BID}/sales/v9`), { total: 10 }));
    await assertSucceeds(updateDoc(doc(cashier(), `businesses/${BID}/products/p1`), { stock: 7 }));
  });
});

describe('mover un colaborador entre sucursales', () => {
  const OTHER = 'biz2';
  const FOREIGN = 'ajeno';

  beforeEach(async () => {
    await seed({ limits: getEffectiveLimits('pro'), usage: { users: 10 } });
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, `businesses/${OTHER}`), { ownerId: OWNER, tenantId: BID, effectiveLimits: getEffectiveLimits('pro') });
      await setDoc(doc(db, `businesses/${FOREIGN}`), { ownerId: OWNER, tenantId: FOREIGN, effectiveLimits: getEffectiveLimits('pro') });
      await setDoc(doc(db, `businesses/${FOREIGN}/usage/current`), { users: 10 });
    });
  });

  const move = (target: string, extra: Record<string, unknown> = {}, remove = true) => {
    const db = owner();
    const batch = writeBatch(db);
    batch.set(doc(db, `businessMembers/${target}_${CASHIER}`), {
      businessId: target, userId: CASHIER, role: 'CASHIER', status: 'active', transferredFrom: BID, ...extra,
    });
    if (remove) batch.delete(doc(db, `businessMembers/${BID}_${CASHIER}`));
    return batch.commit();
  };

  it('funciona con el plan lleno porque no usa un lugar nuevo', async () => {
    await assertSucceeds(move(OTHER));
  });

  it('no sirve para duplicar (sin borrar el origen)', async () => {
    await assertFails(move(OTHER, {}, false));
  });

  it('no sirve para cambiar de rol ni para ir a otro tenant', async () => {
    await assertFails(move(OTHER, { role: 'ADMIN' }));
    await assertFails(move(FOREIGN));
  });
});

describe('assistantIndex es solo de servidor', () => {
  it('ni el dueno ni un anonimo leen o escriben', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), `assistantIndex/${BID}/chunks/0`), { products: {} });
    });
    await assertFails(getDoc(doc(owner(), `assistantIndex/${BID}/chunks/0`)));
    await assertFails(setDoc(doc(owner(), `assistantIndex/${BID}/chunks/0`), { products: {} }));
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), `assistantIndex/${BID}`)));
  });
});
