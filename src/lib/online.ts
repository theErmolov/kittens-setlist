import { readable, writable } from 'svelte/store';
import { onlineManager } from '@tanstack/svelte-query';

/** Shown instead of (or before) the icon of a control that needs a connection while there is none. */
export const OFFLINE_ICON = '⛓️‍💥';

/** Whether the browser has a connection (TanStack Query's own view, so it matches when queries pause and resume). */
export const online = readable(true, set => {
  set(onlineManager.isOnline());
  return onlineManager.subscribe(set);
});

/**
 * What the app KNOWS about the connection: `checking` until the first answer (or proof of no connection) arrives, then `online` or `offline`.
 * `online` above is pessimistic during `checking` (controls that need a connection stay disabled); this one is for what to SHOW instead of data:
 * a loader while checking, the offline icon only once offline is certain.
 */
export const connection = writable<'checking' | 'online' | 'offline'>('checking');
