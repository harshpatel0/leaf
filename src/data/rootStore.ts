import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { persistStorage } from '@/data/storage';

/**
 * Cards where a second copy makes no sense (one library, one player, one calculator): adding one brings back the
 * card you already have instead. Cards from before this rule that already come in twos are left alone.
 */
export const SOLO_WIDGETS: readonly string[] = ['popcorn', 'media', 'timer', 'stopwatch', 'calculator', 'pocket'];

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
  /** Your journeys in the TransTrack app, which works them out and shares them with Leaf. */
  | 'transtrack'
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
  /** Offline dictionaries: look a word up in any downloaded language, every sense apart; a word to learn each day. */
  | 'dictionary'
  /** A card described by a server you've added (docs/EXTERNAL_CARDS.md). */
  | 'remote'
  /** A card from another app on the phone, once it's trusted (docs/EXTERNAL_CARDS.md). */
  | 'app'
  | 'pack'
  /** A real Android home-screen widget, hosted in a card. */
  | 'android'
  /** Messages queued from the conversations pane to answer later. Added on its own, gone when empty. */
  | 'messagereminders'
  /** Everything shared to Leaf from other apps, kept until you send it on: to a reminder (a time) or to To do (a due date). */
  | 'pocket';

/** What one deleted card held, kept aside (Card data, and offered back when the card is added again). */
export interface ArchiveSet {
  id: string;
  /** When the card was deleted. */
  at: number;
  data: Record<string, unknown>;
}

/** A card just added that deleted cards of its kind left data for: which to bring back is asked. Session only. */
export interface RestoreOffer {
  cardId: string;
  type: WidgetType;
}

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
  /** Name of the section it sits in on Root (cards of one name show together under a header). Unset: loose. */
  group?: string;
}

interface RootState {
  /** Top to bottom. New cards append at the bottom, nearest the chip row. */
  cards: RootCard[];
  /** Widget types switched off (Leaf → Cards, or Settings): not offered, and their cards stay off Root - with their data - until switched back on. */
  disabledWidgets: WidgetType[];
  /** Names of the groups folded shut on Root (their cards stay out of sight until the header is tapped). */
  foldedGroups: string[];
  setGroup: (id: string, group: string | undefined) => void;
  /** Rename a group for all its cards; an empty name ungroups them (the cards are kept). */
  renameGroup: (from: string, to?: string) => void;
  toggleGroup: (name: string) => void;
  /**
   * Data of cards that were deleted from Root (notes, lists, what you've watched...), by widget, newest first: set aside,
   * not part of any card, so nothing runs, polls or notifies from it. Adding that widget again brings it back - with one
   * set it just does, with several it asks which (`restoreOffer`). Every deletion is kept, none overwrites another.
   */
  archived: Partial<Record<WidgetType, ArchiveSet[]>>;
  /** Forget everything that was kept for a widget. */
  forgetArchived: (type: WidgetType) => void;
  /** Forget one kept set. */
  forgetArchiveSet: (type: WidgetType, id: string) => void;
  /** Bring a kept set into a card (what the card already holds from its adding wins), and drop it from the archive. */
  restoreArchive: (cardId: string, setId: string) => void;
  restoreOffer: RestoreOffer | null;
  dismissRestoreOffer: () => void;
  /** Card to scroll to and flash - set when a chip jumps to an existing card. Session only. */
  focusCardId: string | null;

  /** `id`: one it already has elsewhere (LeafDesk). */
  addCard: (type: WidgetType, data?: Record<string, unknown>, id?: string) => string;
  /** Delete a card. `keep` is its data to set aside for when the widget is added again (null / empty: nothing). */
  removeCard: (id: string, keep?: Record<string, unknown> | null) => void;
  moveCard: (id: string, delta: -1 | 1) => void;
  /** Two cards trade places (side-by-side widgets swapping sides). */
  swapCards: (a: string, b: string) => void;
  setCollapsed: (id: string, collapsed: boolean) => void;
  /** Close (or open) every card at once - the Leaf menu's Close all. */
  setAllCollapsed: (collapsed: boolean) => void;
  /** Shallow-merge into the card's data and bump its stamp. */
  updateCardData: (id: string, patch: Record<string, unknown>) => void;
  setFocusCard: (id: string | null) => void;
  setWidgetEnabled: (type: WidgetType, enabled: boolean) => void;
}

