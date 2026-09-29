import { NativeModule, requireNativeModule } from 'expo';

import type { IconPackSummary, IconTarget } from './IconpackModule.types';

declare class IconpackModule extends NativeModule<{}> {
  listIconPacks(): Promise<IconPackSummary[]>;
  /** packageName -> `file://` URI for every given app this pack has an icon for. */
  resolveIcons(iconPackPackage: string, apps: IconTarget[]): Promise<Record<string, string>>;
  /** Drops parsed appfilters and every rendered icon on disk. */
  clearCache(): void;
}

export default requireNativeModule<IconpackModule>('IconpackModule');
