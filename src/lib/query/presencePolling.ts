import { isAuthError } from '$lib/apiError';
import type { PresenceController } from '$lib/presence';

const LIVE_POLL_MS = 2_000;
const SOLO_POLL_MS = 60_000;

interface PollQuery {
  readonly error: unknown;
  readonly isFetching: boolean;
  refetch(options: { cancelRefetch: boolean }): Promise<unknown>;
}

export function startPresencePolling(
  presence: PresenceController,
  query: PollQuery,
  enabled: () => boolean,
): () => void {
  let lastPoll = Date.now();
  const poll = (resume: boolean) => {
    if (document.hidden || !enabled() || isAuthError(query.error)) return;
    const now = Date.now();
    if (!resume && (query.isFetching || (presence.isPaused() && now - lastPoll < SOLO_POLL_MS))) return;
    lastPoll = now;
    void query.refetch({ cancelRefetch: resume });
  };

  // Keep checking at the live cadence so the next heartbeat can restore fast updates.
  // Run outside TanStack's interval so returning after device sleep can restart a stuck fetch.
  const timer = setInterval(() => poll(false), LIVE_POLL_MS);
  const onResume = () => poll(true);
  document.addEventListener('visibilitychange', onResume);
  window.addEventListener('online', onResume);
  return () => {
    clearInterval(timer);
    document.removeEventListener('visibilitychange', onResume);
    window.removeEventListener('online', onResume);
  };
}
