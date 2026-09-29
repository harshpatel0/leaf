import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { mmkvStorage } from '@/data/storage';

/**
 * Something pinned to the strip at the top of Tiles. A discriminated union so
 * new kinds slot in without touching the store:
 * - `app`: a single app, outside any drawer.
 * - `card`: a Root card shown as a slim strip. `cardId` is the Root card's id; the
 *   card framework registers how each card type renders pinned (see
 *   `components/pinned/registry`). The Live Notification card pins this way too,
 *   under the reserved id `LIVE_CARD_ID`, when the setting asks for it.
 */
export type PinnedItem = { id: string; kind: 'app'; packageName: string } | { id: string; kind: 'card'; cardId: string };

export type PinnedKind = PinnedItem['kind'];

/** Distributive Omit, so each union member keeps its own fields. */
type NewPinnedItem = PinnedItem extends infer T ? (T extends PinnedItem ? Omit<T, 'id'> : never) : never;

export const LIVE_CARD_ID = 'live-notification';

/** Stable identity for an item regardless of its generated id — used to dedupe. */
function targetKey(item: NewPinnedItem | PinnedItem): string {
  return item.kind === 'app' ? `app:${item.packageName}` : `card:${item.cardId}`;
}

interface PinnedState {
  items: PinnedItem[];
  pin: (item: NewPinnedItem) => void;
  unpin: (id: string) => void;
  /** Unpin whatever matches the target (e.g. the app with this package), if pinned. */
  unpinTarget: (item: NewPinnedItem) => void;
  move: (id: string, delta: -1 | 1) => void;
  /** Drag-and-drop: pin the app (if it isn't) and place it just before `beforePackage` among the pinned apps (end if null). */
  placeApp: (packageName: string, beforePackage: string | null) => void;
}

let nextId = 0;
const makeId = () => `pin_${Date.now()}_${nextId++}`;

export const usePinnedStore = create<PinnedState>()(
  persist(
    (set) => ({
      items: [],

      pin: (item) =>
        set((state) => {
          const key = targetKey(item);
          if (state.items.some((existing) => targetKey(existing) === key)) return state;
          return { items: [...state.items, { ...item, id: makeId() } as PinnedItem] };
        }),

      unpin: (id) => set((state) => ({ items: state.items.filter((item) => item.id !== id) })),

      unpinTarget: (item) =>
        set((state) => {
          const key = targetKey(item);
          return { items: state.items.filter((existing) => targetKey(existing) !== key) };
        }),

      placeApp: (packageName, beforePackage) =>
        set((state) => {
          const existing = state.items.find((item) => item.kind === 'app' && item.packageName === packageName);
          const moving: PinnedItem = existing ?? { id: makeId(), kind: 'app', packageName };
          const rest = state.items.filter((item) => item !== existing);
          const at = beforePackage ? rest.findIndex((item) => item.kind === 'app' && item.packageName === beforePackage) : -1;
          if (at < 0) return { items: [...rest, moving] };
          return { items: [...rest.slice(0, at), moving, ...rest.slice(at)] };
        }),

      move: (id, delta) =>
        set((state) => {
          const from = state.items.findIndex((item) => item.id === id);
          const to = from + delta;
          if (from < 0 || to < 0 || to >= state.items.length) return state;
          const items = [...state.items];
          [items[from], items[to]] = [items[to], items[from]];
          return { items };
        }),
    }),
    {
      name: 'canopy.pinned',
      storage: createJSONStorage(() => mmkvStorage),
      partialize: (state) => ({ items: state.items }),
    },
  ),
);

export function isAppPinned(items: PinnedItem[], packageName: string): boolean {
  return items.some((item) => item.kind === 'app' && item.packageName === packageName);
}
