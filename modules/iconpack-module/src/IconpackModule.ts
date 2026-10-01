import { NativeModule, requireNativeModule } from 'expo';

import type { IconPackSummary, IconTarget } from './IconpackModule.types';

declare class IconpackModule extends NativeModule<{}> {
  listIconPacks(): Promise<IconPackSummary[]>;
  /** packageName -> `file://` URI for every given app this pack has an icon for. */
  resolveIcons(iconPackPackage: string, apps: IconTarget[]): Promise<Record<string, string>>;
  /** Package names of the given apps this pack has an icon for (nothing drawn). */
  coverage(iconPackPackage: string, apps: IconTarget[]): Promise<string[]>;
  /** Every icon the pack ships, as drawable names (sorted) - for browsing. */
  listPackIcons(iconPackPackage: string): Promise<string[]>;
  /** Draws one of the pack's icons and returns its `file://` URI (null if the pack has no such icon). */
  renderPackIcon(iconPackPackage: string, drawableName: string): Promise<string | null>;
  /** Drops parsed appfilters and every rendered icon on disk. */
  clearCache(): void;
}

export default requireNativeModule<IconpackModule>('IconpackModule');
