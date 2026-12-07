"use client";

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { httpsCallable } from 'firebase/functions';
import { auth, db, functions } from '@/lib/firebase';
import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  limit,
  query,
  where,
} from 'firebase/firestore';
import { Role } from '@/lib/rbac';
import { clearAllCache, getCachedData, invalidateCache, peekCachedData } from '@/lib/cache';

export type Membership = {
  businessId: string;
  businessName: string;
  role: Role;
};

export type CustomUser = User & {
  role?: Role; // Legacy or active business role
  isSuperAdmin?: boolean; // Platform-level SUPER_ADMIN privilege (verified via custom claims or superAdmins/{uid})
  businessId?: string; // Legacy or active business
  memberships?: Membership[];
  currentBusinessId?: string;
  needsOnboarding?: boolean;
  phone?: string;
  address?: string | null;
  jobTitle?: string | null;
  profileCompleted?: boolean;
};

interface AuthContextType {
  user: CustomUser | null;
  loading: boolean;
  profileError: string | null;
  retryProfileLoad: () => void;
  hydrateUser: (firebaseUser: User, bypassCache?: boolean) => Promise<CustomUser | null>;
}

interface CachedAuthProfile {
  isSuperAdmin: boolean;
  userData: Record<string, any> | null;
}

const AUTH_PROFILE_TTL_MS = 5 * 60 * 1000;

