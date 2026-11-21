import { db } from './firebase';
import {
  collection,
  doc,
  getDocs,
  getDoc,
  query,
  where,
  limit,
  serverTimestamp,
  updateDoc,
  addDoc,
} from 'firebase/firestore';
import { CashShift } from '@maat/types';
import { invalidateCache, getCachedData } from './cache';

/**
 * Obtiene el turno de caja actualmente abierto para un negocio.
 */
export async function getActiveCashShift(businessId: string): Promise<CashShift | null> {
  if (!businessId) return null;

  return getCachedData(`cash_shift_active_${businessId}`, async () => {
    const shiftsRef = collection(db, `businesses/${businessId}/cashShifts`);
    const q = query(shiftsRef, where('status', '==', 'OPEN'), limit(1));
    const snapshot = await getDocs(q);

    if (snapshot.empty) {
      return null;
    }

    const shiftDoc = snapshot.docs[0];
    const data = shiftDoc.data();

    return {
      id: shiftDoc.id,
      ...data,
      openedAt: data.openedAt?.toDate ? data.openedAt.toDate() : data.openedAt,
      closedAt: data.closedAt?.toDate ? data.closedAt.toDate() : data.closedAt,
    } as CashShift;
  }, 2 * 60 * 1000);
}

/**
 * Abre un nuevo turno de caja.
 */
export async function openCashShift(
  businessId: string,
  cashierId: string,
  cashierName: string,
  initialAmount: number
): Promise<string> {
  const active = await getActiveCashShift(businessId);
  if (active) {
    throw new Error('Ya existe un turno de caja abierto en este negocio.');
  }

  const shiftsRef = collection(db, `businesses/${businessId}/cashShifts`);
  const newShift = {
    businessId,
    cashierId,
    cashierName,
    status: 'OPEN',
    initialAmount,
    currentBalance: initialAmount,
    serviceIncome: 0,
    serviceRefunds: 0,
    salesIncome: 0,
    openedAt: serverTimestamp(),
    movements: [],
  };

  const docRef = await addDoc(shiftsRef, newShift);
  invalidateCache(`cash_shift_active_${businessId}`);
  invalidateCache(`cash_shift_${businessId}`);
  return docRef.id;
}

/**
 * Cierra un turno de caja activo.
 */
export async function closeCashShift(
  businessId: string,
  shiftId: string,
  notes?: string
): Promise<void> {
  const shiftRef = doc(db, `businesses/${businessId}/cashShifts`, shiftId);
  await updateDoc(shiftRef, {
    status: 'CLOSED',
    closedAt: serverTimestamp(),
    notes: notes || null,
  });

  invalidateCache(`cash_shift_active_${businessId}`);
  invalidateCache(`cash_shift_${businessId}`);
}
