import { createStore } from 'zustand/vanilla';
import { localDate } from '$lib/rehearsals';
import { persistChoices } from './persist';

interface CalendarState {
  /** The ISO date under the pointer, shared by the calendar days and the list items linked to them. */
  hoverIso: string | null;
  setHoverIso: (iso: string | null) => void;
  /** The day picked in the calendar (null = none): the setlists and rehearsals pages filter their lists by it, and it survives switching between the two pages. */
  selectedDate: string | null;
  /** An ISO date inside the visible month. */
  month: string;
  /** Selects `iso` (also showing its month); picking the selected day again clears it. */
  selectDay: (iso: string) => void;
  clearDay: () => void;
  goToday: () => void;
  setMonth: (iso: string) => void;
}

const monthOf = (iso: string) => `${iso.slice(0, 7)}-01`;

/** UI state of the shared plan calendar (setlists + rehearsals). */
export const calendarStore = createStore<CalendarState>((set, get) => ({
  hoverIso: null,
  setHoverIso: hoverIso => set({ hoverIso }),
  selectedDate: null,
  month: monthOf(localDate()),
  selectDay: iso => {
    const { selectedDate, month } = get();
    set({ selectedDate: iso === selectedDate ? null : iso, ...(monthOf(iso) !== month ? { month: monthOf(iso) } : {}) });
  },
  clearDay: () => set({ selectedDate: null }),
  goToday: () => set({ month: monthOf(localDate()) }),
  setMonth: iso => { if (monthOf(iso) !== get().month) set({ month: monthOf(iso) }); },
}));

persistChoices(calendarStore, 'calendar', ['selectedDate', 'month']);
