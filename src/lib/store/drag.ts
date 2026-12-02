import { createStore } from 'zustand/vanilla';
import { browser } from '$app/environment';
import { onlineManager } from '@tanstack/svelte-query';
import { currentTier, onTierChange, type ScreenTier as Tier } from '$lib/breakpoints';

interface DragModeState {
  /** Whether drag-and-drop reordering is on at the CURRENT screen size and possible right now (what the views read): reordering saves, so it needs a connection. */
  enabled: boolean;
  online: boolean;
  /** The current screen-size tier, kept in sync with the viewport. */
  tier: Tier;
  /** The switch, remembered separately for every screen size. */
  byTier: Record<Tier, boolean>;
  toggle: () => void;
  setTier: (tier: Tier) => void;
  setOnline: (online: boolean) => void;
}

/**
 * Whether drag-and-drop reordering is switched on (rehearsal songs, setlist entries). Each screen size has its own switch:
 * on by default on big screens only, off on mid and small ones. Not persisted across reloads.
 */
export const dragModeStore = createStore<DragModeState>((set, get) => ({
  enabled: currentTier() === 'big' && (!browser || onlineManager.isOnline()),
  online: !browser || onlineManager.isOnline(),
  tier: currentTier(),
  byTier: { small: false, mid: false, big: true },
  toggle: () => set(s => {
    const byTier = { ...s.byTier, [s.tier]: !s.byTier[s.tier] };
    return { byTier, enabled: byTier[s.tier] && s.online };
  }),
  setTier: tier => { if (tier !== get().tier) set(s => ({ tier, enabled: s.byTier[tier] && s.online })); },
  setOnline: online => set(s => ({ online, enabled: s.byTier[s.tier] && online })),
}));

if (browser) {
  onTierChange(tier => dragModeStore.getState().setTier(tier));
  onlineManager.subscribe(online => dragModeStore.getState().setOnline(online)); // the switch is remembered, but dragging is off while offline
}
