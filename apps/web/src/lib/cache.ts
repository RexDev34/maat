const MAX_CACHE_ENTRIES = 200;
const DATE_TAG = '__maat_date__';
const CACHE_KEY_PREFIX = 'maat_cache_v2_';
const LEGACY_CACHE_KEY_PREFIX = 'maat_cache_';
const DEFAULT_TTL = 5 * 60 * 1000; // 5 minutes in milliseconds

export type CacheStorageMode = 'session' | 'local' | 'memory';

export interface CacheOptions {
  storage?: CacheStorageMode;
  preserveExpired?: boolean;
}

interface CacheItem<T> {
  data: T;
  timestamp: number;
}

const cache = new Map<string, CacheItem<any>>();
const inFlightRequests = new Map<string, Promise<any>>();

let crossTabListenerBound = false;
function ensureCrossTabSync() {
  if (crossTabListenerBound || typeof window === 'undefined') return;
  crossTabListenerBound = true;
  try {
    window.addEventListener('storage', (event: StorageEvent) => {
      if (!event.key) {
        // Storage cleared in another tab
        cache.clear();
        return;
      }
      if (!event.key.startsWith(CACHE_KEY_PREFIX)) return;
      const cacheKey = event.key.slice(CACHE_KEY_PREFIX.length);
      if (event.newValue === null) {
        cache.delete(cacheKey);
      } else {
        try {
          const parsed = parseCache<CacheItem<any>>(event.newValue);
          if (parsed && typeof parsed.timestamp === 'number') {
            setMemoryCache(cacheKey, parsed);
          }
        } catch {
          cache.delete(cacheKey);
        }
      }
    });
  } catch {
    // Ignore environments without window storage events
  }
}

function getWebStorage(mode: CacheStorageMode): Storage | null {
  if (typeof window === 'undefined' || mode === 'memory') return null;
  try {
    return mode === 'local' ? window.localStorage : window.sessionStorage;
  } catch {
    return null;
  }
}

function getAllWebStorages(): Storage[] {
  if (typeof window === 'undefined') return [];
  ensureCrossTabSync();
  const storages: Storage[] = [];
  try {
    if (window.localStorage) storages.push(window.localStorage);
  } catch {}
  try {
    if (window.sessionStorage && window.sessionStorage !== storages[0]) {
      storages.push(window.sessionStorage);
    }
  } catch {}
  return storages;
}

export function stringifyCache(value: unknown): string {
  return JSON.stringify(value, function (_key, val) {
    // JSON.stringify invokes Date.prototype.toJSON before calling the replacer,
    // so check the original property on `this` to tag genuine Date instances.
    const raw = (this as Record<string, unknown> | undefined)?.[_key];
    if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
      return { [DATE_TAG]: raw.toISOString() };
    }
    return val;
  });
}

export function parseCache<T>(raw: string): T {
  return JSON.parse(raw, (_key, val) => {
    if (
      val &&
      typeof val === 'object' &&
      !Array.isArray(val) &&
      typeof val[DATE_TAG] === 'string' &&
      Object.keys(val).length === 1
    ) {
      const parsed = new Date(val[DATE_TAG]);
      if (!Number.isNaN(parsed.getTime())) {
        return parsed;
      }
    }
    return val;
  }) as T;
}

function setMemoryCache<T>(key: string, item: CacheItem<T>) {
  if (cache.has(key)) {
    cache.delete(key);
  } else if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey) cache.delete(oldestKey);
  }
  cache.set(key, item);
}

function evictOldestStorageEntries(storage: Storage, count = 15) {
  try {
    const entries: Array<{ key: string; ts: number }> = [];
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (!k || (!k.startsWith(CACHE_KEY_PREFIX) && !k.startsWith(LEGACY_CACHE_KEY_PREFIX))) {
        continue;
      }
      if (!k.startsWith(CACHE_KEY_PREFIX)) {
        // Always purge legacy v1 keys first
        entries.push({ key: k, ts: 0 });
        continue;
      }
      try {
        const raw = storage.getItem(k);
        const parsed = raw ? (JSON.parse(raw) as { timestamp?: number }) : null;
        entries.push({ key: k, ts: typeof parsed?.timestamp === 'number' ? parsed.timestamp : 0 });
      } catch {
        entries.push({ key: k, ts: 0 });
      }
    }
    entries.sort((a, b) => a.ts - b.ts);
    for (const item of entries.slice(0, count)) {
      storage.removeItem(item.key);
    }
  } catch {
    // Ignore eviction errors
  }
}

function writeStorageItem<T>(key: string, item: CacheItem<T>, mode: CacheStorageMode) {
  const storage = getWebStorage(mode);
  if (!storage) return;
  ensureCrossTabSync();
  const fullKey = `${CACHE_KEY_PREFIX}${key}`;
  const serialized = stringifyCache(item);
  try {
    storage.setItem(fullKey, serialized);
  } catch {
    // Quota exceeded: evict oldest cache entries and retry once
    evictOldestStorageEntries(storage, 20);
    try {
      storage.setItem(fullKey, serialized);
    } catch {
      // Ignore if still unable to store (private browsing or huge payload)
    }
  }
}

