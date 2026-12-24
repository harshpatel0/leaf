import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { useInstalledAppsStore } from '@/data/installedAppsStore';
import { mmkvStorage } from '@/data/storage';
import { resolveIconPackIcons } from '@/native/iconpack';

interface IconPackState {
  /** Chosen packs in priority order - the first pack that has an icon for an app wins. */
  selectedPacks: string[];
  /** packageName -> `file://` icon from the highest-priority pack that covers it. */
  iconsByPackage: Record<string, string>;
  isResolving: boolean;

  togglePack: (packageName: string) => void;
  movePackUp: (packageName: string) => void;
  resolve: () => Promise<void>;
}

/** Which `resolve` is the latest: a slower, older one must not put back icons of packs that were since changed. */
let latestResolve = 0;

export const useIconPackStore = create<IconPackState>()(
  persist(
    (set, get) => ({
      selectedPacks: [],
      iconsByPackage: {},
      isResolving: false,

      togglePack: (packageName) => {
        const { selectedPacks } = get();
        set({
          selectedPacks: selectedPacks.includes(packageName)
            ? selectedPacks.filter((pkg) => pkg !== packageName)
            : [...selectedPacks, packageName],
        });
      },

      movePackUp: (packageName) => {
        const packs = [...get().selectedPacks];
        const index = packs.indexOf(packageName);
        if (index <= 0) return;
        [packs[index - 1], packs[index]] = [packs[index], packs[index - 1]];
        set({ selectedPacks: packs });
      },

      resolve: async () => {
        const run = ++latestResolve;
        const { selectedPacks } = get();
        if (selectedPacks.length === 0) {
          set({ iconsByPackage: {}, isResolving: false });
          return;
        }
        set({ isResolving: true });
        const targets = useInstalledAppsStore
          .getState()
          .apps.filter((app) => !app.webApp)
          .map((app) => ({ packageName: app.packageName, activityName: app.activityName }));
        try {
          const perPack = await Promise.all(
            selectedPacks.map((pack) => resolveIconPackIcons(pack, targets).catch(() => ({}))),
          );
          if (run !== latestResolve) return;
          // Lowest priority first, so higher-priority packs overwrite.
          const merged: Record<string, string> = {};
          for (const icons of [...perPack].reverse()) Object.assign(merged, icons);
          set({ iconsByPackage: merged });
        } finally {
          if (run === latestResolve) set({ isResolving: false });
        }
      },
    }),
    {
      name: 'canopy.iconPacks',
      storage: createJSONStorage(() => mmkvStorage),
      partialize: (state) => ({ selectedPacks: state.selectedPacks, iconsByPackage: state.iconsByPackage }),
    },
  ),
);

let started = false;

/** Re-resolves pack icons whenever the chosen packs or the installed app list change. */
export function startIconPackSync(): void {
  if (started) return;
  started = true;

  const resolve = () => void useIconPackStore.getState().resolve();
  useIconPackStore.subscribe((state, prev) => {
    if (state.selectedPacks !== prev.selectedPacks) resolve();
  });
  useInstalledAppsStore.subscribe((state, prev) => {
    if (state.apps !== prev.apps) resolve();
  });
  resolve();
}
