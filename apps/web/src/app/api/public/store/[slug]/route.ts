import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { db } from '@/lib/firebase';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  where,
} from 'firebase/firestore';

const STORE_CACHE_TTL_MS = 2 * 60_000;
const MAX_STORE_CACHE = 100;
const storeCache = new Map<string, { payload: Record<string, unknown>; expiresAt: number }>();

function serializeValue(val: unknown): unknown {
  if (val === null || val === undefined) return val;
  if (val instanceof Date) return val.toISOString();
  if (typeof val === 'object' && typeof (val as { toDate?: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  if (Array.isArray(val)) return val.map(serializeValue);
  if (typeof val === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      out[k] = serializeValue(v);
    }
    return out;
  }
  return val;
}

function setStoreCache(slug: string, payload: Record<string, unknown>) {
  if (storeCache.has(slug)) {
    storeCache.delete(slug);
  } else if (storeCache.size >= MAX_STORE_CACHE) {
    const oldest = storeCache.keys().next().value;
    if (oldest) storeCache.delete(oldest);
  }
  storeCache.set(slug, { payload, expiresAt: Date.now() + STORE_CACHE_TTL_MS });
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await params;
    const cleanSlug = decodeURIComponent(slug || '').trim();
    if (!cleanSlug) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }

    const cached = storeCache.get(cleanSlug);
    if (cached && Date.now() < cached.expiresAt) {
      return NextResponse.json(cached.payload, {
        headers: {
          'Cache-Control': 'public, max-age=60, s-maxage=300, stale-while-revalidate=600',
        },
      });
    }

    let profileDocId: string | null = null;
    let profileData: Record<string, unknown> | null = null;

    if (adminDb) {
      const direct = await adminDb.collection('publicProfiles').doc(cleanSlug).get();
      if (direct.exists) {
        profileDocId = direct.id;
        profileData = serializeValue(direct.data()) as Record<string, unknown>;
      } else {
        const byId = await adminDb
          .collection('publicProfiles')
          .where('businessId', '==', cleanSlug)
          .limit(1)
          .get();
        if (!byId.empty) {
          profileDocId = byId.docs[0].id;
          profileData = serializeValue(byId.docs[0].data()) as Record<string, unknown>;
        }
      }
    } else {
      const direct = await getDoc(doc(db, 'publicProfiles', cleanSlug));
      if (direct.exists()) {
        profileDocId = direct.id;
        profileData = serializeValue(direct.data()) as Record<string, unknown>;
      } else {
        const byId = await getDocs(
          query(collection(db, 'publicProfiles'), where('businessId', '==', cleanSlug), limit(1))
        );
        if (!byId.empty) {
          profileDocId = byId.docs[0].id;
          profileData = serializeValue(byId.docs[0].data()) as Record<string, unknown>;
        }
      }
    }

    if (!profileDocId || !profileData) {
      return NextResponse.json({ error: 'Store not found' }, { status: 404 });
    }

    const businessId = String(profileData.businessId || profileDocId);
    let products: Array<Record<string, unknown>> = [];
    let services: Array<Record<string, unknown>> = [];
    let reviews: Array<Record<string, unknown>> = [];

    if (adminDb) {
      const [prodSnap, svcSnap, revSnap] = await Promise.all([
        adminDb.collection(`publicCatalog/${businessId}/items`).limit(100).get(),
        adminDb.collection(`publicCatalog/${businessId}/services`).limit(50).get(),
        adminDb
          .collection(`businesses/${businessId}/reviews`)
          .orderBy('createdAt', 'desc')
          .limit(30)
          .get(),
      ]);

      products = prodSnap.docs.map((d) => ({
        id: d.id,
        ...(serializeValue(d.data()) as Record<string, unknown>),
      }));
      services = svcSnap.docs.map((d) => ({
        id: d.id,
        ...(serializeValue(d.data()) as Record<string, unknown>),
      }));
      reviews = revSnap.docs.map((d) => ({
        id: d.id,
        ...(serializeValue(d.data()) as Record<string, unknown>),
      }));
    } else {
      const [prodSnap, svcSnap, revSnap] = await Promise.all([
        getDocs(query(collection(db, `publicCatalog/${businessId}/items`), limit(100))),
        getDocs(query(collection(db, `publicCatalog/${businessId}/services`), limit(50))),
        getDocs(
          query(
            collection(db, `businesses/${businessId}/reviews`),
            orderBy('createdAt', 'desc'),
            limit(30)
          )
        ),
      ]);

      products = prodSnap.docs.map((d) => ({
        id: d.id,
        ...(serializeValue(d.data()) as Record<string, unknown>),
      }));
      services = svcSnap.docs.map((d) => ({
        id: d.id,
        ...(serializeValue(d.data()) as Record<string, unknown>),
      }));
      reviews = revSnap.docs.map((d) => ({
        id: d.id,
        ...(serializeValue(d.data()) as Record<string, unknown>),
      }));
    }

    const payload = {
      profile: { id: profileDocId, ...profileData },
      products,
      services,
      reviews,
    };

    setStoreCache(cleanSlug, payload);

    return NextResponse.json(payload, {
      headers: {
        'Cache-Control': 'public, max-age=60, s-maxage=300, stale-while-revalidate=600',
      },
    });
  } catch (err) {
    console.error('Error serving cached public storefront bundle:', err);
    return NextResponse.json({ error: 'Unable to load storefront' }, { status: 500 });
  }
}
