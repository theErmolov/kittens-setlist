/**
 * Read-only offline use: once the app is up and online, fetch EVERYTHING it can show (the lists and every setlist and rehearsal in full) into the
 * query cache, which `persist.ts` keeps on the device. A page opened days later without a network then draws from it.
 */
import { onlineManager, type QueryClient } from '@tanstack/svelte-query';
import { musiciansQuery, rehearsalQuery, rehearsalsQuery, setlistsQuery, songsQuery } from './queries';
import { stageSetlistQuery } from './stage';

const CONCURRENCY = 3;
let warmedFor: string | undefined;

/** Fetches what is not yet fresh in this page load; failures are ignored (the next page load tries again). Runs once per user and page load. */
export async function warmOfflineCache(queryClient: QueryClient, user: { id: string; rehearsals: boolean }): Promise<void> {
  if (warmedFor === user.id || !onlineManager.isOnline()) return;
  warmedFor = user.id;
  const startedAt = Date.now();
  const fresh = (key: readonly unknown[]) => (queryClient.getQueryState(key)?.dataUpdatedAt ?? 0) >= startedAt;
  const quietly = <T>(request: Promise<T>): Promise<T | undefined> => request.catch(() => undefined);

  const [setlists, rehearsals] = await Promise.all([
    quietly(queryClient.query(setlistsQuery())),
    user.rehearsals ? quietly(queryClient.query(rehearsalsQuery())) : Promise.resolve(undefined),
    quietly(queryClient.query(songsQuery())),
    quietly(queryClient.query(musiciansQuery())),
  ]);

  const jobs = [
    ...(setlists ?? []).map(sl => ({ key: stageSetlistQuery(sl.id).queryKey, run: () => queryClient.prefetchQuery(stageSetlistQuery(sl.id)) })),
    ...(rehearsals ?? []).map(r => ({ key: rehearsalQuery(r.id).queryKey, run: () => queryClient.prefetchQuery(rehearsalQuery(r.id)) })),
  ].filter(job => !fresh(job.key));
  let next = 0;
  await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
    while (next < jobs.length && onlineManager.isOnline()) await quietly(jobs[next++].run());
  }));
}
