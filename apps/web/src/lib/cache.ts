interface CacheItem<T> {
  data: T;
  timestamp: number;
}

const cache = new Map<string, CacheItem<any>>();
const DEFAULT_TTL = 5 * 60 * 1000; // 5 minutes in milliseconds

/**
 * Gets data from cache if valid, otherwise executes the fetcher function.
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
  if (!forceRefresh && cache.has(key)) {
    const item = cache.get(key)!;
    if (Date.now() - item.timestamp < ttl) {
      // Cache hit
      return item.data;
    } else {
      // Cache expired
      cache.delete(key);
    }
  }

  // Cache miss or force refresh
  const data = await fetcher();
  cache.set(key, { data, timestamp: Date.now() });
  return data;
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
};

/**
 * Clears the entire cache.
 */
export const clearAllCache = () => {
  cache.clear();
};
