import * as Application from 'expo-application';
import * as IntentLauncher from 'expo-intent-launcher';
import { router } from 'expo-router';
import { useCallback } from 'react';
import type { View } from 'react-native';
import { useHiddenAppsStore } from '@/data/hiddenAppsStore';
import { uninstallWebApp, useInstalledAppsStore, type InstalledApp } from '@/data/installedAppsStore';
import { isAppPinned, usePinnedStore } from '@/data/pinnedStore';
import { recordLaunch } from '@/launch/launchStore';
import { launchApp as launchNativeApp, launchAppFrom } from '@/native/apps';
import { launchShortcut } from '@/native/shortcuts';

interface UseAppActionsResult {
  /** Open it - growing out of `from` (its tile) when given; `iconUri` is what the close animation shows. */
  launchApp: (from?: View | null, iconUri?: string | null) => void;
  openAppDetails: () => void;
  uninstallApp: () => void;
  hideApp: () => void;
  unhideApp: () => void;
  /** Pin to (or unpin from) the strip at the top of Tiles. */
  togglePin: () => void;
  isHidden: boolean;
  isPinned: boolean;
}

/** Shared per-app actions - the one place launch/hide/pin/uninstall/details logic lives. */
export function useAppActions(packageName: string): UseAppActionsResult {
  const isHidden = useHiddenAppsStore((state) => state.isAppHidden(packageName));
  const hideAppInStore = useHiddenAppsStore((state) => state.hideApp);
  const unhideAppInStore = useHiddenAppsStore((state) => state.unhideApp);
  const isPinned = usePinnedStore((state) => isAppPinned(state.items, packageName));

  const launchApp = useCallback(
    (from?: View | null, iconUri?: string | null) => {
      // Leaf's own entry in the drawer is its settings, not another copy of Leaf.
      if (packageName === Application.applicationId) {
        router.push('/settings');
        return;
      }
      const app = findApp(packageName);
      const activity = app?.activityName ?? null;
      recordLaunch(packageName, iconUri ?? app?.iconUri ?? null);
      // A web app opens through its browser's shortcut.
      if (app?.webApp) {
        void launchShortcut(app.webApp.packageName, app.webApp.shortcutId);
        return;
      }
      if (!from) {
        launchNativeApp(packageName, activity);
        return;
      }
      from.measureInWindow((x, y, w, h) => {
        if (w > 0 && h > 0) launchAppFrom(packageName, activity, { x, y, w, h });
        else launchNativeApp(packageName, activity);
      });
    },
    [packageName],
  );

  // A web app has no page of its own in Android's settings: its browser's is the nearest.
  const openAppDetails = useCallback(
    () =>
      IntentLauncher.startActivityAsync(IntentLauncher.ActivityAction.APPLICATION_DETAILS_SETTINGS, {
        data: `package:${findApp(packageName)?.webApp?.packageName ?? packageName}`,
      }),
    [packageName],
  );

  const uninstallApp = useCallback(async () => {
    if (uninstallWebApp(packageName)) return;
    await IntentLauncher.startActivityAsync('android.intent.action.UNINSTALL_PACKAGE', {
      data: `package:${packageName}`,
    });
  }, [packageName]);

  const hideApp = useCallback(() => hideAppInStore(packageName), [hideAppInStore, packageName]);
  const unhideApp = useCallback(() => unhideAppInStore(packageName), [unhideAppInStore, packageName]);
  const togglePin = useCallback(() => {
    const { pin, unpinTarget, items } = usePinnedStore.getState();
    const target = { kind: 'app', packageName } as const;
    if (isAppPinned(items, packageName)) unpinTarget(target);
    else pin(target);
  }, [packageName]);

  return {
    launchApp,
    openAppDetails: () => void openAppDetails(),
    uninstallApp: () => void uninstallApp(),
    hideApp,
    unhideApp,
    togglePin,
    isHidden,
    isPinned,
  };
}

function findApp(packageName: string): InstalledApp | undefined {
  return useInstalledAppsStore.getState().apps.find((candidate) => candidate.packageName === packageName);
}

