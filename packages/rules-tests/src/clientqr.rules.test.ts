import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, serverTimestamp } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import { getEffectiveLimits } from '@maat/plans';

const ROOT = path.resolve(__dirname, '../../..');
const BID = 'biz1';
const OWNER = 'owner1';
const CASHIER = 'cashier1';
const USER = 'user1';
const OTHER = 'user2';
const TOKEN = 'abcdefghijklmnopqrstuv'; // 22 caracteres

let env: RulesTestEnvironment;

async function seed() {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, `businesses/${BID}`), {
      name: 'Taller Uno', ownerId: OWNER, tenantId: BID, isMainBranch: true,
      planId: 'pro', plan: 'PRO', subscriptionStatus: 'active', effectiveLimits: getEffectiveLimits('pro'),
    });
    await setDoc(doc(db, `businesses/${BID}/usage/current`), {
      tenantId: BID, users: 1, branches: 1, catalogItems: 0, crmContacts: 0, serviceOrders: 0, activeDevices: 0,
    });
    await setDoc(doc(db, `businessMembers/${BID}_${CASHIER}`), {
      businessId: BID, userId: CASHIER, role: 'CASHIER', status: 'active',
    });
    await setDoc(doc(db, `businesses/${BID}/qr/current`), { token: TOKEN });
    await setDoc(doc(db, `businesses/${BID}/customers/c1`), { name: 'Ana', phone: '5512345678' });
    await setDoc(doc(db, `businesses/${BID}/customers/cLinked`), { name: 'Luis', linkedUserId: USER, source: 'qr' });
    await setDoc(doc(db, `businesses/${BID}/sales/s1`), { total: 10, items: [], ticketToken: TOKEN });
    await setDoc(doc(db, `users/${USER}/clientQr/current`), { token: TOKEN, shortCode: 'ABCDEFGH' });
    await setDoc(doc(db, `users/${USER}/purchases/p1`), { tenantId: BID, total: 10 });
    await setDoc(doc(db, `users/${USER}/businessLinks/${BID}`), { tenantId: BID });
    await setDoc(doc(db, `clientQrTokens/${TOKEN}`), { userId: USER, shortCode: 'ABCDEFGH' });
    await setDoc(doc(db, `clientQrShortCodes/ABCDEFGH`), { userId: USER, token: TOKEN });
    await setDoc(doc(db, `branchQrTokens/${TOKEN}`), { businessId: BID });
  });
}

const as = (uid: string) => env.authenticatedContext(uid).firestore();

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-maat',
    firestore: { rules: readFileSync(path.join(ROOT, 'firestore/firestore.rules'), 'utf8') },
  });
});
afterAll(async () => {
  await env?.cleanup();
});
beforeEach(async () => {
  await env.clearFirestore();
  await seed();
});

describe('QR del cliente y datos del perfil', () => {
  it('el dueño lee su QR y nadie lo escribe', async () => {
    await assertSucceeds(getDoc(doc(as(USER), `users/${USER}/clientQr/current`)));
    await assertFails(setDoc(doc(as(USER), `users/${USER}/clientQr/current`), { token: TOKEN }));
    await assertFails(updateDoc(doc(as(USER), `users/${USER}/clientQr/current`), { shortCode: 'ZZZZZZZZ' }));
    await assertFails(deleteDoc(doc(as(USER), `users/${USER}/clientQr/current`)));
  });
  it('otro usuario no lee el QR ajeno', async () => {
    await assertFails(getDoc(doc(as(OTHER), `users/${USER}/clientQr/current`)));
  });
  it('los indices de QR no se leen ni escriben desde clientes', async () => {
    for (const p of [`clientQrTokens/${TOKEN}`, 'clientQrShortCodes/ABCDEFGH', `branchQrTokens/${TOKEN}`, `ticketQrTokens/${TOKEN}`]) {
      await assertFails(getDoc(doc(as(USER), p)));
      await assertFails(setDoc(doc(as(USER), p), { userId: USER }));
    }
  });
  it('ajustes de datos compartidos: solo el dueño, solo booleanos permitidos', async () => {
    const ref = doc(as(USER), `users/${USER}/clientSettings/sharing`);
    await assertSucceeds(setDoc(ref, { sharePhone: true, shareEmail: false, updatedAt: serverTimestamp() }));
    await assertSucceeds(getDoc(ref));
    await assertFails(setDoc(ref, { sharePhone: 'si' }));
    await assertFails(setDoc(ref, { sharePhone: true, isAdmin: true }));
    await assertFails(getDoc(doc(as(OTHER), `users/${USER}/clientSettings/sharing`)));
    await assertFails(setDoc(doc(as(OTHER), `users/${USER}/clientSettings/sharing`), { sharePhone: true }));
  });
  it('compras y vinculos: el usuario lee los suyos, nadie escribe', async () => {
    await assertSucceeds(getDoc(doc(as(USER), `users/${USER}/purchases/p1`)));
    await assertSucceeds(getDoc(doc(as(USER), `users/${USER}/businessLinks/${BID}`)));
    await assertFails(getDoc(doc(as(OTHER), `users/${USER}/purchases/p1`)));
    await assertFails(setDoc(doc(as(USER), `users/${USER}/purchases/p2`), { total: 1 }));
    await assertFails(updateDoc(doc(as(USER), `users/${USER}/purchases/p1`), { total: 1 }));
    await assertFails(deleteDoc(doc(as(USER), `users/${USER}/businessLinks/${BID}`)));
  });
});

