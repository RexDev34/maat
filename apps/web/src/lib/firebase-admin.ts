import { initializeApp, getApps, cert } from 'firebase-admin/app';
import { Firestore, getFirestore } from 'firebase-admin/firestore';
import { Auth, getAuth } from 'firebase-admin/auth';

const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'demo-maat-project';
const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
const privateKey = process.env.FIREBASE_PRIVATE_KEY
  ? process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n')
  : undefined;

const hasServiceAccountCredentials = Boolean(
  (clientEmail && privateKey) || process.env.GOOGLE_APPLICATION_CREDENTIALS
);

if (!getApps().length) {
  try {
    if (clientEmail && privateKey) {
      initializeApp({
        credential: cert({
          projectId,
          clientEmail,
          privateKey,
        }),
      });
    } else {
      initializeApp({ projectId });
    }
  } catch (error: any) {
    console.error('Firebase admin initialization error:', error.message);
  }
}

// We cast to any for undefined to prevent TypeScript strict null checks from 
// forcing us to check if adminDb is undefined in every API route.
const adminDb: Firestore = getApps().length ? getFirestore() : (undefined as any);
const adminAuth: Auth = getApps().length ? getAuth() : (undefined as any);

function decodeFirestoreRestValue(value: any): any {
  if (!value || typeof value !== 'object') return undefined;
  if ('stringValue' in value) return value.stringValue;
  if ('booleanValue' in value) return Boolean(value.booleanValue);
  if ('integerValue' in value) return Number(value.integerValue);
  if ('doubleValue' in value) return Number(value.doubleValue);
  if ('timestampValue' in value) return value.timestampValue;
  if ('nullValue' in value) return null;
  if ('mapValue' in value) {
    const out: Record<string, any> = {};
    const fields = value.mapValue?.fields || {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = decodeFirestoreRestValue(v);
    }
    return out;
  }
  if ('arrayValue' in value) {
    const values = Array.isArray(value.arrayValue?.values) ? value.arrayValue.values : [];
    return values.map(decodeFirestoreRestValue);
  }
  return undefined;
}

function decodeFirestoreRestFields(fields?: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = {};
  if (!fields) return out;
  for (const [k, v] of Object.entries(fields)) {
    out[k] = decodeFirestoreRestValue(v);
  }
  return out;
}

export interface VerifiedIdTokenPayload {
  uid: string;
  email?: string;
  superAdmin?: boolean;
  role?: string;
}

// Fallos de las credenciales del servidor, no del token de quien llama. `auth/internal-error` es lo que
// responde Google cuando el ADC local (gcloud) no indica proyecto de cuota.
const SERVER_CREDENTIAL_CODES = new Set(['auth/internal-error', 'auth/insufficient-permission', 'app/invalid-credential']);

/**
 * Verifies a Firebase ID token using Admin Auth first, falling back to
 * Firebase Identity Toolkit lookup when local ADC credentials are unavailable.
 */
export async function verifyFirebaseIdToken(
  idToken: string,
  checkRevoked = true
): Promise<VerifiedIdTokenPayload | null> {
  if (!idToken) return null;

  if (adminAuth) {
    try {
      const decoded = await adminAuth.verifyIdToken(idToken, checkRevoked);
      return {
        uid: decoded.uid,
        email: decoded.email,
        superAdmin: decoded.superAdmin === true,
        role: typeof decoded.role === 'string' ? decoded.role : undefined,
      };
    } catch (err: any) {
      const msg = String(err?.message || '');
      const isCredentialIssue = SERVER_CREDENTIAL_CODES.has(err?.code) || msg.includes('credential');
      if (!isCredentialIssue) {
        return null;
      }
      console.warn('[auth] el servidor no pudo verificar el token con el Admin SDK', err?.code);
    }
  }

  // Never fall back to unauthenticated/non-revocation-checked Identity Toolkit REST lookup in production
  if (process.env.NODE_ENV === 'production') {
    return null;
  }

  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
  if (!apiKey) return null;

  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        cache: 'no-store',
      }
    );
    if (!res.ok) return null;
    const data = await res.json();
    const user = data?.users?.[0];
    if (!user?.localId || user.disabled === true) return null;

    let customClaims: Record<string, any> = {};
    if (typeof user.customAttributes === 'string') {
      try {
        customClaims = JSON.parse(user.customAttributes);
      } catch {
        customClaims = {};
      }
    }

    return {
      uid: user.localId,
      email: user.email,
      superAdmin: customClaims.superAdmin === true,
      role: typeof customClaims.role === 'string' ? customClaims.role : undefined,
    };
  } catch {
    return null;
  }
}

/**
 * Reads a Firestore document via Admin SDK when service account credentials exist,
 * or falls back to the Firestore REST API authenticated with the caller's verified ID token
 * (which still enforces deployed Firestore Security Rules server-side).
 */
export async function readFirestoreDocumentForUser(
  docPath: string,
  idToken: string
): Promise<{ exists: boolean; data: Record<string, any> | null }> {
  const cleanPath = docPath.replace(/^\/+/, '');

  if (adminDb && hasServiceAccountCredentials) {
    try {
      const snap = await adminDb.doc(cleanPath).get();
      return {
        exists: snap.exists,
        data: snap.exists ? (snap.data() as Record<string, any>) : null,
      };
    } catch (err: any) {
      const msg = String(err?.message || '');
      if (!msg.includes('Could not load the default credentials')) {
        throw err;
      }
    }
  }

  // Fallback: Firestore REST API authenticated as the verified caller
  const encodedPath = cleanPath
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/(default)/documents/${encodedPath}`;

  const res = await fetch(url, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
    cache: 'no-store',
  });

  if (res.status === 404 || res.status === 403) {
    return { exists: false, data: null };
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Firestore REST error (${res.status}): ${errText.slice(0, 200)}`);
  }

  const docJson = await res.json();
  return {
    exists: true,
    data: decodeFirestoreRestFields(docJson.fields),
  };
}

export { adminDb, adminAuth, hasServiceAccountCredentials };
