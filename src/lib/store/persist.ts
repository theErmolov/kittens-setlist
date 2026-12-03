import { browser } from '$app/environment';
import type { StoreApi } from 'zustand/vanilla';

/**
 * Remembers what the USER chose (filters, toggles, sorting, selections) in this browser: restored once when the store is created, saved on every change,
 * and — because the store's `reset()` must leave these fields alone — never invalidated. Transient state (modals, drags, drafts, busy flags) is not listed here.
 * Sets are saved as arrays; a saved value of the wrong type (an old shape) is ignored.
 */
export function persistChoices<S extends object>(store: StoreApi<S>, name: string, fields: (keyof S & string)[]): void {
  if (!browser) return;
  const storageKey = `kittens_ui_${name}`;
  try {
    const saved: Record<string, unknown> = JSON.parse(localStorage.getItem(storageKey) ?? '{}');
    const state = store.getState() as Record<string, unknown>;
    const restored: Record<string, unknown> = {};
    for (const field of fields) {
      if (!(field in saved)) continue;
      const value = saved[field], current = state[field];
      if (current instanceof Set) { if (Array.isArray(value)) restored[field] = new Set(value); }
      else if (current === null || current === undefined || (typeof value === typeof current && Array.isArray(value) === Array.isArray(current))) restored[field] = value;
    }
    store.setState(restored as Partial<S>);
  } catch { /* unreadable saved choices: start from the defaults */ }
  store.subscribe((s, prev) => {
    if (!fields.some(field => s[field] !== prev[field])) return;
    const out: Record<string, unknown> = {};
    for (const field of fields) { const v = s[field]; out[field] = v instanceof Set ? [...v] : v; }
    try { localStorage.setItem(storageKey, JSON.stringify(out)); } catch { /* storage full or blocked */ }
  });
}
