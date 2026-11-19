import { initializeApp, getApps, cert } from 'firebase-admin/app';
import { Firestore, getFirestore } from 'firebase-admin/firestore';
import { Auth, getAuth } from 'firebase-admin/auth';

if (!getApps().length) {
  try {
    initializeApp({
      credential: cert({
        projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
        clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
        privateKey: process.env.FIREBASE_PRIVATE_KEY
          ? process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n')
          : undefined,
      }),
    });
  } catch (error: any) {
    console.error('Firebase admin initialization error:', error.message);
  }
}

// We cast to any for undefined to prevent TypeScript strict null checks from 
// forcing us to check if adminDb is undefined in every API route.
const adminDb: Firestore = getApps().length ? getFirestore() : (undefined as any);
const adminAuth: Auth = getApps().length ? getAuth() : (undefined as any);

export { adminDb, adminAuth };
