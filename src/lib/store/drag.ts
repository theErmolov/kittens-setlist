import { createStore } from 'zustand/vanilla';
import { browser } from '$app/environment';
import { currentTier, onTierChange, type ScreenTier as Tier } from '$lib/breakpoints';

interface DragModeState {
  /** Whether drag-and-drop reordering is on at the CURRENT screen size (what the views read). */
  enabled: boolean;
  /** The current screen-size tier, kept in sync with the viewport. */
  tier: Tier;
  /** The switch, remembered separately for every screen size. */
  byTier: Record<Tier, boolean>;
  toggle: () => void;
  setTier: (tier: Tier) => void;
}

/**
 * Whether drag-and-drop reordering is switched on (rehearsal songs, setlist entries). Each screen size has its own switch:
 * on by default on big screens only, off on mid and small ones. Not persisted across reloads.
 */
export const dragModeStore = createStore<DragModeState>((set, get) => ({
  enabled: currentTier() === 'big',
  tier: currentTier(),
  byTier: { small: false, mid: false, big: true },
  toggle: () => set(s => {
    const byTier = { ...s.byTier, [s.tier]: !s.byTier[s.tier] };
    return { byTier, enabled: byTier[s.tier] };
  }),
  setTier: tier => { if (tier !== get().tier) set(s => ({ tier, enabled: s.byTier[tier] })); },
}));

if (browser) onTierChange(tier => dragModeStore.getState().setTier(tier));
