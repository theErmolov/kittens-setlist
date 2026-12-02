/// <reference lib="webworker" />
/// <reference types="@sveltejs/kit" />
import { build, files, version } from '$service-worker';

const worker = self as unknown as ServiceWorkerGlobalScope;
// What the build's `$service-worker` `base` is (the dev module does not export it): the folder this script is served from.
const base = location.pathname.split('/').slice(0, -1).join('/');
const CACHE_NAME = `cache-${version}`;
const NAVIGATION_TIMEOUT_MS = 3000;

/** When the last page request got no answer and the saved app was opened instead (0 = it was answered): the page asks about it at start-up. */
let openedFromCacheAt = 0;

const ASSETS = [
	...build, // the app itself
	...files,  // everything in `static`
	...(import.meta.env.DEV ? [] : [`${base}/200.html`]) // SvelteKit SPA fallback shell (only exists in the built site)
];

worker.addEventListener('install', (event) => {
	// Create a new cache and add all files to it
	async function addFilesToCache() {
		const cache = await caches.open(CACHE_NAME);
		await cache.addAll(ASSETS);
	}

	// A new app version takes over at once (not when the last tab closes): its `activate` below drops the previous version's files, so nothing old stays on the device.
	event.waitUntil(addFilesToCache().then(() => worker.skipWaiting()));
});

worker.addEventListener('activate', (event) => {
	// Remove previous cached data from disk
	async function deleteOldCaches() {
		for (const key of await caches.keys()) {
			if (key !== CACHE_NAME) await caches.delete(key);
		}
	}

	event.waitUntil(deleteOldCaches().then(() => worker.clients.claim()));
});

worker.addEventListener('fetch', (event) => {
	// ignore POST requests etc
	if (event.request.method !== 'GET') return;
	// The app (this origin) is cached here; API data is not: TanStack Query keeps it (src/lib/query/persist.ts), per user and dropped on logout.
	if (new URL(event.request.url).origin !== location.origin) return;

	async function respond() {
		const url = new URL(event.request.url);
		const cache = await caches.open(CACHE_NAME);

		// Avoid caching chrome-extension:// or other custom protocols
		if (!url.protocol.startsWith('http')) return fetch(event.request);

		// If it's a navigation request (page refresh/URL entry), try network first, fallback to SPA shell 200.html
		if (event.request.mode === 'navigate') {
			try {
				// A bad connection (signal, but no internet) makes a request hang for a minute: give up after a few seconds and open the saved app.
				const response = await Promise.race([
					fetch(event.request),
					new Promise<never>((_, reject) => setTimeout(() => reject(new Error('navigation timeout')), NAVIGATION_TIMEOUT_MS)),
				]);
				if (response instanceof Response) {
					openedFromCacheAt = 0;
					return response;
				}
			} catch (err) {
				const response = await cache.match(`${base}/200.html`);
				if (response) {
					openedFromCacheAt = Date.now();
					return response;
				}
			}
		}

		// `build`/`files` can always be served from the cache
		if (ASSETS.includes(url.pathname)) {
			const response = await cache.match(url.pathname);
			if (response) {
				return response;
			}
		}

		// for everything else, try the network first, but
		// fall back to the cache if we're offline
		try {
			const response = await fetch(event.request);

			// if we're offline, fetch can return a value that is not a Response
			// instead of throwing - and we can't pass this non-Response to respondWith
			if (!(response instanceof Response)) {
				throw new Error('invalid response from fetch');
			}

			if (response.status === 200 && !response.headers.get('cache-control')?.includes('no-store')) {
				cache.put(event.request, response.clone());
			}

			return response;
		} catch (err) {
			const response = await cache.match(event.request);
			if (response) {
				return response;
			}

			// if there's no cache, then just error out
			// as there is nothing we can do to respond to this request
			throw err;
		}
	}

	event.respondWith(respond());
});

// The app cannot know it was opened offline by itself (the browser's online flag is unreliable on phones), but this worker does: the page request
// got no answer. The page asks at start-up (`connectivity.ts`) and starts in offline mode at once instead of after its own probe.
worker.addEventListener('message', (event) => {
	if (event.data?.type !== 'connectivity?') return;
	event.source?.postMessage({ type: 'connectivity', offline: openedFromCacheAt > 0 && Date.now() - openedFromCacheAt < 60_000 });
});
