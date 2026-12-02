import { readable } from 'svelte/store';

/**
 * `false` until the browser has painted once since the subscription started (two animation frames). A page that gates its heavy content on it opens in
 * two steps: the tab reacts at once (page frame and loader), then the content renders — saved data would otherwise be rendered inside the click itself,
 * which freezes the tab bar until it is done.
 */
export const painted = readable(false, set => {
  let second = 0;
  const first = requestAnimationFrame(() => { second = requestAnimationFrame(() => set(true)); });
  return () => { cancelAnimationFrame(first); cancelAnimationFrame(second); };
});
