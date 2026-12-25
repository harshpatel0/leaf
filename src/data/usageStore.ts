import * as Application from 'expo-application';
import { AppState } from 'react-native';
import { create } from 'zustand';

import { useInstalledAppsStore } from '@/data/installedAppsStore';
import { useUiStore } from '@/data/uiStore';
import { getUsageMinutes, hasUsageAccess } from '@/native/usageStats';

const REFRESH_MS = 2 * 60 * 1000;

interface UsageState {
  /** Today's (since local midnight) foreground minutes per package. Empty until usage access is granted. */
  minutesByPackage: Record<string, number>;
}

export const useUsageStore = create<UsageState>()(() => ({ minutesByPackage: {} }));

function startOfToday(): number {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
}

function sameMinutes(a: Record<string, number>, b: Record<string, number>): boolean {
  const aKeys = Object.keys(a);
  if (aKeys.length !== Object.keys(b).length) return false;
  return aKeys.every((key) => Math.round(a[key]) === Math.round(b[key] ?? -1));
}

async function refresh(): Promise<void> {
  if (!(await hasUsageAccess())) return;
  // Leaf is the home screen itself: its time is all the time, so it's not counted as an app.
  const packages = useInstalledAppsStore
    .getState()
    .apps.filter((app) => !app.webApp)
    .map((app) => app.packageName)
    .filter((pkg) => pkg !== Application.applicationId);
  if (packages.length === 0) return;
  const next = await getUsageMinutes(packages, startOfToday());
  // Publish only on change so every tile's selector doesn't re-run for nothing.
  if (!sameMinutes(useUsageStore.getState().minutesByPackage, next)) {
    useUsageStore.setState({ minutesByPackage: next });
  }
}

/**
 * Keeps today's usage fresh while Canopy is in front: on start, on every
 * return to foreground, and every couple of minutes. Returns a stop function.
 */
export function startUsageSync(): () => void {
  let timer: ReturnType<typeof setInterval> | null = null;
  const run = () => void refresh().catch(() => {});

  const start = () => {
    run();
    if (!timer) timer = setInterval(run, REFRESH_MS);
  };
  const stop = () => {
    if (timer) clearInterval(timer);
    timer = null;
  };

  if (AppState.currentState === 'active') start();
  // Demo mode has a day of its own.
  const demoUnsub = useUiStore.subscribe((state, prev) => {
    if (state.demoMode !== prev.demoMode) run();
  });
  const appStateSub = AppState.addEventListener('change', (state) => (state === 'active' ? start() : stop()));
  // First app list can land after start - refresh once it does.
  const appsUnsub = useInstalledAppsStore.subscribe((state, prev) => {
    if (state.apps !== prev.apps) run();
  });

  return () => {
    stop();
    appStateSub.remove();
    appsUnsub();
    demoUnsub();
  };
}

/** Today's minutes for one app - re-renders only when that app's number changes. */
export function useAppUsageMinutes(packageName: string): number {
  return useUsageStore((state) => state.minutesByPackage[packageName] ?? 0);
}

/** Everything used today across every app, in minutes. */
export function useAllUsageMinutes(): number {
  return useUsageStore((state) => Object.values(state.minutesByPackage).reduce((sum, m) => sum + m, 0));
}

/** An app's share of today's phone use, 0-100 (0 until anything is used). */
export function useUsageShare(packageName: string): number {
  return useUsageStore((state) => {
    const all = Object.values(state.minutesByPackage).reduce((sum, m) => sum + m, 0);
    return all > 0 ? Math.round(((state.minutesByPackage[packageName] ?? 0) / all) * 100) : 0;
  });
}

/** Summed minutes for a set of apps (e.g. a drawer). */
export function useTotalUsageMinutes(packageNames: string[]): number {
  return useUsageStore((state) =>
    packageNames.reduce((sum, pkg) => sum + (state.minutesByPackage[pkg] ?? 0), 0),
  );
}
