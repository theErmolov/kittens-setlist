/**
 * How many items of a long list to render right now: `first` at once, then `step` more each time the browser is idle, until `total()` is reached
 * (and again whenever the list grows). A page with hundreds of rows then draws its first screen immediately instead of building every row inside one long
 * task. Call it while a component initialises (it starts over on every mount) and render `items.slice(0, limit.current)`.
 * The counter is a render throttle, not UI state, so it lives here and not in a store.
 */
export function progressiveLimit(total: () => number, first = 30, step = 40) {
  let limit = $state(first);
  $effect(() => {
    if (limit >= total()) return;
    const grow = () => { limit += step; };
    if (typeof requestIdleCallback === 'function') {
      const handle = requestIdleCallback(grow, { timeout: 150 });
      return () => cancelIdleCallback(handle);
    }
    const handle = setTimeout(grow, 50);
    return () => clearTimeout(handle);
  });
  return { get current() { return limit; } };
}
