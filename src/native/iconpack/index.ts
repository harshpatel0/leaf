import IconpackModule from 'iconpack-module';
import type { IconPackSummary, IconTarget } from 'iconpack-module';

export type { IconPackSummary, IconTarget };

/**
 * Sole app-level entry point for the iconpack-module native calls — nothing
 * outside `src/native/**` should import `iconpack-module` directly.
 */
export function listIconPacks(): Promise<IconPackSummary[]> {
  return IconpackModule.listIconPacks();
}

export function resolveIconPackIcons(iconPackPackage: string, apps: IconTarget[]): Promise<Record<string, string>> {
  return IconpackModule.resolveIcons(iconPackPackage, apps);
}

export function clearIconPackCache(): void {
  IconpackModule.clearCache();
}
