/**
 * Whether the app is online, as TanStack Query's `onlineManager` sees it (`$lib/online` reads it for the UI; queries pause while it is false).
 * The browser's own signal is not enough on a phone: `online`/`offline` events are skipped when the app opens already offline, and a connection
 * can be up with nothing behind it (Wi-Fi without internet, no signal). So three things decide:
 *   0. at start-up the app is OFFLINE until the API has answered (see `setupConnectivity`),
 *   1. `navigator.onLine` events, a request that failed without an answer (`reportNetworkFailure`) and the app coming to the front only START probing the API (`verify`),
 *   2. ONE probe answer = online at once; offline needs several probes in a row without an answer,
 *   3. while offline the API is probed every 100 ms (the next probe starts once the previous one has finished) until an answer comes.
 */
import { browser } from '$app/environment';
import { PUBLIC_API_URL } from '$env/static/public';
import { onlineManager } from '@tanstack/svelte-query';
import { connection } from '$lib/online';

const PROBE_EVERY_MS = 100;
const PROBE_TIMEOUT_MS = 4000;
const OFFLINE_AFTER = 3; // consecutive failed probes before the app goes offline

let apply: ((online: boolean) => void) | undefined;
let probeRun = 0; // id of the running probe loop; 0 = not probing

/** Any HTTP answer (even a 401) proves the server is reachable; `no-cors` keeps the probe independent of CORS. */
async function reachable(): Promise<boolean> {
  try {
    await fetch(`${PUBLIC_API_URL}/auth/me`, { mode: 'no-cors', cache: 'no-store', signal: AbortSignal.timeout(PROBE_TIMEOUT_MS) });
    return true;
  } catch { return false; }
}

function markOnline(): void {
  stopProbing();
  connection.set('online');
  apply?.(true);
}

function markOffline(): void {
  connection.set('offline');
  apply?.(false);
}

/**
 * Looks at the connection until it is settled: ONE answer = online (immediately, and the loop ends); offline only after
 * OFFLINE_AFTER probes in a row without an answer, so a hiccup never flips the app. While offline it keeps probing until an answer comes.
 * Probes run one at a time (a probe may take up to PROBE_TIMEOUT_MS), so requests never pile up while the server is unreachable.
 */
function verify(): void {
  if (probeRun) return;
  const run = probeRun = Date.now() + Math.random();
  void (async () => {
    for (let failures = 0; probeRun === run; ) {
      if (await reachable()) { if (probeRun === run) markOnline(); return; }
      if (probeRun !== run) return;
      if (++failures === OFFLINE_AFTER) markOffline();
      await new Promise(resolve => setTimeout(resolve, PROBE_EVERY_MS));
    }
  })();
}

function stopProbing(): void {
  probeRun = 0;
}

/** A request failed without any answer: check whether the server is really unreachable (offline follows only after several failed probes). */
export function reportNetworkFailure(): void {
  verify();
}

/** A request got an answer: if the app thought it was offline, it is not. */
export function reportReachable(): void {
  if (!onlineManager.isOnline()) markOnline();
}

/** Replaces TanStack's default online detection (events only, online until told otherwise). Call once at start-up. */
export function setupConnectivity(): void {
  if (!browser) return;
  onlineManager.setEventListener(setOnline => {
    apply = setOnline;
    // Pessimistic start: offline until the server has answered. The browser's flag cannot be trusted on a phone (it says «online» on Wi-Fi without internet,
    // or when the app is opened with no signal), and an app that starts offline must look offline from its first screen. On a working connection the probe
    // answers within a moment and the app switches to online before any data is requested.
    apply(false); // pessimistic until the first answer; `connection` stays `checking` until the probes decide
    verify();
    // The service worker knows when this page was opened because the network gave no answer.
    const onWorkerMessage = (e: MessageEvent) => { if (e.data?.type === 'connectivity' && e.data.offline) verify(); };
    const askWorker = () => navigator.serviceWorker?.controller?.postMessage({ type: 'connectivity?' });
    navigator.serviceWorker?.addEventListener('message', onWorkerMessage);
    navigator.serviceWorker?.addEventListener('controllerchange', askWorker);
    askWorker();
    const onOnline = () => { verify(); };
    const onOffline = () => { verify(); };
    const onVisible = () => { if (!document.hidden) verify(); };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      document.removeEventListener('visibilitychange', onVisible);
      navigator.serviceWorker?.removeEventListener('message', onWorkerMessage);
      navigator.serviceWorker?.removeEventListener('controllerchange', askWorker);
      stopProbing();
    };
  });
}
