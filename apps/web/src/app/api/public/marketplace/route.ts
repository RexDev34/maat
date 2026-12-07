import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { db } from '@/lib/firebase';
import { collection, getDocs, limit, query } from 'firebase/firestore';

const CACHE_TTL_MS = 3 * 60_000;
let cachedList: { items: Array<Record<string, unknown>>; expiresAt: number } | null = null;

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

export async function GET() {
  try {
    const now = Date.now();
    if (cachedList && now < cachedList.expiresAt) {
      return NextResponse.json(
        { items: cachedList.items },
        {
          headers: {
            'Cache-Control': 'public, max-age=60, s-maxage=300, stale-while-revalidate=600',
          },
        }
      );
    }

    let items: Array<Record<string, unknown>> = [];
    if (adminDb) {
      const snap = await adminDb.collection('publicProfiles').limit(100).get();
      items = snap.docs.map((d) => ({
        id: d.id,
        ...(serializeValue(d.data()) as Record<string, unknown>),
      }));
    } else {
      const snap = await getDocs(query(collection(db, 'publicProfiles'), limit(100)));
      items = snap.docs.map((d) => ({
        id: d.id,
        ...(serializeValue(d.data()) as Record<string, unknown>),
      }));
    }

    cachedList = { items, expiresAt: now + CACHE_TTL_MS };

    return NextResponse.json(
      { items },
      {
        headers: {
          'Cache-Control': 'public, max-age=60, s-maxage=300, stale-while-revalidate=600',
        },
      }
    );
  } catch (err) {
    console.error('Error serving cached marketplace directory:', err);
    return NextResponse.json({ error: 'Unable to load marketplace' }, { status: 500 });
  }
}
