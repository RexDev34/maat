interface CacheItem<T> {
  data: T;
  timestamp: number;
}

const MAX_CACHE_ENTRIES = 200;
const cache = new Map<string, CacheItem<any>>();
const inFlightRequests = new Map<string, Promise<any>>();
const DEFAULT_TTL = 5 * 60 * 1000; // 5 minutes in milliseconds

function setMemoryCache<T>(key: string, item: CacheItem<T>) {
  if (cache.has(key)) {
    cache.delete(key);
  } else if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey) cache.delete(oldestKey);
  }
  cache.set(key, item);
}

/**
 * Gets data from cache if valid, otherwise executes the fetcher function.
 * Features:
 * - In-memory TTL validation with LRU eviction bound (prevents memory leaks)
 * - L2 SessionStorage persistence across page reloads
 * - In-flight promise deduplication (prevents cache stampede / duplicate concurrent Firestore reads)
 * - Optional forceRefresh to bypass cache
 *
 * @param key Unique key for this data request
 * @param fetcher Async function to fetch data if cache is miss or expired
 * @param ttl Time to live in milliseconds (default: 5 mins)
 * @param forceRefresh Force bypassing the cache and fetching fresh data
 */
export const getCachedData = async <T>(
  key: string, 
  fetcher: () => Promise<T>, 
  ttl: number = DEFAULT_TTL,
  forceRefresh: boolean = false
): Promise<T> => {
  // 1. L1 Memory Cache hit
  if (!forceRefresh && cache.has(key)) {
    const item = cache.get(key)!;
    if (Date.now() - item.timestamp < ttl) {
      // LRU promote
      cache.delete(key);
      cache.set(key, item);
      return item.data;
    } else {
      cache.delete(key);
    }
  }

  // 2. L2 SessionStorage Cache hit (persists across F5 and page reloads)
  if (!forceRefresh && typeof window !== 'undefined') {
    try {
      const raw = sessionStorage.getItem(`maat_cache_${key}`);
      if (raw) {
        const item: CacheItem<T> = JSON.parse(raw);
        if (Date.now() - item.timestamp < ttl) {
          setMemoryCache(key, item); // Promote back to L1 memory with LRU limit
          return item.data;
        } else {
          sessionStorage.removeItem(`maat_cache_${key}`);
        }
      }
    } catch {
      // Ignore parse or storage quota errors
    }
  }

  // 3. Deduplicate in-flight requests for the same key
  if (!forceRefresh && inFlightRequests.has(key)) {
    return inFlightRequests.get(key)! as Promise<T>;
  }

  // 4. Cache miss or force refresh: execute fetcher
  const promise = (async () => {
    try {
      const data = await fetcher();
      const item = { data, timestamp: Date.now() };
      setMemoryCache(key, item);
      if (typeof window !== 'undefined') {
        try {
          sessionStorage.setItem(`maat_cache_${key}`, JSON.stringify(item));
        } catch {
          // Quota exceeded or private browsing
        }
      }
      return data;
    } finally {
      inFlightRequests.delete(key);
    }
  })();

  inFlightRequests.set(key, promise);
  return promise;
};

/**
 * Manually updates or primes a cache entry with fresh data.
 */
export const setCachedData = <T>(key: string, data: T): void => {
  const item = { data, timestamp: Date.now() };
  setMemoryCache(key, item);
  if (typeof window !== 'undefined') {
    try {
      sessionStorage.setItem(`maat_cache_${key}`, JSON.stringify(item));
    } catch {}
  }
};

/**
 * Invalidates (deletes) any cache entries that start with the given prefix.
 * Use this after mutations (create/update/delete) to ensure fresh data on next read.
 * @param prefix The prefix string to match against cache keys
 */
export const invalidateCache = (prefix: string) => {
  for (const key of cache.keys()) {
    if (key.startsWith(prefix)) {
      cache.delete(key);
    }
  }
  for (const key of inFlightRequests.keys()) {
    if (key.startsWith(prefix)) {
      inFlightRequests.delete(key);
    }
  }
  if (typeof window !== 'undefined') {
    try {
      const storagePrefix = `maat_cache_${prefix}`;
      const toRemove: string[] = [];
      for (let i = 0; i < sessionStorage.length; i++) {
        const k = sessionStorage.key(i);
        if (k && k.startsWith(storagePrefix)) {
          toRemove.push(k);
        }
      }
      toRemove.forEach((k) => sessionStorage.removeItem(k));
    } catch {}
  }
};

/**
 * Clears the entire cache.
 */
export const clearAllCache = () => {
  cache.clear();
  inFlightRequests.clear();
  if (typeof window !== 'undefined') {
    try {
      const toRemove: string[] = [];
      for (let i = 0; i < sessionStorage.length; i++) {
        const k = sessionStorage.key(i);
        if (k && k.startsWith('maat_cache_')) {
          toRemove.push(k);
        }
      }
      toRemove.forEach((k) => sessionStorage.removeItem(k));
    } catch {}
  }
};
