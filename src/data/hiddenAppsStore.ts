import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { persistStorage } from '@/data/storage';

interface HiddenAppsState {
  hiddenAppPackages: string[];
  hideApp: (packageName: string) => void;
  unhideApp: (packageName: string) => void;
  isAppHidden: (packageName: string) => boolean;
}

export const useHiddenAppsStore = create<HiddenAppsState>()(
  persist(
    (set, get) => ({
      hiddenAppPackages: [],
      hideApp: (packageName) =>
        set((state) => ({
          hiddenAppPackages: state.hiddenAppPackages.includes(packageName)
            ? state.hiddenAppPackages
            : [...state.hiddenAppPackages, packageName],
        })),
      unhideApp: (packageName) =>
        set((state) => ({
          hiddenAppPackages: state.hiddenAppPackages.filter((pkg) => pkg !== packageName),
        })),
      isAppHidden: (packageName) => get().hiddenAppPackages.includes(packageName),
    }),
    {
      name: 'canopy.hiddenApps',
      storage: persistStorage(),
      partialize: (state) => ({ hiddenAppPackages: state.hiddenAppPackages }),
    },
  ),
);
