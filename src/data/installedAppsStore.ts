import * as Application from 'expo-application';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { mmkvStorage } from '@/data/storage';
import { getApps, onPackagesChanged, type NativeAppCategory } from '@/native/apps';

/** Canopy's own installed-app shape — decoupled from the native module's `NativeApp`. */
export interface InstalledApp {
  packageName: string;
  activityName: string | null;
  label: string;
  /** `file://` URI of the icon PNG rendered natively, or null. */
  iconUri: string | null;
  /** Category the app declares on-device (Android 8+), if any — feeds auto-categorise. */
  category?: NativeAppCategory | null;
}

interface InstalledAppsState {
  apps: InstalledApp[];
  /** True once a native fetch has ever succeeded — until then `apps` is empty, not "no apps". */
  hasLoaded: boolean;
  error: string | null;

  refresh: () => Promise<void>;
}

export const useInstalledAppsStore = create<InstalledAppsState>()(
  persist(
    (set) => ({
      apps: [],
      hasLoaded: false,
      error: null,

      refresh: async () => {
        try {
          const nativeApps = await getApps();
          set({
            apps: nativeApps
              // Leaf is the launcher — it never lists itself.
              .filter((app) => app.packageName !== Application.applicationId)
              .map((app) => ({
                packageName: app.packageName,
                activityName: app.activityName,
                label: app.label,
                iconUri: app.iconUri,
                category: app.category ?? null,
              })),
            hasLoaded: true,
            error: null,
          });
        } catch (err) {
          set({ error: err instanceof Error ? err.message : String(err) });
        }
      },
    }),
    {
      name: 'canopy.installedApps.v2',
      storage: createJSONStorage(() => mmkvStorage),
      // No icons in here (they're files on disk), so this stays a few KB and MMKV
      // hydrates it synchronously before first render — the drawer paints instantly
      // from last session's list while `refresh()` re-checks in the background.
      partialize: (state) => ({ apps: state.apps, hasLoaded: state.hasLoaded }),
    },
  ),
);

let stopSync: (() => void) | null = null;

/**
 * Called once at app start: re-fetches the app list and keeps it current as
 * packages are installed, removed, or updated. Idempotent.
 */
export function startInstalledAppsSync(): void {
  if (stopSync) return;
  const { refresh } = useInstalledAppsStore.getState();
  void refresh();

  // A single install fires several callbacks (added + changed); coalesce them.
  let timer: ReturnType<typeof setTimeout> | null = null;
  stopSync = onPackagesChanged(() => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => void useInstalledAppsStore.getState().refresh(), 400);
  });
}
