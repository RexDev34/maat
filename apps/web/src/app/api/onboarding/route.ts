import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';

export async function POST(req: Request) {
  try {
    const { uid, email, businessName, displayName } = await req.json();

    if (!uid || !email || !businessName) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    // 1. Create the business document
    const businessRef = adminDb.collection('businesses').doc();
    await businessRef.set({
      name: businessName,
      createdAt: new Date(),
      subscriptionStatus: 'active',
      plan: 'freemium',
      ownerId: uid,
    });

    // 2. Create the user document with RBAC Role
    const userRef = adminDb.collection('users').doc(uid);
    await userRef.set({
      email,
      displayName: displayName || '',
      businessId: businessRef.id,
      role: 'OWNER',
      createdAt: new Date(),
    });

    return NextResponse.json({ success: true, businessId: businessRef.id });
  } catch (error: any) {
    console.error('Error during onboarding:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
