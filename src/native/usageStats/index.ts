import UsageStatsModule from 'usage-stats-module';

/**
 * Sole app-level entry point for the usage-stats-module native calls — nothing
 * outside `src/native/**` should import `usage-stats-module` directly.
 */
export function hasUsageAccess(): Promise<boolean> {
  return UsageStatsModule.hasUsageAccess();
}

export function getUsageMinutes(packageNames: string[], sinceEpochMs: number): Promise<Record<string, number>> {
  return UsageStatsModule.getUsageMinutes(packageNames, sinceEpochMs);
}
