import { db } from './firebase';
import { collection, doc, getDocs, updateDoc, deleteDoc, setDoc, getDoc, query, where, serverTimestamp } from 'firebase/firestore';
import { Role } from './rbac';
import { getCachedData, invalidateCache } from './cache';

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

/**
 * Get all employees for a given business
 */
export const getEmployees = async (businessId: string): Promise<Employee[]> => {
  if (!businessId) return [];
  return getCachedData(`employees_${businessId}`, async () => {
    const employeesRef = collection(db, `businesses/${businessId}/employees`);
    const snapshot = await getDocs(employeesRef);
    
    return snapshot.docs.map(doc => ({
      uid: doc.id,
      ...doc.data(),
      joinedAt: doc.data().joinedAt?.toDate()
    })) as Employee[];
  }, 5 * 60 * 1000);
};

/**
 * Update an employee's role in the business subcollection
 * Note: For security and data consistency, updating the user's global `memberships` array 
 * usually requires Cloud Functions. For this prototype, we'll rely on the business subcollection
 * as the source of truth if we fetch it, or we try to update both if possible.
 */
export const updateEmployeeRole = async (businessId: string, employeeUid: string, newRole: Role) => {
  const employeeRef = doc(db, `businesses/${businessId}/employees`, employeeUid);
  await updateDoc(employeeRef, {
    role: newRole,
  });
  invalidateCache(`employees_${businessId}`);
};

/**
 * Deactivate or activate an employee
 */
export const toggleEmployeeStatus = async (businessId: string, employeeUid: string, isActive: boolean) => {
  const employeeRef = doc(db, `businesses/${businessId}/employees`, employeeUid);
  await updateDoc(employeeRef, {
    isActive,
  });
  invalidateCache(`employees_${businessId}`);
};

/**
 * Remove an employee completely
 */
export const removeEmployee = async (businessId: string, employeeUid: string) => {
  const employeeRef = doc(db, `businesses/${businessId}/employees`, employeeUid);
  await deleteDoc(employeeRef);
  invalidateCache(`employees_${businessId}`);
};

/**
 * Transfer an employee to another branch (business)
 */
export const transferEmployeeBranch = async (oldBusinessId: string, newBusinessId: string, newBusinessName: string, employeeUid: string) => {
  const oldRef = doc(db, `businesses/${oldBusinessId}/employees`, employeeUid);
  const newRef = doc(db, `businesses/${newBusinessId}/employees`, employeeUid);
  
  const snap = await getDoc(oldRef);
  if (!snap.exists()) return;
  const data = snap.data();

  // Move employee document
  await setDoc(newRef, data);
  await deleteDoc(oldRef);

  // Update global user memberships
  const userRef = doc(db, 'users', employeeUid);
  const userSnap = await getDoc(userRef);
  if (userSnap.exists()) {
    const userData = userSnap.data();
    let memberships = userData.memberships || [];
    // Remove old membership
    memberships = memberships.filter((m: any) => m.businessId !== oldBusinessId);
    // Add new membership
    memberships.push({
      businessId: newBusinessId,
      businessName: newBusinessName,
      role: data.role
    });
    
    await updateDoc(userRef, {
      memberships,
      currentBusinessId: newBusinessId // Automatically switch them to the new branch
    });
  }

  invalidateCache(`employees_${oldBusinessId}`);
  invalidateCache(`employees_${newBusinessId}`);
};

/**
 * Generate a new invite code
 */
export const createInviteCode = async (businessId: string, businessName: string, role: Role, createdBy: string): Promise<string> => {
  // Generate a 6-character random alphanumeric code
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  // Format as XXX-XXX for readability
  const formattedCode = `${code.substring(0,3)}-${code.substring(3,6)}`;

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
 * Validate and accept an invite code for the current user
 */
export const acceptInviteCode = async (code: string, user: any) => {
  if (!user || !user.uid) throw new Error("User must be logged in.");

  const invitesRef = collection(db, 'invites');
  const q = query(invitesRef, where('code', '==', code.toUpperCase()), where('status', '==', 'active'));
  const snapshot = await getDocs(q);

  if (snapshot.empty) {
    throw new Error("Invalid or expired invite code.");
  }

  const inviteDoc = snapshot.docs[0];
  const inviteData = inviteDoc.data() as InviteCode;

  if (inviteData.expiresAt.toDate() < new Date()) {
    throw new Error("This invite code has expired.");
  }

  // 1. Add employee to business
  const employeeRef = doc(db, `businesses/${inviteData.businessId}/employees`, user.uid);
  await setDoc(employeeRef, {
    email: user.email,
    displayName: user.displayName || user.email?.split('@')[0] || 'Unknown',
    role: inviteData.role,
    joinedAt: serverTimestamp(),
    isActive: true
  });

  // 2. Update global user document (Add to memberships)
  const userRef = doc(db, 'users', user.uid);
  const userSnap = await getDoc(userRef);
  
  const membershipData = {
    businessId: inviteData.businessId,
    businessName: inviteData.businessName,
    role: inviteData.role
  };

  if (userSnap.exists()) {
    const data = userSnap.data();
    const currentMemberships = data.memberships || [];
    
    // Check if already a member
    const isAlreadyMember = currentMemberships.some((m: any) => m.businessId === inviteData.businessId);
    
    if (isAlreadyMember) {
      throw new Error("You are already a member of this workspace.");
    }
    
    await updateDoc(userRef, {
      memberships: [...currentMemberships, membershipData],
      currentBusinessId: inviteData.businessId // switch to new workspace
    });
  } else {
    // If somehow the user doc doesn't exist
    await setDoc(userRef, {
      email: user.email,
      displayName: user.displayName,
      memberships: [membershipData],
      currentBusinessId: inviteData.businessId,
      createdAt: serverTimestamp(),
    });
  }

  // 3. Mark invite as used
  await updateDoc(inviteDoc.ref, {
    status: 'used'
  });

  invalidateCache(`employees_${inviteData.businessId}`);

  return inviteData.businessId;
};
