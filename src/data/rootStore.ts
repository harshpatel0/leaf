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
  /** Things to remember, each ringing as a notification when due. */
  | 'reminders'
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
  /** Events with a date, and the days left to each. */
  | 'countdown'
  /** Today's time in apps: the total and the apps used most. */
  | 'screentime'
  /** DuckDuckGo instant answers: a quick answer, a summary and related topics. */
  | 'duckduckgo'
  /** A real web search (Tavily, free key): page snippets in the card, and what Leaf Assistant searches with. */
  | 'websearch'
  /** Wikipedia: search, and read articles full screen. */
  | 'wikipedia'
  /** Where you are, on a map that follows you - with your speed. */
  | 'gps'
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
  /**
   * Switched off (not deleted): nothing of it fetches, polls or notifies, and it sits collapsed with a
   * Turn on button. `pinned`: it was pinned to Tiles, so it pins itself again when it comes back.
   * `auto`: switched off by the idle timer (the wake-up schedule only brings those back).
   */
  deactivated?: { at: number; auto: boolean; pinned: boolean };
}

interface RootState {
  /** Top to bottom. New cards append at the bottom, nearest the chip row. */
  cards: RootCard[];
  /** Widget types switched off (Leaf → Cards, or Settings): not offered, and their cards stay off Root - with their data - until switched back on. */
  disabledWidgets: WidgetType[];
  /**
   * Data of cards that were deleted from Root (notes, lists, what you've watched...), by widget: set aside,
   * not part of any card, so nothing runs, polls or notifies from it. Adding that widget again brings it back.
   */
  archived: Partial<Record<WidgetType, Record<string, unknown>>>;
  /** Forget what was kept for a widget. */
  forgetArchived: (type: WidgetType) => void;
  /** Card to scroll to and flash - set when a chip jumps to an existing card. Session only. */
  focusCardId: string | null;

  addCard: (type: WidgetType, data?: Record<string, unknown>) => string;
  /** Delete a card. `keep` is its data to set aside for when the widget is added again (null / empty: nothing). */
  removeCard: (id: string, keep?: Record<string, unknown> | null) => void;
  moveCard: (id: string, delta: -1 | 1) => void;
  setCollapsed: (id: string, collapsed: boolean) => void;
  /** Close (or open) every card at once - the Leaf menu's Close all. */
  setAllCollapsed: (collapsed: boolean) => void;
  /** Shallow-merge into the card's data and bump its stamp. */
  updateCardData: (id: string, patch: Record<string, unknown>) => void;
  setFocusCard: (id: string | null) => void;
  setWidgetEnabled: (type: WidgetType, enabled: boolean) => void;
}

let nextId = 0;
const makeId = () => `card_${Date.now()}_${nextId++}`;

export const useRootStore = create<RootState>()(
  persist(
    (set) => ({
      cards: [],
      disabledWidgets: [],
      archived: {},
      focusCardId: null,

      addCard: (type, data = {}) => {
        const id = makeId();
        set((state) => {
          // Deleted before? What it held comes back (whatever this add asks for on top wins), and leaves the archive.
          const saved = state.archived[type];
          const { [type]: _restored, ...archived } = state.archived;
          return {
            cards: [...state.cards, { id, type, collapsed: false, updatedAt: Date.now(), data: { ...saved, ...data } }],
            archived: saved ? archived : state.archived,
            focusCardId: id,
          };
        });
        return id;
      },

      removeCard: (id, keep) =>
        set((state) => {
          const card = state.cards.find((c) => c.id === id);
          const cards = state.cards.filter((c) => c.id !== id);
          if (!card || !keep || Object.keys(keep).length === 0) return { cards };
          return { cards, archived: { ...state.archived, [card.type]: keep } };
        }),

      forgetArchived: (type) =>
        set((state) => {
          const { [type]: _gone, ...archived } = state.archived;
          return { archived };
        }),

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

      setWidgetEnabled: (type, enabled) =>
        set((state) => {
          const off = state.disabledWidgets.includes(type);
          if (enabled === !off) return state;
          return { disabledWidgets: enabled ? state.disabledWidgets.filter((t) => t !== type) : [...state.disabledWidgets, type] };
        }),
    }),
    {
      name: 'canopy.root',
      storage: createJSONStorage(() => mmkvStorage),
      partialize: (state) => ({ cards: state.cards, disabledWidgets: state.disabledWidgets, archived: state.archived }),
    },
  ),
);

/** UI-only Root state: the Add widget sheet (opened from Leaf's Root menu). */
export const useRootSheetStore = create<{
  addWidgetOpen: boolean;
  androidPickerOpen: boolean;
  /** The "which cards are on" sheet (Leaf → Cards on Root, and Settings). */
  cardsOpen: boolean;
  setAddWidgetOpen: (open: boolean) => void;
  setAndroidPickerOpen: (open: boolean) => void;
  setCardsOpen: (open: boolean) => void;
}>()((set) => ({
  addWidgetOpen: false,
  androidPickerOpen: false,
  cardsOpen: false,
  setCardsOpen: (cardsOpen) => set({ cardsOpen }),
  setAddWidgetOpen: (addWidgetOpen) => set({ addWidgetOpen }),
  setAndroidPickerOpen: (androidPickerOpen) => set({ androidPickerOpen }),
}));
