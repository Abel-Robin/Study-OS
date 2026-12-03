import "server-only";

interface Entry {
  at: number;
  value: unknown;
}

const store = new Map<string, Entry>();
const inflight = new Map<string, Promise<unknown>>();

/**
 * Bumped on every write. A loader that started before a write must not store
 * its (now stale) result, so it compares the generation on completion.
 */
let generation = 0;

/**
 * Reuses a read across requests for `ttlMs`. This is process-local on purpose:
 * every write in the app runs in this process and calls `invalidateReadCache`,
 * so a student always sees their own write on the very next render instead of
 * waiting for a TTL (Next's unstable_cache is not cleared by revalidatePath).
 */
export async function cachedRead<T>(
  key: string,
  ttlMs: number,
  load: () => Promise<T>,
): Promise<T> {
  const hit = store.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.value as T;

  const pending = inflight.get(key);
  if (pending) return pending as Promise<T>;

  const startedAt = generation;
  const promise = (async () => {
    try {
      const value = await load();
      if (startedAt === generation) {
        store.set(key, { at: Date.now(), value });
      }
      return value;
    } finally {
      inflight.delete(key);
    }
  })();

  inflight.set(key, promise);
  return promise as Promise<T>;
}

/** Drops every cached read. Called after each write statement. */
export function invalidateReadCache(): void {
  generation += 1;
  store.clear();
  inflight.clear();
}
