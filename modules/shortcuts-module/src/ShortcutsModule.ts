import { NativeModule, requireNativeModule } from 'expo';

import type { NativeShortcut } from './ShortcutsModule.types';

declare class ShortcutsModule extends NativeModule<{}> {
  hasShortcutHostPermission(): Promise<boolean>;
  getShortcuts(packageName: string): Promise<NativeShortcut[]>;
  /** Every app's shortcuts (for search). Empty unless Canopy is the home app. */
  getAllShortcuts(): Promise<NativeShortcut[]>;
  launchShortcut(packageName: string, shortcutId: string): Promise<boolean>;
}

export default requireNativeModule<ShortcutsModule>('ShortcutsModule');