function readStorageItem<T>(
  key: string,
  ttl: number,
  preferredMode?: CacheStorageMode,
  preserveExpired = false
): CacheItem<T> | null {
  if (preferredMode === 'memory') return null;

  const storages = preferredMode
    ? ([getWebStorage(preferredMode)].filter(Boolean) as Storage[])
    : getAllWebStorages();

  const fullKey = `${CACHE_KEY_PREFIX}${key}`;
  for (const storage of storages) {
    try {
      const raw = storage.getItem(fullKey);
      if (!raw) continue;
      const item = parseCache<CacheItem<T>>(raw);
      if (Date.now() - item.timestamp < ttl) {
        return item;
      }
      if (!preserveExpired) {
        storage.removeItem(fullKey);
      }
    } catch {
      try {
        storage.removeItem(fullKey);
      } catch {}
    }
  }
  return null;
}

/**
 * Synchronously reads valid cached data (L1 memory or L2 web storage) without triggering a fetch.
 */
export const peekCachedData = <T>(
  key: string,
  ttl: number = DEFAULT_TTL,
  options?: CacheOptions
): T | undefined => {
  if (cache.has(key)) {
    const item = cache.get(key)!;
    if (Date.now() - item.timestamp < ttl) {
      cache.delete(key);
      cache.set(key, item);
      return item.data as T;
    }
    if (!options?.preserveExpired) {
      cache.delete(key);
    }
  }

  const storageItem = readStorageItem<T>(key, ttl, options?.storage, Boolean(options?.preserveExpired));
  if (storageItem) {
    setMemoryCache(key, storageItem);
    return storageItem.data;
  }

  return undefined;
};

/**
 * Gets data from cache if valid, otherwise executes the fetcher function.
 * Features:
 * - In-memory TTL validation with LRU eviction bound (prevents memory leaks)
 * - L2 SessionStorage / LocalStorage persistence across page reloads with Date preservation
 * - In-flight promise deduplication (prevents cache stampede / duplicate concurrent Firestore reads)
 * - Optional forceRefresh to bypass cache
 */
export const getCachedData = async <T>(
  key: string,
  fetcher: () => Promise<T>,
  ttl: number = DEFAULT_TTL,
  forceRefresh: boolean = false,
  options?: CacheOptions
): Promise<T> => {
  const storageMode: CacheStorageMode = options?.storage ?? 'local';

  if (!forceRefresh) {
    const existing = peekCachedData<T>(key, ttl, options);
    if (existing !== undefined) {
      return existing;
    }

    if (inFlightRequests.has(key)) {
      return inFlightRequests.get(key)! as Promise<T>;
    }
  }

  const promise = (async () => {
    try {
      const data = await fetcher();
      const item: CacheItem<T> = { data, timestamp: Date.now() };
      setMemoryCache(key, item);
      writeStorageItem(key, item, storageMode);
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
export const setCachedData = <T>(
  key: string,
  data: T,
  options?: CacheOptions
): void => {
  const storageMode: CacheStorageMode = options?.storage ?? 'local';
  const item: CacheItem<T> = { data, timestamp: Date.now() };
  setMemoryCache(key, item);
  writeStorageItem(key, item, storageMode);
};

/**
 * Patches an existing cached entry in-place (both L1 memory and L2 storage)
 * to avoid purging and re-reading entire collections after mutations.
 * Returns true if an entry existed and was updated, false otherwise.
 */
export const updateCachedData = <T>(
  key: string,
  updater: (current: T) => T,
  options?: CacheOptions & { ttl?: number }
): boolean => {
  const ttl = options?.ttl ?? 60 * 60 * 1000;
  let current: T | undefined;

  if (cache.has(key)) {
    current = cache.get(key)!.data as T;
  } else {
    const fromStorage = readStorageItem<T>(key, ttl, options?.storage);
    if (fromStorage) {
      current = fromStorage.data;
    }
  }

  if (current === undefined) {
    return false;
  }

  const next = updater(current);
  setCachedData(key, next, options);
  return true;
};

/**
 * Invalidates (deletes) any cache entries that start with the given prefix
 * across L1 memory, in-flight requests, sessionStorage, and localStorage.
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
  const storagePrefix = `${CACHE_KEY_PREFIX}${prefix}`;
  for (const storage of getAllWebStorages()) {
    try {
      const toRemove: string[] = [];
      for (let i = 0; i < storage.length; i++) {
        const k = storage.key(i);
        if (k && k.startsWith(storagePrefix)) {
          toRemove.push(k);
        }
      }
      toRemove.forEach((k) => storage.removeItem(k));
    } catch {}
  }
};

/**
 * Clears the entire cache across memory, sessionStorage, and localStorage.
 */
export const clearAllCache = () => {
  cache.clear();
  inFlightRequests.clear();
  for (const storage of getAllWebStorages()) {
    try {
      const toRemove: string[] = [];
      for (let i = 0; i < storage.length; i++) {
        const k = storage.key(i);
        if (k && (k.startsWith(CACHE_KEY_PREFIX) || k.startsWith(LEGACY_CACHE_KEY_PREFIX))) {
          toRemove.push(k);
        }
      }
      toRemove.forEach((k) => storage.removeItem(k));
    } catch {}
  }
};
