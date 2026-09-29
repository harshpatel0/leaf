export interface NativeApp {
  packageName: string;
  activityName: string;
  label: string;
  /** `file://` URI of the rendered icon PNG, or null if the icon failed to render. */
  iconUri: string | null;
  isSystem: boolean;
  firstInstallTime: number;
  /** Category declared in the app's manifest (Android 8+), or null if it declares none. */
  category: NativeAppCategory | null;
}

export type NativeAppCategory = 'game' | 'audio' | 'video' | 'image' | 'social' | 'news' | 'maps' | 'productivity';

export interface PackagesChangedEvent {
  packageName: string;
  change: 'added' | 'removed' | 'changed';
}

export type AppsModuleEvents = {
  onPackagesChanged: (event: PackagesChangedEvent) => void;
};

export interface ExportedWallpaper {
  /** `file://` JPEG of the system wallpaper. Changes whenever the wallpaper does. */
  uri: string;
  /** System wallpaper id, or -1 if the system wouldn't say. */
  id: number;
}
