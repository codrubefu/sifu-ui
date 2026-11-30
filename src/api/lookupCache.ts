// In-memory cache for reference lists (locations, services, groups, categories...) that many
// screens load on mount but that change rarely. Memory only (never localStorage): responses
// depend on the tenant and the signed-in user's rights. Entries expire after LOOKUP_TTL_MS, are
// dropped by `invalidateLookup` after a mutation and wiped by `clearLookupCache` when the token
// changes (login/logout/401). Concurrent callers share the same in-flight request; a failed
// request is not cached. Cached arrays are shared between consumers: treat them as read-only.

type LookupParams = Record<string, string | number | undefined>;

type Entry = {
  promise: Promise<unknown>;
  value?: unknown;
  expiresAt: number;
};

export const LOOKUP_TTL_MS = 5 * 60 * 1000;

const entries = new Map<string, Entry>();

// Mutating one of these resources can change the lists cached under the others.
const RELATED_RESOURCES: Record<string, string[]> = {
  users: ['users', 'admins', 'administrators'],
  admins: ['users', 'admins', 'administrators'],
  administrators: ['users', 'admins', 'administrators'],
};

function cacheKey(resource: string, variant: string, params: LookupParams) {
  const query = Object.entries(params)
    .filter(([, value]) => value !== undefined && value !== '')
    .map(([key, value]) => `${key}=${String(value)}`)
    .sort()
    .join('&');
  return `${resource}|${variant}|${query}`;
}

// `variant` separates differently shaped responses of the same resource (e.g. array vs paginated).
export function cachedLookup<T>(resource: string, params: LookupParams, loader: () => Promise<T>, variant = 'list'): Promise<T> {
  const key = cacheKey(resource, variant, params);
  const existing = entries.get(key);
  if (existing && existing.expiresAt > Date.now()) return existing.promise as Promise<T>;

  const entry: Entry = { promise: Promise.resolve(), expiresAt: Number.POSITIVE_INFINITY };
  entry.promise = loader().then(
    (value) => {
      // Ignore results of requests that were invalidated/cleared while in flight.
      if (entries.get(key) === entry) {
        entry.value = value;
        entry.expiresAt = Date.now() + LOOKUP_TTL_MS;
      }
      return value;
    },
    (error: unknown) => {
      if (entries.get(key) === entry) entries.delete(key);
      throw error;
    },
  );
  entries.set(key, entry);
  return entry.promise as Promise<T>;
}

// Synchronous read of an already resolved, non-expired entry (for initial component state).
export function peekLookup<T>(resource: string, params: LookupParams, variant = 'list'): T | undefined {
  const entry = entries.get(cacheKey(resource, variant, params));
  if (!entry || !('value' in entry) || entry.expiresAt <= Date.now()) return undefined;
  return entry.value as T;
}

export function invalidateLookup(...resources: string[]) {
  const targets = new Set(resources.flatMap((resource) => {
    const root = resource.replace(/^\//, '').split(/[/?]/)[0];
    return RELATED_RESOURCES[root] ?? [root];
  }));
  for (const key of entries.keys()) {
    if (targets.has(key.slice(0, key.indexOf('|')))) entries.delete(key);
  }
}

export function clearLookupCache() {
  entries.clear();
}
