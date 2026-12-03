import { createStore } from 'zustand/vanilla';

export interface Toast { id: number; message: string }

interface ToastState {
  toasts: Toast[];
  show: (message: string) => void;
  dismiss: (id: number) => void;
}

const SHOW_MS = 5000;
let nextId = 1;

/** Short messages that disappear on their own (e.g. a save that failed). Rendered by `Toaster.svelte`. */
export const toastStore = createStore<ToastState>((set, get) => ({
  toasts: [],
  show: message => {
    const id = nextId++;
    set({ toasts: [...get().toasts, { id, message }] });
    setTimeout(() => get().dismiss(id), SHOW_MS);
  },
  dismiss: id => set({ toasts: get().toasts.filter(t => t.id !== id) }),
}));

export const showToast = (message: string): void => toastStore.getState().show(message);
