/**
 * UI state for label printing: the print dialog (which items, options, which job it shows) and the inventory selection.
 * Jobs and agents live in TanStack Query (`printJobQuery`, `usePrintMutations` in `$lib/query`).
 */
import { createStore } from 'zustand/vanilla';
import { persistChoices } from './persist';
import { CENTER_MM } from '$lib/print';

interface PrintState {
  /**
   * The print cart: inventory items ticked in the table or just added, in that order. Shown in the bar at the bottom of
   * the inventory page; kept across reloads; items leave it once they are sent to the printer.
   */
  selected: string[];
  toggleSelected: (id: string) => void;
  setSelected: (ids: string[]) => void;
  addSelected: (ids: string[]) => void;
  removeSelected: (ids: string[]) => void;

  /** The dialog is open while this is set: the items to print, in print order. */
  itemIds: string[] | null;
  /** The job the dialog shows (a draft with previews, or one in the queue). */
  jobId: string | null;
  /** Labels per item (absent = 1): e.g. a flag for each end of a long cable. */
  copies: Record<string, number>;
  setCopies: (id: string, n: number) => void;
  centerInput: string;
  printName: boolean;
  error: 'invalidCenter' | 'tooMany' | 'requestFailed' | null;
  openForItems: (ids: string[]) => void;
  openJob: (jobId: string, itemIds: string[]) => void;
  setJob: (jobId: string | null) => void;
  setCenterInput: (value: string) => void;
  setPrintName: (value: boolean) => void;
  setError: (error: PrintState['error']) => void;
  close: () => void;

  /** Admin print page. */
  pairCode: string;
  setPairCode: (code: string) => void;
  deleteJobId: string | null;
  setDeleteJob: (id: string | null) => void;
  revokeAgentId: string | null;
  setRevokeAgent: (id: string | null) => void;
}

export const printStore = createStore<PrintState>(set => ({
  selected: [],
  toggleSelected: id => set(s => ({ selected: s.selected.includes(id) ? s.selected.filter(v => v !== id) : [...s.selected, id] })),
  setSelected: selected => set({ selected }),
  addSelected: ids => set(s => ({ selected: [...s.selected, ...ids.filter(id => !s.selected.includes(id))] })),
  removeSelected: ids => set(s => ({ selected: s.selected.filter(id => !ids.includes(id)) })),

  itemIds: null,
  jobId: null,
  centerInput: String(CENTER_MM.default),
  printName: false,
  error: null,
  copies: {},
  setCopies: (id, n) => set(s => ({ copies: { ...s.copies, [id]: n }, error: null })),
  openForItems: ids => set({ itemIds: ids, jobId: null, copies: {}, error: null }),
  openJob: (jobId, itemIds) => set({ itemIds, jobId, error: null }),
  setJob: jobId => set({ jobId, error: null }),
  setCenterInput: centerInput => set({ centerInput, error: null }),
  setPrintName: printName => set({ printName, error: null }),
  setError: error => set({ error }),
  close: () => set({ itemIds: null, jobId: null, error: null }),

  pairCode: '',
  setPairCode: pairCode => set({ pairCode }),
  deleteJobId: null,
  setDeleteJob: deleteJobId => set({ deleteJobId }),
  revokeAgentId: null,
  setRevokeAgent: revokeAgentId => set({ revokeAgentId }),
}));

// 'print-v2': the default centre went from 35 to 25 mm; a remembered 35 from before must not override it.
persistChoices(printStore, 'print-v2', ['centerInput', 'printName', 'selected']);
