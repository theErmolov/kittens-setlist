/**
 * Keeps the catalog data (songs, setlists, rehearsals, musicians) in IndexedDB, so a page reload shows the previous data at once
 * while TanStack Query fetches the latest in the background (see `PersistQueryClientProvider` in `+layout.svelte`).
 * The cache is dropped on logout, when the login token changes and on every new app version (data shapes may differ).
 * `offline.ts` fills it with everything the app can show.
 */
import { browser, version } from '$app/environment';
import type { Persister, PersistedClient } from '@tanstack/query-persist-client-core';
import type { QueryClient } from '@tanstack/svelte-query';
import { getToken } from '$lib/auth';

const DB_NAME = 'kittens-query-cache';
const STORE = 'cache';
const KEY = 'client';
const WRITE_DELAY_MS = 1000;
const RESTORE_TIMEOUT_MS = 3000;
// Offline use must survive days (a gig, a rehearsal room without signal); a new app version drops it anyway (`buster`).
const MAX_AGE_MS = 365 * 24 * 3600 * 1000;

/** Only these resources (and the current user, below) are kept on the device: nothing about other people, finances, audit or presence.
 *  Inventory is kept so gear can be looked up by its label at a venue without a connection. */
const PERSISTED_ROOTS = new Set(['musicians', 'songs', 'setlists', 'rehearsals', 'inventory']);

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = action(db.transaction(STORE, mode).objectStore(STORE));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally { db.close(); }
}

let timer: ReturnType<typeof setTimeout> | undefined;
let latest: PersistedClient | undefined;

/**
 * A refresh that failed (API down, bad connection, timeout) leaves the query in the `error` state WITH its data. It is kept like any other:
 * dropping it would erase the data from the device at the next save, exactly when it is needed. It is saved as a success, so it restores cleanly.
 */
function withSuccessState(client: PersistedClient): PersistedClient {
  return {
    ...client,
    clientState: {
      ...client.clientState,
      queries: client.clientState.queries.map(q => (q.state.status === 'error' && q.state.data !== undefined
        ? { ...q, state: { ...q.state, status: 'success' as const, error: null, fetchStatus: 'idle' as const, fetchFailureCount: 0, fetchFailureReason: null } }
        : q)),
    },
  };
}

export const idbPersister: Persister = {
  // Writes are batched: the cache changes on every poll and mutation.
  persistClient(client) {
    latest = withSuccessState(client);
    clearTimeout(timer);
    // Copying the whole cache into IndexedDB costs main-thread time (megabytes): do it when the app is idle, never in the middle of a tab click.
    timer = setTimeout(() => {
      const write = () => { if (latest) void run('readwrite', s => s.put(latest, KEY)).catch(() => {}); };
      if ('requestIdleCallback' in window) requestIdleCallback(write, { timeout: 5000 }); else write();
    }, WRITE_DELAY_MS);
  },
  // A stuck IndexedDB (it happens on phones) must not hold the whole app back: after a few seconds it starts without the saved data.
  restoreClient: () => Promise.race([
    run<PersistedClient | undefined>('readonly', s => s.get(KEY)),
    new Promise<undefined>(resolve => setTimeout(() => resolve(undefined), RESTORE_TIMEOUT_MS)),
  ]),
  removeClient: () => { clearTimeout(timer); latest = undefined; return run('readwrite', s => s.delete(KEY)).then(() => undefined); },
};

/** A short fingerprint of the login token: another account (or a fresh login) never sees the previous one's data. */
function fingerprint(token: string | null): string {
  let hash = 5381;
  for (const char of token ?? '') hash = ((hash << 5) + hash + char.charCodeAt(0)) | 0;
  return (hash >>> 0).toString(36);
}

/**
 * After a restore: mark the restored data stale. What is on screen refetches in the background (the old data stays until the new one arrives,
 * `isPending` is false throughout); everything else refetches when it is next used. `cancelRefetch: false` leaves requests already in flight alone.
 */
export function refreshRestored(queryClient: QueryClient): Promise<void> {
  return queryClient.invalidateQueries({ predicate: q => PERSISTED_ROOTS.has(String(q.queryKey[0])) }, { cancelRefetch: false });
}

export const persistOptions = {
  persister: idbPersister,
  maxAge: MAX_AGE_MS,
  buster: browser ? `${version}:${fingerprint(getToken())}` : version,
  dehydrateOptions: {
    shouldDehydrateQuery: (query: { queryKey: readonly unknown[]; state: { status: string; data: unknown } }) => {
      if (query.state.data === undefined) return false; // nothing to keep (a failed first load); a failed REFRESH still has its data
      // The logged-in user too (a real one, not «logged out»): the pages can then draw right away instead of waiting for `/auth/me`, which refreshes in the background.
      if (query.queryKey[0] === 'auth') return query.queryKey[1] === 'me' && !!query.state.data;
      return PERSISTED_ROOTS.has(String(query.queryKey[0]));
    },
  },
};
