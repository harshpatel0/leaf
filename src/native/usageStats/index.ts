import UsageStatsModule from 'usage-stats-module';

import { useUiStore } from '@/data/uiStore';

/**
 * Sole app-level entry point for the usage-stats-module native calls - nothing
 * outside `src/native/**` should import `usage-stats-module` directly.
 *
 * Demo mode (Settings -> About) answers with a made-up day, so clips don't show a real one.
 */
const demo = () => useUiStore.getState().demoMode;

/** A made-up day, in minutes, for the apps that are installed. */
const DEMO_DAY: Record<string, number> = {
  'com.instagram.android': 47,
  'com.google.android.youtube': 34,
  'com.whatsapp': 22,
  'com.spotify.music': 19,
  'com.reddit.frontpage': 14,
  'com.google.android.apps.maps': 9,
  'com.google.android.gm': 6,
};

export function hasUsageAccess(): Promise<boolean> {
  return demo() ? Promise.resolve(true) : UsageStatsModule.hasUsageAccess();
}

export function getUsageMinutes(packageNames: string[], sinceEpochMs: number): Promise<Record<string, number>> {
  if (demo()) return Promise.resolve(Object.fromEntries(packageNames.map((pkg) => [pkg, DEMO_DAY[pkg] ?? 0])));
  return UsageStatsModule.getUsageMinutes(packageNames, sinceEpochMs);
}
