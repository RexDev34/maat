import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getEffectiveLimits } from '@maat/plans';
import { adminAuth, adminDb } from '@/lib/firebase-admin';


export async function POST(req: Request) {
  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'No autorizado: Token de sesión requerido.' }, { status: 401 });
    }

    if (!adminAuth || !adminDb) {
      return NextResponse.json({ error: 'Servicio de autenticación no inicializado en servidor.' }, { status: 503 });
    }

    const token = authHeader.slice('Bearer '.length).trim();
    let decodedToken;
    try {
      decodedToken = await adminAuth.verifyIdToken(token, true);
    } catch {
      return NextResponse.json({ error: 'Token de sesión inválido o expirado.' }, { status: 401 });
    }

    const authenticatedUid = decodedToken.uid;
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Cuerpo de solicitud inválido.' }, { status: 400 });
    }

    const { businessName, displayName } = body;

    if (!businessName || typeof businessName !== 'string' || businessName.trim().length === 0) {
      return NextResponse.json({ error: 'El nombre del negocio es obligatorio.' }, { status: 400 });
    }

    const trimmedBusinessName = businessName.trim().slice(0, 120);
    const safeDisplayName =
      typeof displayName === 'string' && displayName.trim().length > 0
        ? displayName.trim().slice(0, 120)
        : decodedToken.name || 'Owner';

    // Una cuenta = un tenant. Negocios adicionales son sucursales (POST /api/branches) y cuentan
    // contra el limite `branches` del plan.
    const existingOwnedSnap = await adminDb
      .collection('businesses')
      .where('ownerId', '==', authenticatedUid)
      .limit(1)
      .get();

    if (!existingOwnedSnap.empty) {
      return NextResponse.json(
        {
          error: 'Tu cuenta ya tiene un negocio. Para abrir otro punto de venta agrega una sucursal desde Mi plan.',
          code: 'TENANT_EXISTS',
          businessId: existingOwnedSnap.docs[0].id,
        },
        { status: 409 }
      );
    }

    const now = new Date();
    const businessRef = adminDb.collection('businesses').doc();
    const canonicalMemberRef = adminDb
      .collection('businessMembers')
      .doc(`${businessRef.id}_${authenticatedUid}`);
    const userRef = adminDb.collection('users').doc(authenticatedUid);

    const membershipData = {
      businessId: businessRef.id,
      businessName: trimmedBusinessName,
      role: 'OWNER',
    };

    const batch = adminDb.batch();

    batch.set(businessRef, {
      name: trimmedBusinessName,
      createdAt: now,
      subscriptionStatus: 'free',
      plan: 'FREE',
      planId: 'free',
      effectiveLimits: getEffectiveLimits('free'),
      tenantId: businessRef.id,
      isMainBranch: true,
      ownerId: authenticatedUid,
    });

    batch.set(canonicalMemberRef, {
      businessId: businessRef.id,
      userId: authenticatedUid,
      email: decodedToken.email || '',
      displayName: safeDisplayName,
      role: 'OWNER',
      status: 'active',
      joinedAt: now,
      createdAt: now,
      updatedAt: now,
    });

    // Use arrayUnion so existing memberships are NEVER overwritten
    batch.set(
      userRef,
      {
        email: decodedToken.email || '',
        displayName: safeDisplayName,
        businessId: businessRef.id,
        currentBusinessId: businessRef.id,
        role: 'OWNER',
        memberships: FieldValue.arrayUnion(membershipData),
        updatedAt: now,
      },
      { merge: true }
    );

    await batch.commit();

    return NextResponse.json({ success: true, businessId: businessRef.id });
  } catch (error) {
    console.error('Error during onboarding:', error);
    return NextResponse.json({ error: 'Error interno en onboarding.' }, { status: 500 });
  }
}
