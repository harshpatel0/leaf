import { useMemo } from 'react';

import { useHiddenAppsStore } from '@/data/hiddenAppsStore';
import { useInstalledAppsStore, type InstalledApp } from '@/data/installedAppsStore';

/** Installed apps with hidden packages filtered out - the one place this filter lives. */
export function useVisibleApps(): InstalledApp[] {
  const apps = useInstalledAppsStore((state) => state.apps);
  const hiddenAppPackages = useHiddenAppsStore((state) => state.hiddenAppPackages);

  return useMemo(() => {
    const hidden = new Set(hiddenAppPackages);
    return apps.filter((app) => !hidden.has(app.packageName));
  }, [apps, hiddenAppPackages]);
}
