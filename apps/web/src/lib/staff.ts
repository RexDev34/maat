import { db, functions } from './firebase';
import {
  collection,
  doc,
  getDocs,
  updateDoc,
  deleteDoc,
  setDoc,
  writeBatch,
  getDoc,
  query,
  where,
  serverTimestamp,
} from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { Role } from './rbac';
import { getCachedData, invalidateCache, updateCachedData } from './cache';

export interface Employee {
  uid: string;
  email: string;
  displayName: string;
  phone?: string;
  role: Role;
  joinedAt: any;
  isActive: boolean;
}

export interface InviteCode {
  id?: string;
  code: string;
  businessId: string;
  businessName: string;
  role: Role;
  createdBy: string;
  createdAt: any;
  expiresAt: any;
  status: 'active' | 'used' | 'expired';
}

const STAFF_TTL_MS = 10 * 60 * 1000;

const memberDocRef = (businessId: string, employeeUid: string) =>
  doc(db, 'businessMembers', `${businessId}_${employeeUid}`);

/**
 * Get all staff members for a given business from canonical businessMembers
 */
export const getEmployees = async (businessId: string): Promise<Employee[]> => {
  if (!businessId) return [];
  return getCachedData(`employees_${businessId}`, async () => {
    const membersQuery = query(
      collection(db, 'businessMembers'),
      where('businessId', '==', businessId)
    );
    const snapshot = await getDocs(membersQuery);

    return snapshot.docs.map((memberDoc) => {
      const data = memberDoc.data();
      const uid =
        typeof data.userId === 'string' && data.userId
          ? data.userId
          : memberDoc.id.replace(`${businessId}_`, '');
      const rawJoinedAt = data.joinedAt || data.createdAt;

      return {
        uid,
        email: data.email || '',
        displayName:
          data.displayName ||
          (typeof data.email === 'string' && data.email.includes('@')
            ? data.email.split('@')[0]
            : 'Colaborador'),
        phone: data.phone || undefined,
        role: data.role as Role,
        joinedAt: rawJoinedAt?.toDate ? rawJoinedAt.toDate() : rawJoinedAt,
        isActive: data.status === 'active',
      };
    });
  }, STAFF_TTL_MS);
};

/**
 * Update a member's role in canonical businessMembers
 */
export const updateEmployeeRole = async (businessId: string, employeeUid: string, newRole: Role) => {
  const ref = memberDocRef(businessId, employeeUid);
  await updateDoc(ref, {
    role: newRole,
    updatedAt: serverTimestamp(),
  });
  updateCachedData<Employee[]>(`employees_${businessId}`, (list) =>
    list.map((e) => (e.uid === employeeUid ? { ...e, role: newRole } : e))
  );
};

/**
 * Deactivate or activate a member in canonical businessMembers
 */
export const toggleEmployeeStatus = async (businessId: string, employeeUid: string, isActive: boolean) => {
  const ref = memberDocRef(businessId, employeeUid);
  await updateDoc(ref, {
    status: isActive ? 'active' : 'inactive',
    updatedAt: serverTimestamp(),
  });
  updateCachedData<Employee[]>(`employees_${businessId}`, (list) =>
    list.map((e) => (e.uid === employeeUid ? { ...e, isActive } : e))
  );
  invalidateCache(`dashboard_active_staff_${businessId}`);
};

/**
 * Remove a member completely from canonical businessMembers
 */
export const removeEmployee = async (businessId: string, employeeUid: string) => {
  const ref = memberDocRef(businessId, employeeUid);
  await deleteDoc(ref);
  updateCachedData<Employee[]>(`employees_${businessId}`, (list) =>
    list.filter((e) => e.uid !== employeeUid)
  );
  invalidateCache(`count_employees_${businessId}`);
  invalidateCache(`dashboard_active_staff_${businessId}`);
};

/**
 * Transfer a member to another branch (business) in canonical businessMembers
 */
