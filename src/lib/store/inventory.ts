/**
 * UI state for the inventory page (admin) and its add/edit dialog.
 * Backend data lives in TanStack Query (`inventoryQuery`, `useInventoryMutations` in `$lib/query`).
 */
import { createStore } from 'zustand/vanilla';
import { persistChoices } from './persist';
import type { InventoryCategory, InventoryItem, InventoryStatus } from '$lib/types';
import { emptyInventoryFilter, type InventoryFilter, type InventoryGroup, type InventorySort } from '$lib/inventory';

export interface InventoryDraft {
  category: InventoryCategory;
  status: InventoryStatus;
  name: string;
  lengthInput: string;
  kind: string;
  socketsInput: string;
  note: string;
  quantityInput: string;
  saving: boolean;
  error: 'nameRequired' | 'invalidLength' | 'invalidSockets' | 'invalidQuantity' | 'requestFailed' | null;
}

export const emptyInventoryDraft = (category: InventoryCategory): InventoryDraft => ({
  category, status: 'ok', name: '', lengthInput: '', kind: '', socketsInput: '', note: '', quantityInput: '1', saving: false, error: null,
});

interface InventoryState {
  filter: InventoryFilter;
  sort: InventorySort;
  setSort: (sort: InventorySort) => void;
  setQuery: (query: string) => void;
  /** Choosing a group starts its properties afresh; choosing the current one again clears it. */
  setGroup: (group: InventoryGroup | null) => void;
  /** Plug types belong to one cable type, so changing the types clears them. */
  toggleCategory: (category: InventoryCategory) => void;
  toggleLength: (length: number) => void;
  toggleKind: (kind: string) => void;
  toggleStatus: (status: InventoryStatus) => void;
  clearFilters: () => void;
  /** The filter drawer of small screens. */
  filtersOpen: boolean;
  setFiltersOpen: (open: boolean) => void;

  /** The dialog: adding, editing an item (by code), or showing what was just added. */
  modal: 'add' | 'edit' | 'done' | null;
  editId: string | null;
  created: InventoryItem[];
  /** Codes added since the last print from the "Added" view, oldest first: adding in several rounds collects one batch. */
  recent: string[];
  removeRecent: (id: string) => void;
  clearRecent: () => void;
  /** The category of the last add: the next add starts there (gear is usually added in series). */
  lastCategory: InventoryCategory;
  draft: InventoryDraft;
  openAdd: () => void;
  openEdit: (id: string) => void;
  showCreated: (items: InventoryItem[]) => void;
  closeModal: () => void;
  setDraft: (patch: Partial<InventoryDraft>) => void;
  resetDraft: (draft: InventoryDraft) => void;

  deleteTargetId: string | null;
  setDeleteTarget: (id: string | null) => void;
}

const toggle = <T>(list: T[], value: T): T[] => (list.includes(value) ? list.filter(v => v !== value) : [...list, value]);

export const inventoryStore = createStore<InventoryState>(set => ({
  filter: emptyInventoryFilter(),
  sort: 'code',
  setSort: sort => set({ sort }),
  setQuery: query => set(s => ({ filter: { ...s.filter, query } })),
  setGroup: group => set(s => ({
    filter: { ...s.filter, group: group === s.filter.group ? null : group, categories: [], lengths: [], kinds: [] },
  })),
  toggleCategory: category => set(s => ({ filter: { ...s.filter, categories: toggle(s.filter.categories, category), kinds: [] } })),
  toggleLength: length => set(s => ({ filter: { ...s.filter, lengths: toggle(s.filter.lengths, length) } })),
  toggleKind: kind => set(s => ({ filter: { ...s.filter, kinds: toggle(s.filter.kinds, kind) } })),
  toggleStatus: status => set(s => ({ filter: { ...s.filter, statuses: toggle(s.filter.statuses, status) } })),
  clearFilters: () => set(s => ({ filter: { ...emptyInventoryFilter(), query: s.filter.query } })),
  filtersOpen: false,
  setFiltersOpen: filtersOpen => set({ filtersOpen }),

  modal: null,
  editId: null,
  created: [],
  recent: [],
  removeRecent: id => set(s => ({ recent: s.recent.filter(r => r !== id) })),
  clearRecent: () => set({ recent: [] }),
  lastCategory: 'xlr',
  draft: emptyInventoryDraft('xlr'),
  openAdd: () => set({ modal: 'add', editId: null, created: [] }),
  openEdit: id => set({ modal: 'edit', editId: id, created: [] }),
  showCreated: items => set(s => ({
    modal: 'done', created: items,
    recent: [...s.recent, ...items.map(i => i.id).filter(id => !s.recent.includes(id))],
    ...(items[0] ? { lastCategory: items[0].category } : {}),
  })),
  closeModal: () => set({ modal: null, editId: null, created: [] }),
  setDraft: patch => set(s => ({ draft: { ...s.draft, ...patch } })),
  resetDraft: draft => set({ draft }),

  deleteTargetId: null,
  setDeleteTarget: deleteTargetId => set({ deleteTargetId }),
}));

persistChoices(inventoryStore, 'inventory', ['lastCategory', 'recent', 'sort']);
