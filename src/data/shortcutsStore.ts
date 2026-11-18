import { create } from 'zustand';

import { useInstalledAppsStore, webAppKey } from '@/data/installedAppsStore';
import { getAllShortcuts, type NativeShortcut } from '@/native/shortcuts';

/** Refetch at most this often - apps update dynamic shortcuts (recent chats…) now and then. */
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
    // A web app is already listed as an app: not again as its browser's shortcut.
    const webApps = new Set(useInstalledAppsStore.getState().apps.filter((app) => app.webApp).map((app) => app.packageName));
    set({ all: webApps.size === 0 ? all : all.filter((s) => !webApps.has(webAppKey(s.packageName, s.id))), fetchedAt: Date.now() });
  },
}));
