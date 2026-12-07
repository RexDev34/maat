import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb, verifyFirebaseIdToken, hasServiceAccountCredentials } from '@/lib/firebase-admin';

export async function POST(req: Request) {
  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json(
        { error: 'No autorizado: Token de sesión requerido.' },
        { status: 401 }
      );
    }

    const token = authHeader.slice('Bearer '.length).trim();
    const verifiedUser = await verifyFirebaseIdToken(token);
    if (!verifiedUser?.uid) {
      return NextResponse.json(
        { error: 'Token de sesión inválido o expirado.' },
        { status: 401 }
      );
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object' || !body.code) {
      return NextResponse.json(
        { error: 'Código de invitación requerido.' },
        { status: 400 }
      );
    }

    // In environments without local service account credentials, proxy to the deployed Cloud Function
    if (!hasServiceAccountCredentials) {
      const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'maat-business-platform';
      try {
        const cfUrl = `https://us-central1-${projectId}.cloudfunctions.net/acceptInvite`;
        const cfRes = await fetch(cfUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ data: { code: String(body.code).trim() } }),
          cache: 'no-store',
        });

        const cfJson = await cfRes.json().catch(() => null);

        if (!cfRes.ok || cfJson?.error) {
          const message =
            cfJson?.error?.message ||
            'Código de invitación inválido, expirado o no encontrado.';
          const status = cfRes.status === 404 ? 404 : cfRes.status >= 400 && cfRes.status < 500 ? cfRes.status : 400;
          return NextResponse.json({ error: message }, { status });
        }

        const result = cfJson?.result || cfJson?.data || {};
        return NextResponse.json({
          success: true,
          businessId: result.businessId,
          businessName: result.businessName,
          role: result.role,
        });
      } catch (cfErr: any) {
        return NextResponse.json(
          { error: cfErr?.message || 'Error al comunicarse con el servicio de invitaciones.' },
          { status: 502 }
        );
      }
    }

    if (!adminDb) {
      return NextResponse.json(
        { error: 'Base de datos del servidor no inicializada.' },
        { status: 503 }
      );
    }

    let searchCode = String(body.code).trim().toUpperCase();
    const clean = searchCode.replace(/[^A-Z0-9]/g, '');
    if (clean.length === 12 && !searchCode.includes('-')) {
      searchCode = `${clean.substring(0, 4)}-${clean.substring(4, 8)}-${clean.substring(8, 12)}`;
    } else if (clean.length === 6 && !searchCode.includes('-')) {
      searchCode = `${clean.substring(0, 3)}-${clean.substring(3, 6)}`;
    }

    // Query active invite by normalized code
    let invitesSnap = await adminDb
      .collection('invites')
      .where('code', '==', searchCode)
      .where('status', '==', 'active')
      .limit(1)
      .get();

    // Fallback if user submitted unformatted code
    if (invitesSnap.empty && searchCode !== String(body.code).trim().toUpperCase()) {
      invitesSnap = await adminDb
        .collection('invites')
        .where('code', '==', String(body.code).trim().toUpperCase())
        .where('status', '==', 'active')
        .limit(1)
        .get();
    }

    if (invitesSnap.empty) {
      return NextResponse.json(
        { error: 'Código de invitación inválido, expirado o ya utilizado.' },
        { status: 404 }
      );
    }

    const inviteDoc = invitesSnap.docs[0];
    const inviteData = inviteDoc.data();

    // Check expiration
    const expiresAt = inviteData.expiresAt?.toDate?.() || new Date(inviteData.expiresAt);
    if (expiresAt < new Date()) {
      return NextResponse.json(
        { error: 'Este código de invitación ha expirado.' },
        { status: 410 }
      );
    }

    const userId = verifiedUser.uid;
    const businessId = inviteData.businessId;
    const businessName = inviteData.businessName || 'MAAT Business';
    const role = inviteData.role || 'CASHIER';

    // Check if user is already an active member of this business
    const canonicalMemberRef = adminDb
      .collection('businessMembers')
      .doc(`${businessId}_${userId}`);
    const existingMemberDoc = await canonicalMemberRef.get();

    if (existingMemberDoc.exists && existingMemberDoc.data()?.status === 'active') {
      return NextResponse.json(
        { error: 'Ya eres colaborador de este espacio de trabajo.' },
        { status: 400 }
      );
    }

    const userRef = adminDb.collection('users').doc(userId);
    const userSnap = await userRef.get();
    const userData = userSnap.data() || {};
    const currentMemberships = userData.memberships || [];

    const isAlreadyInMemberships = currentMemberships.some(
      (m: any) => m.businessId === businessId
    );

    if (isAlreadyInMemberships) {
      return NextResponse.json(
        { error: 'Ya eres colaborador de este espacio de trabajo.' },
        { status: 400 }
      );
    }

    const now = new Date();
    const displayName =
      userData.displayName ||
      verifiedUser.email?.split('@')[0] ||
      'Staff Member';

    const membershipData = {
      businessId,
      businessName,
      role,
    };

    const batch = adminDb.batch();

    // 1. Add canonical businessMember record
    batch.set(canonicalMemberRef, {
      businessId,
      userId,
      email: verifiedUser.email || '',
      displayName,
      phone: userData.phone || '',
      role,
      status: 'active',
      joinedAt: now,
      createdAt: now,
      updatedAt: now,
    });

    // 2. Update user document with memberships and active business
    batch.set(
      userRef,
      {
        email: verifiedUser.email || userData.email || '',
        displayName,
        memberships: FieldValue.arrayUnion(membershipData),
        currentBusinessId: businessId,
        updatedAt: now,
      },
      { merge: true }
    );

    // 3. Mark invite as used
    batch.update(inviteDoc.ref, {
      status: 'used',
      usedBy: userId,
      usedAt: now,
    });

    await batch.commit();

    return NextResponse.json({
      success: true,
      businessId,
      businessName,
      role,
    });
  } catch (error: any) {
    console.error('Error accepting invite code:', error);
    const msg = String(error?.message || '');
    if (msg.includes('Could not load the default credentials')) {
      return NextResponse.json(
        {
          error:
            'El servidor local no tiene credenciales de Firebase Admin (FIREBASE_CLIENT_EMAIL y FIREBASE_PRIVATE_KEY en .env.local).',
        },
        { status: 503 }
      );
    }
    return NextResponse.json(
      { error: error.message || 'Error interno al procesar la invitación.' },
      { status: 500 }
    );
  }
}
