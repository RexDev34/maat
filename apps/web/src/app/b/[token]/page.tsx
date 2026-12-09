import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { isValidToken } from '@maat/client-qr';
import { adminDb } from '@/lib/firebase-admin';
import { AppNotice } from '@/components/qr/AppNotice';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Negocio en MAAT',
  robots: { index: false, follow: false },
};

/** Sin la app, el QR de una sucursal abre su tienda publica. Solo se publican datos que ya son publicos. */
async function findSlug(token: string): Promise<string | null> {
  try {
    const idx = await adminDb.doc(`branchQrTokens/${token}`).get();
    if (!idx.exists) return null;
    const businessId = String(idx.data()?.businessId || '');
    if (!businessId) return null;
    const profile = await adminDb.collection('publicProfiles').where('businessId', '==', businessId).limit(1).get();
    const slug = profile.empty ? null : profile.docs[0]!.data().slug;
    return typeof slug === 'string' && /^[a-z0-9-]+$/i.test(slug) ? slug : null;
  } catch {
    return null;
  }
}

export default async function BranchQrPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const slug = isValidToken(token) ? await findSlug(token) : null;
  if (slug) redirect(`/store/${slug}`);
  return (
    <AppNotice
      title="Abre este negocio en la app MAAT"
      message="Escanea este código desde la app MAAT para ver el perfil del negocio."
    />
  );
}