describe('QR de la sucursal', () => {
  it('los miembros lo leen, nadie lo escribe', async () => {
    await assertSucceeds(getDoc(doc(as(CASHIER), `businesses/${BID}/qr/current`)));
    await assertSucceeds(getDoc(doc(as(OWNER), `businesses/${BID}/qr/current`)));
    await assertFails(getDoc(doc(as(OTHER), `businesses/${BID}/qr/current`)));
    await assertFails(setDoc(doc(as(OWNER), `businesses/${BID}/qr/current`), { token: 'x'.repeat(22) }));
  });
});

describe('clientes: campos de vinculo solo del servidor', () => {
  it('regresion: el alta y la edicion manual siguen funcionando', async () => {
    await assertSucceeds(setDoc(doc(as(CASHIER), `businesses/${BID}/customers/nuevo`), { name: 'Mario', phone: '555' }));
    await assertSucceeds(updateDoc(doc(as(CASHIER), `businesses/${BID}/customers/c1`), { notes: 'vip', updatedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(doc(as(CASHIER), `businesses/${BID}/customers/cLinked`), { notes: 'ok' }));
    await assertSucceeds(deleteDoc(doc(as(CASHIER), `businesses/${BID}/customers/c1`)));
  });
  it('no se pueden crear con linkedUserId / source / linkedAt', async () => {
    for (const extra of [{ linkedUserId: USER }, { source: 'qr' }, { linkedAt: new Date() }]) {
      await assertFails(setDoc(doc(as(CASHIER), `businesses/${BID}/customers/x`), { name: 'X', ...extra }));
    }
  });
  it('no se pueden editar ni borrar desde el cliente', async () => {
    await assertFails(updateDoc(doc(as(CASHIER), `businesses/${BID}/customers/c1`), { linkedUserId: OTHER }));
    await assertFails(updateDoc(doc(as(CASHIER), `businesses/${BID}/customers/cLinked`), { linkedUserId: null }));
    await assertFails(updateDoc(doc(as(CASHIER), `businesses/${BID}/customers/cLinked`), { source: 'manual' }));
    await assertFails(updateDoc(doc(as(CASHIER), `businesses/${BID}/customers/c1`), { linkedAt: new Date() }));
  });
});

describe('ventas: ticketToken y pendingClientQrToken solo al crear', () => {
  it('regresion: crear venta sin QR, actualizarla y borrarla sigue igual', async () => {
    await assertSucceeds(setDoc(doc(as(CASHIER), `businesses/${BID}/sales/s2`), { total: 20, items: [] }));
    await assertSucceeds(updateDoc(doc(as(CASHIER), `businesses/${BID}/sales/s2`), { receiptUrl: 'https://x' }));
    await assertSucceeds(updateDoc(doc(as(CASHIER), `businesses/${BID}/sales/s1`), { total: 11 }));
    await assertSucceeds(deleteDoc(doc(as(CASHIER), `businesses/${BID}/sales/s2`)));
  });
  it('se aceptan al crear con formato valido', async () => {
    await assertSucceeds(setDoc(doc(as(CASHIER), `businesses/${BID}/sales/s3`), {
      total: 5, items: [], ticketToken: TOKEN, pendingClientQrToken: 'z'.repeat(22),
    }));
  });
  it('se rechazan al crear con formato invalido', async () => {
    await assertFails(setDoc(doc(as(CASHIER), `businesses/${BID}/sales/s4`), { total: 5, ticketToken: 'corto' }));
    await assertFails(setDoc(doc(as(CASHIER), `businesses/${BID}/sales/s4`), { total: 5, pendingClientQrToken: 123 }));
  });
  it('no se pueden agregar ni cambiar despues', async () => {
    await assertFails(updateDoc(doc(as(CASHIER), `businesses/${BID}/sales/s1`), { ticketToken: 'y'.repeat(22) }));
    await assertFails(updateDoc(doc(as(CASHIER), `businesses/${BID}/sales/s1`), { pendingClientQrToken: 'y'.repeat(22) }));
  });
});