export function invalidateAuthProfileCache(uid?: string) {
  invalidateCache(uid ? `auth_profile_${uid}` : 'auth_profile_');
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  loading: true,
  profileError: null,
  retryProfileLoad: () => {},
  hydrateUser: async () => null,
});

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchUserDocReliable(uid: string): Promise<Record<string, any> | null> {
  const userRef = doc(db, 'users', uid);
  const backoffDelays = [0, 350, 900];
  let lastError: unknown = null;

  for (let attempt = 0; attempt < backoffDelays.length; attempt++) {
    if (backoffDelays[attempt] > 0) {
      await sleep(backoffDelays[attempt]);
    }
    try {
      // On first attempt try standard read; if not found or on retries, force server read
      // so cold/other devices never trust an empty local cache.
      const snap =
        attempt === 0
          ? await getDoc(userRef).catch(() => getDocFromServer(userRef))
          : await getDocFromServer(userRef);

      if (snap.exists()) {
        return snap.data();
      }
      if (attempt === 0) {
        // Double-check directly against server before concluding the user doc doesn't exist
        const serverSnap = await getDocFromServer(userRef);
        if (serverSnap.exists()) {
          return serverSnap.data();
        }
      }
      return null;
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError || new Error('No se pudo leer el perfil de usuario en Firestore.');
}

async function fetchOwnedBusinessesFallback(uid: string): Promise<Membership[]> {
  try {
    const ownedSnap = await getDocs(
      query(collection(db, 'businesses'), where('ownerId', '==', uid), limit(5))
    );
    if (ownedSnap.empty) return [];
    return ownedSnap.docs.map((d) => {
      const data = d.data();
      return {
        businessId: d.id,
        businessName: String(data.name || 'Mi Negocio'),
        role: 'OWNER' as Role,
      };
    });
  } catch {
    return [];
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<CustomUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [profileError, setProfileError] = useState<string | null>(null);
  const authRunIdRef = useRef(0);
  const hydratedUserRef = useRef<CustomUser | null>(null);
  const inFlightHydrationRef = useRef<{ uid: string; promise: Promise<CustomUser | null> } | null>(
    null
  );

  const hydrateFirebaseUser = useCallback(
    async (firebaseUser: User, bypassCache = false): Promise<CustomUser | null> => {
      if (!bypassCache && inFlightHydrationRef.current?.uid === firebaseUser.uid) {
        return inFlightHydrationRef.current.promise;
      }
      if (!bypassCache && hydratedUserRef.current?.uid === firebaseUser.uid) {
        setLoading(false);
        return hydratedUserRef.current;
      }

      const runId = ++authRunIdRef.current;
      setLoading(true);
      setProfileError(null);

      const task = (async (): Promise<CustomUser | null> => {
        try {
          // Ensure Auth ID token is ready before Firestore queries on newly signed-in devices
          let claimsSuperAdmin = false;
          let tokenTenants: Record<string, string> | null = null;
          try {
            const tokenResult = await firebaseUser.getIdTokenResult();
            if (
              tokenResult.claims?.superAdmin === true ||
              String(tokenResult.claims?.role || '').toUpperCase() === 'SUPER_ADMIN'
            ) {
              claimsSuperAdmin = true;
            }
            if (
              tokenResult.claims?.tenants &&
              typeof tokenResult.claims.tenants === 'object'
            ) {
              tokenTenants = tokenResult.claims.tenants as Record<string, string>;
            }
          } catch {
            await firebaseUser.getIdToken().catch(() => {});
          }

          const cacheKey = `auth_profile_${firebaseUser.uid}`;
          let cachedProfile: CachedAuthProfile | undefined = bypassCache
            ? undefined
            : peekCachedData<CachedAuthProfile>(cacheKey);

          // Never trust a cached negative/empty profile that would force onboarding
          if (
            cachedProfile &&
            (!cachedProfile.userData ||
              (!(
                Array.isArray(cachedProfile.userData.memberships) &&
                cachedProfile.userData.memberships.length > 0
              ) &&
                !cachedProfile.userData.currentBusinessId &&
                !cachedProfile.userData.businessId))
          ) {
            invalidateAuthProfileCache(firebaseUser.uid);
            cachedProfile = undefined;
          }

          if (!cachedProfile) {
            const [superAdminSnap, userData] = await Promise.all([
              claimsSuperAdmin
                ? Promise.resolve(null)
                : getDoc(doc(db, 'superAdmins', firebaseUser.uid)).catch(() => null),
              fetchUserDocReliable(firebaseUser.uid),
            ]);

            const resolvedIsSuperAdmin =
              claimsSuperAdmin ||
              Boolean(superAdminSnap?.exists() && superAdminSnap.data()?.active !== false);

            let resolvedUserData = userData;
            const hasBusinessInUserDoc = Boolean(
              resolvedUserData &&
                ((Array.isArray(resolvedUserData.memberships) &&
                  resolvedUserData.memberships.length > 0) ||
                  resolvedUserData.currentBusinessId ||
                  resolvedUserData.businessId)
            );

            // Self-healing fallback: if user doc lacks business links, check businesses owned by this UID
            if (!hasBusinessInUserDoc) {
              const ownedMemberships = await fetchOwnedBusinessesFallback(firebaseUser.uid);
              if (ownedMemberships.length > 0) {
                resolvedUserData = {
                  ...(resolvedUserData || {}),
                  memberships: ownedMemberships,
                  currentBusinessId: ownedMemberships[0].businessId,
                  businessId: ownedMemberships[0].businessId,
                  role: 'OWNER',
                };
              }
            }

            cachedProfile = {
              isSuperAdmin: resolvedIsSuperAdmin,
              userData: resolvedUserData,
            };

            // Only cache positive profiles that already have a business so transient/new states never get stuck
            const hasResolvedBusiness = Boolean(
              resolvedUserData &&
                ((Array.isArray(resolvedUserData.memberships) &&
                  resolvedUserData.memberships.length > 0) ||
                  resolvedUserData.currentBusinessId ||
                  resolvedUserData.businessId)
            );
            if (hasResolvedBusiness) {
              await getCachedData<CachedAuthProfile>(
                cacheKey,
                async () => cachedProfile!,
                AUTH_PROFILE_TTL_MS,
                true
              );
            }
          }

          if (runId !== authRunIdRef.current) return hydratedUserRef.current;

          const isSuperAdmin = claimsSuperAdmin || cachedProfile.isSuperAdmin;
          const data = cachedProfile.userData;

          let nextUser: CustomUser;
          if (data) {
            const memberships: Membership[] = Array.isArray(data.memberships)
              ? data.memberships
              : [];
            const currentBusinessId =
              data.currentBusinessId || data.businessId || memberships[0]?.businessId;
            const activeMembership = memberships.find(
              (m: Membership) => m.businessId === currentBusinessId
            );
            const resolvedSuperAdmin =
              isSuperAdmin ||
              data.isSuperAdmin === true ||
              String(data.role || '').toUpperCase() === 'SUPER_ADMIN';
            const hasBusiness = Boolean(
              memberships.length > 0 || currentBusinessId || data.businessId
            );

            nextUser = {
              ...firebaseUser,
              displayName: data.displayName || firebaseUser.displayName,
              email: data.email || firebaseUser.email,
              photoURL: data.photoURL !== undefined ? data.photoURL : firebaseUser.photoURL,
              phone: data.phone || '',
              address: data.address || null,
              jobTitle: data.jobTitle || null,
              profileCompleted: Boolean(data.profileCompleted),
              role: activeMembership?.role || (data.role as Role),
              isSuperAdmin: resolvedSuperAdmin,
              businessId: data.businessId || currentBusinessId,
              memberships,
              currentBusinessId,
              needsOnboarding: !hasBusiness,
            };
          } else {
            nextUser = {
              ...firebaseUser,
              isSuperAdmin,
              role: isSuperAdmin ? 'SUPER_ADMIN' : undefined,
              needsOnboarding: true,
            };
          }

          hydratedUserRef.current = nextUser;
          setUser(nextUser);

          // Background zero-read Custom Claims hydration: if user has a business
          // but their Auth ID token does not yet contain `tenants[currentBusinessId]`,
          // sync once per session so subsequent Firestore Rules evaluations cost 0 extra reads.
          if (
            nextUser.currentBusinessId &&
            (!tokenTenants || !tokenTenants[nextUser.currentBusinessId]) &&
            typeof window !== 'undefined'
          ) {
            const syncFlagKey = `maat_claims_synced_${firebaseUser.uid}_${nextUser.currentBusinessId}`;
            let alreadySynced = false;
            try {
              alreadySynced = window.sessionStorage.getItem(syncFlagKey) === '1';
            } catch {}
            if (!alreadySynced) {
              try {
                window.sessionStorage.setItem(syncFlagKey, '1');
              } catch {}
              const syncFn = httpsCallable(functions, 'authSyncTenantClaims');
              void syncFn()
                .then(() => firebaseUser.getIdToken(true))
                .catch(() => {
                  // Safe to ignore: Firestore Rules automatically fall back to get() checks
                });
            }
          }

          return nextUser;
        } catch (err) {
          if (runId !== authRunIdRef.current) return hydratedUserRef.current;
          console.error('Error fetching user profile:', err);
          // Fail safe: never falsely flag an existing user as needing onboarding on a transient read error
          setProfileError(
            'No pudimos sincronizar tu cuenta en este momento. Revisa tu conexión e intenta nuevamente.'
          );
          const fallbackUser: CustomUser = {
            ...firebaseUser,
            isSuperAdmin: false,
            needsOnboarding: false,
          };
          hydratedUserRef.current = null;
          setUser(fallbackUser);
          return fallbackUser;
        } finally {
          if (inFlightHydrationRef.current?.uid === firebaseUser.uid) {
            inFlightHydrationRef.current = null;
          }
          if (runId === authRunIdRef.current) {
            setLoading(false);
          }
        }
      })();

      inFlightHydrationRef.current = { uid: firebaseUser.uid, promise: task };
      return task;
    },
    []
  );

  const retryProfileLoad = useCallback(() => {
    const current = auth.currentUser;
    if (current) {
      hydratedUserRef.current = null;
      invalidateAuthProfileCache(current.uid);
      void hydrateFirebaseUser(current, true);
    }
  }, [hydrateFirebaseUser]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      if (firebaseUser) {
        void hydrateFirebaseUser(firebaseUser, false);
      } else {
        authRunIdRef.current += 1;
        inFlightHydrationRef.current = null;
        hydratedUserRef.current = null;
        clearAllCache();
        setProfileError(null);
        setUser(null);
        setLoading(false);
      }
    });

    return () => unsubscribe();
  }, [hydrateFirebaseUser]);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        profileError,
        retryProfileLoad,
        hydrateUser: hydrateFirebaseUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
