import { db } from './firebase';
import {
  collection,
  getCountFromServer,
  getDocs,
  limit,
  orderBy,
  query,
  startAfter,
  Timestamp,
  where,
  DocumentSnapshot,
  QueryDocumentSnapshot,
} from 'firebase/firestore';
import { getCachedData, peekCachedData, setCachedData } from './cache';

export interface CursorPage<T> {
  items: T[];
  lastDoc: DocumentSnapshot | null;
  hasMore: boolean;
}

interface DeltaSyncMeta {
  lastSyncedAtMs: number;
  lastFullSyncAtMs: number;
  maxLimit: number;
}

const DEFAULT_FULL_SYNC_INTERVAL_MS = 2 * 60 * 60 * 1000; // Full integrity refresh every 2 hours
const DELTA_CLOCK_SKEW_BUFFER_MS = 10_000; // 10s safety buffer against clock skew

/**
 * Fetches a Firestore collection using TTL cache + incremental Delta Sync (`updatedAt > lastSyncedAt`).
 *
 * Integrity guarantee:
 * 1. Within `ttlMs`: 0 Firestore reads (returns localStorage/memory cache immediately).
 * 2. After `ttlMs` (and within `fullSyncIntervalMs`): runs `getCountFromServer` (1 read) +
 *    `where('updatedAt', '>', lastSyncedAt)` (only modified/added docs).
 *    - Merges deltas into cached list by `id`.
 *    - If server document count does NOT match the merged local count (e.g. a hard delete occurred
 *      on another device), automatically falls back to a full sync so deleted items never linger!
 * 3. After `fullSyncIntervalMs` or on cold start: performs a full collection fetch and records metadata.
 */
export async function fetchCollectionWithDeltaSync<T extends { id?: string }>(params: {
  cacheKey: string;
  collectionPath: string;
  maxLimit: number;
  orderByField: string;
  orderDirection: 'asc' | 'desc';
  ttlMs: number;
  fullSyncIntervalMs?: number;
  mapDoc: (docSnap: QueryDocumentSnapshot) => T;
  sortItems?: (items: T[]) => T[];
}): Promise<T[]> {
  const {
    cacheKey,
    collectionPath,
    maxLimit,
    orderByField,
    orderDirection,
    ttlMs,
    fullSyncIntervalMs = DEFAULT_FULL_SYNC_INTERVAL_MS,
    mapDoc,
    sortItems,
  } = params;

  const metaKey = `${cacheKey}__delta_meta`;

  // Fast path: fresh within TTL (0 Firestore reads)
  const fresh = peekCachedData<T[]>(cacheKey, ttlMs, {
    storage: 'local',
    preserveExpired: true,
  });
  if (fresh !== undefined) {
    return fresh;
  }

  // Capture slightly stale snapshot BEFORE getCachedData clears expired entry
  const previousItems = peekCachedData<T[]>(cacheKey, fullSyncIntervalMs, {
    storage: 'local',
    preserveExpired: true,
  });
  const previousMeta = peekCachedData<DeltaSyncMeta>(metaKey, fullSyncIntervalMs, {
    storage: 'local',
    preserveExpired: true,
  });

  return getCachedData<T[]>(
    cacheKey,
    async () => {
      const colRef = collection(db, collectionPath);
      const nowMs = Date.now();

      const canAttemptDelta =
        Array.isArray(previousItems) &&
        previousMeta &&
        previousMeta.maxLimit >= maxLimit &&
        previousItems.length < maxLimit &&
        nowMs - previousMeta.lastFullSyncAtMs < fullSyncIntervalMs &&
        previousMeta.lastSyncedAtMs > 0;

      if (canAttemptDelta && previousItems && previousMeta) {
        try {
          const sinceTimestamp = Timestamp.fromMillis(
            Math.max(0, previousMeta.lastSyncedAtMs - DELTA_CLOCK_SKEW_BUFFER_MS)
          );
          const [countSnap, deltaSnap] = await Promise.all([
            getCountFromServer(colRef),
            getDocs(
              query(
                colRef,
                where('updatedAt', '>', sinceTimestamp),
                orderBy('updatedAt', 'desc'),
                limit(Math.min(maxLimit, 100))
              )
            ),
          ]);

          const serverCount = countSnap.data().count;
          const byId = new Map<string, T>();
          for (const item of previousItems) {
            if (item.id) byId.set(item.id, item);
          }
          for (const docSnap of deltaSnap.docs) {
            const mapped = mapDoc(docSnap);
            if (mapped.id) {
              byId.set(mapped.id, mapped);
            }
          }

          // Only accept delta result if total count matches server (guarantees zero stale deleted docs)
          if (byId.size === serverCount) {
            const merged = Array.from(byId.values());
            const sorted = sortItems ? sortItems(merged) : merged;
            setCachedData<DeltaSyncMeta>(
              metaKey,
              {
                lastSyncedAtMs: nowMs,
                lastFullSyncAtMs: previousMeta.lastFullSyncAtMs,
                maxLimit,
              },
              { storage: 'local' }
            );
            return sorted;
          }
        } catch {
          // Index missing or transient count/delta failure: fall back cleanly to full sync
        }
      }

      // Full sync
      const fullQuery = query(colRef, orderBy(orderByField, orderDirection), limit(maxLimit));
      const snapshot = await getDocs(fullQuery);
      const items = snapshot.docs.map(mapDoc);
      setCachedData<DeltaSyncMeta>(
        metaKey,
        {
          lastSyncedAtMs: nowMs,
          lastFullSyncAtMs: nowMs,
          maxLimit,
        },
        { storage: 'local' }
      );
      return items;
    },
    ttlMs,
    false,
    { storage: 'local' }
  );
}

/**
 * Generic cursor-paginated Firestore collection fetcher (`startAfter` + `limit(pageSize + 1)`).
 */
export async function fetchCollectionPage<T>(params: {
  collectionPath: string;
  orderByField: string;
  orderDirection: 'asc' | 'desc';
  pageSize?: number;
  cursor?: DocumentSnapshot | null;
  mapDoc: (docSnap: QueryDocumentSnapshot) => T;
}): Promise<CursorPage<T>> {
  const pageSize = Math.min(Math.max(params.pageSize ?? 25, 1), 100);
  const colRef = collection(db, params.collectionPath);
  const constraints: any[] = [
    orderBy(params.orderByField, params.orderDirection),
    limit(pageSize + 1),
  ];
  if (params.cursor) {
    constraints.splice(1, 0, startAfter(params.cursor));
  }

  const snap = await getDocs(query(colRef, ...constraints));
  const hasMore = snap.docs.length > pageSize;
  const pageDocs = hasMore ? snap.docs.slice(0, pageSize) : snap.docs;

  return {
    items: pageDocs.map(params.mapDoc),
    lastDoc: pageDocs.length > 0 ? pageDocs[pageDocs.length - 1] : null,
    hasMore,
  };
}