export const transferEmployeeBranch = async (
  oldBusinessId: string,
  newBusinessId: string,
  newBusinessName: string,
  employeeUid: string
) => {
  const oldRef = memberDocRef(oldBusinessId, employeeUid);
  const newRef = memberDocRef(newBusinessId, employeeUid);

  const snap = await getDoc(oldRef);
  if (!snap.exists()) return;
  const data = snap.data();

  // Un solo lote: las reglas reconocen el movimiento y no consume un lugar adicional del plan.
  const { overLimit: _o, overLimitReason: _r, overLimitAt: _a, ...profile } = data;
  const batch = writeBatch(db);
  batch.set(newRef, {
    ...profile,
    businessId: newBusinessId,
    userId: employeeUid,
    status: data.status || 'active',
    createdAt: data.createdAt || serverTimestamp(),
    updatedAt: serverTimestamp(),
    transferredFrom: oldBusinessId,
  });
  batch.delete(oldRef);
  await batch.commit();

  // Best-effort sync of user memberships cache (owner-scoped by rules for self-transfers)
  try {
    const userRef = doc(db, 'users', employeeUid);
    const userSnap = await getDoc(userRef);
    if (userSnap.exists()) {
      const userData = userSnap.data();
      let memberships = userData.memberships || [];
      memberships = memberships.filter((m: any) => m.businessId !== oldBusinessId);
      memberships.push({
        businessId: newBusinessId,
        businessName: newBusinessName,
        role: data.role,
      });

      await updateDoc(userRef, {
        memberships,
        currentBusinessId: newBusinessId,
      });
    }
  } catch (err) {
    console.warn('Could not sync users memberships cache during branch transfer:', err);
  }

  invalidateCache(`employees_${oldBusinessId}`);
  invalidateCache(`employees_${newBusinessId}`);
  invalidateCache(`count_employees_${oldBusinessId}`);
  invalidateCache(`count_employees_${newBusinessId}`);
  invalidateCache(`dashboard_active_staff_${oldBusinessId}`);
  invalidateCache(`dashboard_active_staff_${newBusinessId}`);
};

/**
 * Generate a cryptographically random invite code (CSPRNG)
 */
export const createInviteCode = async (businessId: string, businessName: string, role: Role, createdBy: string): Promise<string> => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const length = 12;
  const bytes = new Uint8Array(length);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    throw new Error('Secure CSPRNG is required to generate invite codes.');
  }
  let code = '';
  for (let i = 0; i < length; i++) {
    code += chars.charAt(bytes[i] % chars.length);
  }
  // Format as XXXX-XXXX-XXXX for readability with ~60 bits of entropy
  const formattedCode = `${code.substring(0, 4)}-${code.substring(4, 8)}-${code.substring(8, 12)}`;

  // Expires in 24 hours
  const expiresAt = new Date();
  expiresAt.setHours(expiresAt.getHours() + 24);

  const inviteRef = doc(collection(db, 'invites'));
  await setDoc(inviteRef, {
    code: formattedCode,
    businessId,
    businessName,
    role,
    createdBy,
    createdAt: serverTimestamp(),
    expiresAt,
    status: 'active'
  });

  return formattedCode;
};

/**
 * Validate and accept an invite code for the current user via Cloud Function.
 * Runs atomically on Google Cloud, guaranteeing single-use and eliminating credential errors.
 */
export const acceptInviteCode = async (code: string, user: any) => {
  if (!user || !user.uid) throw new Error("Debes iniciar sesión para unirte.");

  const acceptInviteFn = httpsCallable<{ code: string }, { success: boolean; businessId: string; businessName: string; role: Role }>(
    functions,
    'acceptInvite'
  );

  try {
    const res = await acceptInviteFn({ code });
    if (!res.data?.success) {
      throw new Error("No se pudo procesar la invitación.");
    }

    invalidateCache(`employees_${res.data.businessId}`);
    invalidateCache(`count_employees_${res.data.businessId}`);
    invalidateCache(`dashboard_active_staff_${res.data.businessId}`);
    invalidateCache(`auth_profile_${user.uid}`);
    return {
      businessId: res.data.businessId,
      businessName: res.data.businessName,
      role: res.data.role
    };
  } catch (err: any) {
    console.error("Error accepting invite code:", err);
    throw new Error(err?.message || "Error al procesar el código de invitación.");
  }
};
