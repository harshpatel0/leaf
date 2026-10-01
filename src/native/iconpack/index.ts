import IconpackModule from 'iconpack-module';
import type { IconPackSummary, IconTarget } from 'iconpack-module';

export type { IconPackSummary, IconTarget };

/**
 * Sole app-level entry point for the iconpack-module native calls - nothing
 * outside `src/native/**` should import `iconpack-module` directly.
 */
export function listIconPacks(): Promise<IconPackSummary[]> {
  return IconpackModule.listIconPacks();
}

export function resolveIconPackIcons(iconPackPackage: string, apps: IconTarget[]): Promise<Record<string, string>> {
  return IconpackModule.resolveIcons(iconPackPackage, apps);
}

/**
 * Which of `apps` the pack themes. Null on a build from before this existed
 * (the native side needs a rebuild), so callers just hide the figure.
 */
export async function iconPackCoverage(iconPackPackage: string, apps: IconTarget[]): Promise<string[] | null> {
  if (typeof IconpackModule.coverage !== 'function') return null;
  return IconpackModule.coverage(iconPackPackage, apps);
}

/**
 * Every icon a pack ships, as names to pass to `renderIconPackIcon`. Empty on a build from
 * before this existed (the native side needs a rebuild).
 */
export async function listIconPackIcons(iconPackPackage: string): Promise<string[]> {
  if (typeof IconpackModule.listPackIcons !== 'function') return [];
  return IconpackModule.listPackIcons(iconPackPackage);
}

/** One of a pack's icons drawn to a `file://` URI, or null. */
export async function renderIconPackIcon(iconPackPackage: string, drawableName: string): Promise<string | null> {
  if (typeof IconpackModule.renderPackIcon !== 'function') return null;
  return IconpackModule.renderPackIcon(iconPackPackage, drawableName);
}

export function clearIconPackCache(): void {
  IconpackModule.clearCache();
}
