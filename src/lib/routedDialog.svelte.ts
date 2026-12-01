import { untrack } from 'svelte';
import { browser } from '$app/environment';
import { page } from '$app/state';
import { afterNavigate, pushState, replaceState } from '$app/navigation';

/**
 * Keeps a dialog in the URL as `?<param>=<id>`: opening it adds a history entry (so the back button closes it and the link can be shared
 * or reloaded), closing it takes the parameter out again. Call it while a component initialises.
 *
 *   routedDialog('song', { get: () => $editingSongId, set: id => actions.setEditingSong(id) });
 */
export function routedDialog(param: string, dialog: { get: () => string | null; set: (id: string | null) => void }): void {
  const inUrl = () => new URLSearchParams(location.search).get(param);
  let pushedEntry = false;
  let lastStateId: string | null = null;
  // History calls need SvelteKit's router, which starts after the first render: if one is refused, it is retried after the first navigation.
  let retry = $state(0);
  afterNavigate(() => { retry++; });

  if (browser && inUrl()) dialog.set(inUrl()); // opened from a link or a reload
  const stateId = $derived((page.state as Record<string, string | undefined>)[param] ?? null);

  $effect(() => { // back/forward → dialog (the history entry carries the id in its state)
    const id = stateId;
    if (id === lastStateId) return;
    lastStateId = id;
    if (id === null) pushedEntry = false;
    if (id !== untrack(dialog.get)) dialog.set(id);
  });
  $effect(() => { // dialog → URL
    retry;
    const id = dialog.get();
    const current = untrack(inUrl);
    try {
      if (id && id !== current) { pushState(`?${param}=${encodeURIComponent(id)}`, { [param]: id }); pushedEntry = true; }
      else if (!id && current) {
        if (pushedEntry) { pushedEntry = false; history.back(); }
        else replaceState(page.url.pathname, {});
      }
    } catch (err) { console.warn(`[routedDialog] could not update the URL for ?${param}:`, err); } // normally only before the router has started
  });
}
