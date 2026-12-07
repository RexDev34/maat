#!/usr/bin/env node
/**
 * Provision or revoke MAAT Platform SUPER_ADMIN access for a verified user email.
 * Usage:
 *   node scripts/grant-super-admin.mjs <email> [--revoke]
 *
 * Sets BOTH:
 * 1. Firebase Auth custom claims: { superAdmin: true, role: 'SUPER_ADMIN' }
 * 2. Firestore server-managed doc: superAdmins/{uid}
 */
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const admin = require(path.resolve(process.cwd(), 'functions/node_modules/firebase-admin'));

const args = process.argv.slice(2);
const email = args.find((a) => !a.startsWith('--'));
const revoke = args.includes('--revoke');

if (!email) {
  console.error('Usage: node scripts/grant-super-admin.mjs <email> [--revoke]');
  process.exit(1);
}

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), 'apps/web/.env.local');
  if (!fs.existsSync(envPath)) return {};
  const out = {};
  for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    out[key] = val;
  }
  return out;
}

const env = loadEnvLocal();
const projectId = env.FIREBASE_PROJECT_ID || env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'maat-business-platform';
const clientEmail = env.FIREBASE_CLIENT_EMAIL;
const privateKey = env.FIREBASE_PRIVATE_KEY ? env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n') : undefined;

if (!admin.apps.length) {
  if (clientEmail && privateKey) {
    admin.initializeApp({
      credential: admin.credential.cert({ projectId, clientEmail, privateKey }),
      projectId,
    });
  } else {
    admin.initializeApp({ projectId });
  }
}

async function main() {
  const auth = admin.auth();
  const db = admin.firestore();

  const userRecord = await auth.getUserByEmail(email);
  const uid = userRecord.uid;
  const existingClaims = userRecord.customClaims || {};

  if (revoke) {
    const nextClaims = { ...existingClaims };
    delete nextClaims.superAdmin;
    if (nextClaims.role === 'SUPER_ADMIN') delete nextClaims.role;
    await auth.setCustomUserClaims(uid, nextClaims);
    await db.collection('superAdmins').doc(uid).set(
      {
        uid,
        email,
        active: false,
        revokedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
    console.log(`Revoked SUPER_ADMIN for ${email} (${uid}).`);
  } else {
    await auth.setCustomUserClaims(uid, {
      ...existingClaims,
      superAdmin: true,
      role: 'SUPER_ADMIN',
    });
    await db.collection('superAdmins').doc(uid).set(
      {
        uid,
        email,
        role: 'SUPER_ADMIN',
        active: true,
        grantedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
    console.log(`Granted SUPER_ADMIN for ${email} (${uid}) on project ${projectId}.`);
  }
}

main().catch((err) => {
  console.error('Failed to update SUPER_ADMIN:', err.message || err);
  process.exit(1);
});
