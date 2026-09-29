import { create } from 'zustand';

import { getAllShortcuts, type NativeShortcut } from '@/native/shortcuts';

/** Refetch at most this often — apps update dynamic shortcuts (recent chats…) now and then. */
const STALE_MS = 2 * 60 * 1000;

interface ShortcutsState {
  /** Every app's shortcuts, for search. */
  all: NativeShortcut[];
  fetchedAt: number;
  refresh: () => Promise<void>;
}

export const useShortcutsStore = create<ShortcutsState>()((set, get) => ({
  all: [],
  fetchedAt: 0,
  refresh: async () => {
    if (Date.now() - get().fetchedAt < STALE_MS) return;
    const all = await getAllShortcuts().catch(() => [] as NativeShortcut[]);
    set({ all, fetchedAt: Date.now() });
  },
}));
