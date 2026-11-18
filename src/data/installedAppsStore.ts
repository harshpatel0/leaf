import * as Application from 'expo-application';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { useAppOverridesStore, type AppOverride } from '@/data/appOverridesStore';
import { mmkvStorage } from '@/data/storage';
import { getApps, getWebApps, onPackagesChanged, onWebAppsChanged, removeWebApp, type NativeAppCategory } from '@/native/apps';

/** What Leaf's own entry in the drawer is called: it opens Leaf's settings. */
export const LEAF_SETTINGS_LABEL = 'Leaf settings';

/**
 * A web app (PWA) a browser added is listed like any app, under `web:<browser package>/<shortcut id>`.
 * Package names never contain ':', so these can't clash with a real app (or a `sc:` shortcut tile).
 */
export function webAppKey(packageName: string, shortcutId: string): string {
  return `web:${packageName}/${shortcutId}`;
}

/** Canopy's own installed-app shape - decoupled from the native module's `NativeApp`. */
export interface InstalledApp {
  packageName: string;
  activityName: string | null;
  /** What's shown: your own name for it if you gave one, else the system's. */
  label: string;
  /** The name the system gives it (`label` without your rename). */
  systemLabel?: string;
  /** `file://` URI of the icon PNG rendered natively, or null. */
  iconUri: string | null;
  /** Category the app declares on-device (Android 8+), if any - feeds auto-categorise. */
  category?: NativeAppCategory | null;
  /** Part of the system image: can't be uninstalled. Absent on entries persisted before this existed. */
  isSystem?: boolean;
  /** Set for a web app (PWA): the browser that owns it and its shortcut there. `packageName` is its `webAppKey`. */
  webApp?: { packageName: string; shortcutId: string };
}

interface InstalledAppsState {
  apps: InstalledApp[];
  /** True once a native fetch has ever succeeded - until then `apps` is empty, not "no apps". */
  hasLoaded: boolean;
  error: string | null;

  refresh: () => Promise<void>;
}

function byName(a: InstalledApp, b: InstalledApp): number {
  return (a.systemLabel ?? a.label).toLowerCase().localeCompare((b.systemLabel ?? b.label).toLowerCase());
}

/** An app as shown, with your renamed label applied over the system's. */
function shown(app: InstalledApp, overrides: Record<string, AppOverride>): InstalledApp {
  const systemLabel = app.systemLabel ?? app.label;
  return { ...app, systemLabel, label: overrides[app.packageName]?.label ?? systemLabel };
}

export const useInstalledAppsStore = create<InstalledAppsState>()(
  persist(
    (set) => ({
      apps: [],
      hasLoaded: false,
      error: null,

      refresh: async () => {
        try {
          const [nativeApps, webApps] = await Promise.all([getApps(), getWebApps()]);
          const { overrides } = useAppOverridesStore.getState();
          const installed = nativeApps.map((app) => {
              // Leaf itself is listed as "Leaf settings" (its own icon): opening it opens Settings - see useAppActions.
              const label = app.packageName === Application.applicationId ? LEAF_SETTINGS_LABEL : app.label;
              return shown(
                {
                  packageName: app.packageName,
                  activityName: app.activityName,
                  label,
                  systemLabel: label,
                  iconUri: app.iconUri,
                  category: app.category ?? null,
                  isSystem: app.isSystem,
                },
                overrides,
              );
            });
          const web = webApps.map((app) =>
            shown(
              {
                packageName: webAppKey(app.packageName, app.shortcutId),
                activityName: null,
                label: app.label,
                systemLabel: app.label,
                iconUri: app.iconUri,
                category: null,
                isSystem: false,
                webApp: { packageName: app.packageName, shortcutId: app.shortcutId },
              },
              overrides,
            ),
          );
          set({
            // Web apps sit in the A-Z among the rest.
            apps: web.length === 0 ? installed : [...installed, ...web].sort(byName),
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
      // hydrates it synchronously before first render - the drawer paints instantly
      // from last session's list while `refresh()` re-checks in the background.
      partialize: (state) => ({ apps: state.apps, hasLoaded: state.hasLoaded }),
    },
  ),
);

// Renaming an app relabels it everywhere at once: the one list every page reads from.
useAppOverridesStore.subscribe((state, prev) => {
  if (state.overrides === prev.overrides) return;
  const { apps } = useInstalledAppsStore.getState();
  const next = apps.map((app) => shown(app, state.overrides));
  if (next.some((app, i) => app.label !== apps[i].label)) useInstalledAppsStore.setState({ apps: next });
});

/**
 * Takes a web app off Leaf - the way a launcher removes a home-screen shortcut (the browser keeps the site).
 * False when `packageName` isn't a web app.
 */
export function uninstallWebApp(packageName: string): boolean {
  const app = useInstalledAppsStore.getState().apps.find((a) => a.packageName === packageName);
  if (!app?.webApp) return false;
  removeWebApp(app.webApp.packageName, app.webApp.shortcutId);
  // Off the list now; the native change event refreshes it properly too.
  useInstalledAppsStore.setState((state) => ({ apps: state.apps.filter((a) => a.packageName !== packageName) }));
  return true;
}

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
  const later = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => void useInstalledAppsStore.getState().refresh(), 400);
  };
  const stopPackages = onPackagesChanged(later);
  // A browser added a web app (it can arrive while Leaf is in the background). An older build has no such event.
  let stopWeb: (() => void) | null = null;
  try {
    stopWeb = onWebAppsChanged(later);
  } catch {}
  stopSync = () => {
    stopPackages();
    stopWeb?.();
  };
}