let nextId = 0;
/** Whether laying `data` over a kept set would wipe something in it: a list (pages, tasks, titles) replaced, or a value cleared. */
const wipesKept = (kept: Record<string, unknown>, data: Record<string, unknown>) =>
  Object.keys(data).some((key) => {
    const value = kept[key];
    return Array.isArray(value) ? value.length > 0 : data[key] === undefined && !!value;
  });
const makeId = () => `card_${Date.now()}_${nextId++}`;

export const useRootStore = create<RootState>()(
  persist(
    (set, get) => ({
      cards: [],
      disabledWidgets: [],
      foldedGroups: [],
      archived: {},
      restoreOffer: null,
      focusCardId: null,

      setGroup: (id, group) =>
        set((state) => ({ cards: state.cards.map((card) => (card.id === id ? { ...card, group: group?.trim() || undefined } : card)) })),

      renameGroup: (from, to) =>
        set((state) => {
          const next = to?.trim() || undefined;
          if (next === from) return state;
          return {
            cards: state.cards.map((card) => (card.group === from ? { ...card, group: next } : card)),
            foldedGroups: state.foldedGroups.filter((g) => g !== from),
          };
        }),

      toggleGroup: (name) =>
        set((state) => ({
          foldedGroups: state.foldedGroups.includes(name) ? state.foldedGroups.filter((g) => g !== name) : [...state.foldedGroups, name],
        })),

      addCard: (type, data = {}, id = makeId()) => {
        set((state) => {
          const sets = state.archived[type] ?? [];
          // Deleted before? With one set, what it held comes back (whatever this add asks for on top wins) and leaves the archive.
          // With several, the card starts as asked and which to bring back is asked (restoreOffer).
          // One set that this add would write over (its own note pages, say) stays archived instead of being lost.
          const only = sets.length === 1 && !wipesKept(sets[0].data, data) ? sets[0] : null;
          const { [type]: _restored, ...archived } = state.archived;
          return {
            cards: [...state.cards, { id, type, collapsed: false, updatedAt: Date.now(), data: { ...only?.data, ...data } }],
            archived: only ? archived : state.archived,
            restoreOffer: sets.length > 1 ? { cardId: id, type } : state.restoreOffer,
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
          const kept: ArchiveSet = { id: makeId(), at: Date.now(), data: keep };
          return { cards, archived: { ...state.archived, [card.type]: [kept, ...(state.archived[card.type] ?? [])] } };
        }),

      forgetArchived: (type) =>
        set((state) => {
          const { [type]: _gone, ...archived } = state.archived;
          return { archived };
        }),

      forgetArchiveSet: (type, setId) =>
        set((state) => {
          const left = (state.archived[type] ?? []).filter((s) => s.id !== setId);
          const { [type]: _gone, ...rest } = state.archived;
          return { archived: left.length > 0 ? { ...rest, [type]: left } : rest };
        }),

      restoreArchive: (cardId, setId) =>
        set((state) => {
          const card = state.cards.find((c) => c.id === cardId);
          const found = card ? (state.archived[card.type] ?? []).find((s) => s.id === setId) : undefined;
          if (!card || !found) return state;
          const left = (state.archived[card.type] ?? []).filter((s) => s.id !== setId);
          const { [card.type]: _gone, ...rest } = state.archived;
          return {
            cards: state.cards.map((c) => (c.id === cardId ? { ...c, data: { ...found.data, ...c.data }, updatedAt: Date.now() } : c)),
            // Something of the set's didn't make it into the card (the card has its own): the set stays kept.
            archived: wipesKept(found.data, card.data) ? state.archived : left.length > 0 ? { ...rest, [card.type]: left } : rest,
          };
        }),

      dismissRestoreOffer: () => set({ restoreOffer: null }),

      moveCard: (id, delta) =>
        set((state) => {
          const from = state.cards.findIndex((card) => card.id === id);
          const to = from + delta;
          if (from < 0 || to < 0 || to >= state.cards.length) return state;
          const cards = [...state.cards];
          [cards[from], cards[to]] = [cards[to], cards[from]];
          return { cards };
        }),

      swapCards: (a, b) =>
        set((state) => {
          const i = state.cards.findIndex((card) => card.id === a);
          const j = state.cards.findIndex((card) => card.id === b);
          if (i < 0 || j < 0) return state;
          const cards = [...state.cards];
          [cards[i], cards[j]] = [cards[j], cards[i]];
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
      storage: persistStorage(),
      partialize: (state) => ({ cards: state.cards, disabledWidgets: state.disabledWidgets, foldedGroups: state.foldedGroups, archived: state.archived }),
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
