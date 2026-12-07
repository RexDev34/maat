interface ServerCacheEntry<T> {
  data: T;
  expiresAt: number;
}

const MAX_ENTRIES = 500;
const serverCache = new Map<string, ServerCacheEntry<any>>();
const inFlightRequests = new Map<string, Promise<any>>();

function setBoundedEntry<T>(key: string, entry: ServerCacheEntry<T>): void {
  if (serverCache.has(key)) {
    serverCache.delete(key);
  } else if (serverCache.size >= MAX_ENTRIES) {
    const oldestKey = serverCache.keys().next().value;
    if (oldestKey) {
      serverCache.delete(oldestKey);
    }
  }
  serverCache.set(key, entry);
}

/**
 * Warm-instance bounded LRU + TTL cache with in-flight deduplication for Cloud Functions.
 * Use ONLY for read-only / low-churn metadata, never for permissions, balances, or checkout stock.
 */
export async function getServerCached<T>(
  key: string,
  fetcher: () => Promise<T>,
  ttlMs: number
): Promise<T> {
  const existing = serverCache.get(key);
  if (existing) {
    if (Date.now() < existing.expiresAt) {
      serverCache.delete(key);
      serverCache.set(key, existing);
      return existing.data as T;
    }
    serverCache.delete(key);
  }

  if (inFlightRequests.has(key)) {
    return inFlightRequests.get(key)! as Promise<T>;
  }

  const promise = (async () => {
    try {
      const data = await fetcher();
      setBoundedEntry(key, { data, expiresAt: Date.now() + ttlMs });
      return data;
    } finally {
      inFlightRequests.delete(key);
    }
  })();

  inFlightRequests.set(key, promise);
  return promise;
}

export function setServerCached<T>(key: string, data: T, ttlMs: number): void {
  setBoundedEntry(key, { data, expiresAt: Date.now() + ttlMs });
}

export function invalidateServerCache(prefix: string): void {
  for (const key of serverCache.keys()) {
    if (key.startsWith(prefix)) {
      serverCache.delete(key);
    }
  }
  for (const key of inFlightRequests.keys()) {
    if (key.startsWith(prefix)) {
      inFlightRequests.delete(key);
    }
  }
}

export function clearServerCache(): void {
  serverCache.clear();
  inFlightRequests.clear();
}
