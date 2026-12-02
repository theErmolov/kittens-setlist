/**
 * Whether the app is online, as TanStack Query's `onlineManager` sees it (`$lib/online` reads it for the UI; queries pause while it is false).
 * The browser's own signal is not enough on a phone: `online`/`offline` events are skipped when the app opens already offline, and a connection
 * can be up with nothing behind it (Wi-Fi without internet, no signal). So three things decide:
 *   0. at start-up the app is OFFLINE until the API has answered (see `setupConnectivity`),
 *   1. `navigator.onLine` and its events (the quick path),
 *   2. a request that failed without an answer (`reportNetworkFailure`) marks the app offline,
 *   3. while offline the API is probed every few seconds (and when the app comes to the front, or the browser says «online»): any answer = online.
 */
import { browser } from '$app/environment';
import { PUBLIC_API_URL } from '$env/static/public';
import { onlineManager } from '@tanstack/svelte-query';
import { connection } from '$lib/online';

const PROBE_EVERY_MS = 5000;
const PROBE_TIMEOUT_MS = 4000;

let apply: ((online: boolean) => void) | undefined;
let probeTimer: ReturnType<typeof setInterval> | undefined;

/** Any HTTP answer (even a 401) proves the server is reachable; `no-cors` keeps the probe independent of CORS. */
async function reachable(): Promise<boolean> {
  try {
    await fetch(`${PUBLIC_API_URL}/auth/me`, { mode: 'no-cors', cache: 'no-store', signal: AbortSignal.timeout(PROBE_TIMEOUT_MS) });
    return true;
  } catch { return false; }
}

async function verify(): Promise<void> {
  if (await reachable()) markOnline(); else markOffline();
}

function markOnline(): void {
  stopProbing();
  connection.set('online');
  apply?.(true);
}

/** `certain`: offline is proven (the browser says so, the server did not answer, a request failed); the start-up guess is not. */
function markOffline(certain = true): void {
  if (certain) connection.set('offline');
  apply?.(false);
  probeTimer ??= setInterval(() => { void verify(); }, PROBE_EVERY_MS);
}

function stopProbing(): void {
  clearInterval(probeTimer);
  probeTimer = undefined;
}

/** A request failed without any answer: the server cannot be reached. */
export function reportNetworkFailure(): void {
  if (onlineManager.isOnline()) markOffline();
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
    markOffline(!navigator.onLine); // the browser's «offline» is reliable, its «online» is not
    void verify();
    // The service worker knows when this page was opened because the network gave no answer.
    const onWorkerMessage = (e: MessageEvent) => { if (e.data?.type === 'connectivity' && e.data.offline) markOffline(); };
    const askWorker = () => navigator.serviceWorker?.controller?.postMessage({ type: 'connectivity?' });
    navigator.serviceWorker?.addEventListener('message', onWorkerMessage);
    navigator.serviceWorker?.addEventListener('controllerchange', askWorker);
    askWorker();
    const onOnline = () => { void verify(); };
    const onOffline = () => { markOffline(); };
    const onVisible = () => { if (!document.hidden) void verify(); };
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
