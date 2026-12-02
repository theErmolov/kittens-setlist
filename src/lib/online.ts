import { readable } from 'svelte/store';
import { onlineManager } from '@tanstack/svelte-query';

/** Shown instead of (or before) the icon of a control that needs a connection while there is none. */
export const OFFLINE_ICON = '⛓️‍💥';

/** Whether the browser has a connection (TanStack Query's own view, so it matches when queries pause and resume). */
export const online = readable(true, set => {
  set(onlineManager.isOnline());
  return onlineManager.subscribe(set);
});
