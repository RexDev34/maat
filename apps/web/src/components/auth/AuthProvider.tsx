"use client";

import React, { createContext, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { auth, db } from '@/lib/firebase';
import { doc, getDoc } from 'firebase/firestore';
import { Role } from '@/lib/rbac';

export type Membership = {
  businessId: string;
  businessName: string;
  role: Role;
};

export type CustomUser = User & {
  role?: Role; // Legacy or active role
  businessId?: string; // Legacy or active business
  memberships?: Membership[];
  currentBusinessId?: string;
  needsOnboarding?: boolean;
};

interface AuthContextType {
  user: CustomUser | null;
  loading: boolean;
}

const AuthContext = createContext<AuthContextType>({ user: null, loading: true });

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<CustomUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (firebaseUser) {
        try {
          const userDoc = await getDoc(doc(db, 'users', firebaseUser.uid));
          if (userDoc.exists()) {
            const data = userDoc.data();
            const currentBusinessId = data.currentBusinessId || data.businessId;
            const memberships = data.memberships || [];
            const activeMembership = memberships.find((m: Membership) => m.businessId === currentBusinessId);
            
            setUser({
              ...firebaseUser,
              role: activeMembership?.role || data.role as Role,
              businessId: data.businessId, // For backwards compatibility
              memberships,
              currentBusinessId,
              needsOnboarding: !(memberships.length > 0 || data.businessId)
            });
          } else {
            setUser({ ...firebaseUser, needsOnboarding: true });
          }
        } catch (err) {
          console.error("Error fetching user role", err);
          setUser({ ...firebaseUser, needsOnboarding: true });
        }
      } else {
        setUser(null);
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
