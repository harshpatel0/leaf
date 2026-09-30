import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { mmkvStorage } from '@/data/storage';

/** Canopy's own Root widgets. (The Live Notification card isn't one - it appears on its own.) */
export type WidgetType =
  | 'weather'
  | 'stocks'
  | 'sports'
  | 'notes'
  | 'todo'
  | 'google'
  | 'youtube'
  | 'media'
  | 'flight'
  | 'timer'
  | 'stopwatch'
  | 'converter'
  | 'calculator'
  | 'worldtime'
  | 'calendar'
  | 'news'
  /** Trains (live) and buses (timetable) from your stops - Transperth. */
  | 'commute'
  /** Movies, TV and anime from TMDB: lookups, watchlist, watching, watched. */
  | 'popcorn'
  /** No as a Service: a fresh way to say no. */
  | 'no'
  /** Traffic on your drive (or near you), the best time to leave, weather on the road. */
  | 'traffic'
  /** A real Android home-screen widget, hosted in a card. */
  | 'android';

export interface RootCard {
  id: string;
  type: WidgetType;
  collapsed: boolean;
  /** When the card's content last changed - the "20:50, 25min ago" stamp. */
  updatedAt: number;
  /** Widget-owned state (notes text, todo items, weather place + cached forecast…). */
  data: Record<string, unknown>;
}

interface RootState {
  /** Top to bottom. New cards append at the bottom, nearest the chip row. */
  cards: RootCard[];
  /** Card to scroll to and flash - set when a chip jumps to an existing card. Session only. */
  focusCardId: string | null;

  addCard: (type: WidgetType, data?: Record<string, unknown>) => string;
  removeCard: (id: string) => void;
  moveCard: (id: string, delta: -1 | 1) => void;
  setCollapsed: (id: string, collapsed: boolean) => void;
  /** Close (or open) every card at once - the Leaf menu's Close all. */
  setAllCollapsed: (collapsed: boolean) => void;
  /** Shallow-merge into the card's data and bump its stamp. */
  updateCardData: (id: string, patch: Record<string, unknown>) => void;
  setFocusCard: (id: string | null) => void;
}

let nextId = 0;
const makeId = () => `card_${Date.now()}_${nextId++}`;

export const useRootStore = create<RootState>()(
  persist(
    (set) => ({
      cards: [],
      focusCardId: null,

      addCard: (type, data = {}) => {
        const id = makeId();
        set((state) => ({
          cards: [...state.cards, { id, type, collapsed: false, updatedAt: Date.now(), data }],
          focusCardId: id,
        }));
        return id;
      },

      removeCard: (id) => set((state) => ({ cards: state.cards.filter((card) => card.id !== id) })),

      moveCard: (id, delta) =>
        set((state) => {
          const from = state.cards.findIndex((card) => card.id === id);
          const to = from + delta;
          if (from < 0 || to < 0 || to >= state.cards.length) return state;
          const cards = [...state.cards];
          [cards[from], cards[to]] = [cards[to], cards[from]];
          return { cards };
        }),

      setAllCollapsed: (collapsed) =>
        set((state) => ({ cards: state.cards.map((card) => (card.collapsed === collapsed ? card : { ...card, collapsed })) })),

      setCollapsed: (id, collapsed) =>
        set((state) => ({ cards: state.cards.map((card) => (card.id === id ? { ...card, collapsed } : card)) })),

      updateCardData: (id, patch) =>
        set((state) => ({
          cards: state.cards.map((card) =>
            card.id === id ? { ...card, data: { ...card.data, ...patch }, updatedAt: Date.now() } : card,
          ),
        })),

      setFocusCard: (focusCardId) => set({ focusCardId }),
    }),
    {
      name: 'canopy.root',
      storage: createJSONStorage(() => mmkvStorage),
      partialize: (state) => ({ cards: state.cards }),
    },
  ),
);

/** UI-only Root state: the Add widget sheet (opened from Leaf's Root menu). */
export const useRootSheetStore = create<{
  addWidgetOpen: boolean;
  androidPickerOpen: boolean;
  setAddWidgetOpen: (open: boolean) => void;
  setAndroidPickerOpen: (open: boolean) => void;
}>()((set) => ({
  addWidgetOpen: false,
  androidPickerOpen: false,
  setAddWidgetOpen: (addWidgetOpen) => set({ addWidgetOpen }),
  setAndroidPickerOpen: (androidPickerOpen) => set({ androidPickerOpen }),
}));
