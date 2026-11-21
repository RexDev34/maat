import { NextResponse } from 'next/server';
import { adminAuth, adminDb } from '@/lib/firebase-admin';

export async function POST(req: Request) {
  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'No autorizado: Token de sesión requerido.' }, { status: 401 });
    }

    if (!adminAuth || !adminDb) {
      return NextResponse.json({ error: 'Servicio de autenticación no inicializado en servidor.' }, { status: 500 });
    }

    const token = authHeader.split('Bearer ')[1];
    let decodedToken;
    try {
      decodedToken = await adminAuth.verifyIdToken(token);
    } catch {
      return NextResponse.json({ error: 'Token de sesión inválido o expirado.' }, { status: 401 });
    }

    const authenticatedUid = decodedToken.uid;
    const body = await req.json();
    const { businessName, displayName } = body;

    if (!businessName || typeof businessName !== 'string' || businessName.trim().length === 0) {
      return NextResponse.json({ error: 'El nombre del negocio es obligatorio.' }, { status: 400 });
    }

    const trimmedBusinessName = businessName.trim();

    // 1. Create the business document with verified ownerId
    const businessRef = adminDb.collection('businesses').doc();
    await businessRef.set({
      name: trimmedBusinessName,
      createdAt: new Date(),
      subscriptionStatus: 'active',
      plan: 'FREE',
      ownerId: authenticatedUid,
    });

    // 2. Add as OWNER in employees subcollection
    await businessRef.collection('employees').doc(authenticatedUid).set({
      email: decodedToken.email || '',
      displayName: displayName || decodedToken.name || 'Owner',
      role: 'OWNER',
      joinedAt: new Date(),
      isActive: true,
    });

    // 3. Create or update the user document with RBAC Role bound strictly to authenticatedUid
    const userRef = adminDb.collection('users').doc(authenticatedUid);
    const membershipData = {
      businessId: businessRef.id,
      businessName: trimmedBusinessName,
      role: 'OWNER',
    };

    await userRef.set({
      email: decodedToken.email || '',
      displayName: displayName || decodedToken.name || '',
      businessId: businessRef.id,
      currentBusinessId: businessRef.id,
      role: 'OWNER',
      memberships: [membershipData],
      updatedAt: new Date(),
    }, { merge: true });

    return NextResponse.json({ success: true, businessId: businessRef.id });
  } catch (error: any) {
    console.error('Error during onboarding:', error);
    return NextResponse.json({ error: error.message || 'Error interno en onboarding.' }, { status: 500 });
  }
}
