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

/** A web app (PWA) or other home-screen shortcut a browser or app asked Leaf to add. */
export interface NativeWebApp {
  /** The browser (or app) that owns the shortcut. */
  packageName: string;
  shortcutId: string;
  label: string;
  /** `file://` URI of the icon rendered when it was added, or null. */
  iconUri: string | null;
  /** Epoch ms. */
  addedAt: number;
}

/** Why a newer Leaf didn't go in: Android wants to ask first, you said no, there's no room, or anything else. */
export type UpdateSaid = 'asks' | 'stopped' | 'full' | 'failed';

export type AppsModuleEvents = {
  onWebAppsChanged: () => void;
  onUpdateSaid: (event: { what: UpdateSaid }) => void;
  onPackagesChanged: (event: PackagesChangedEvent) => void;
};

export interface ExportedWallpaper {
  /** `file://` JPEG of the system wallpaper. Changes whenever the wallpaper does. */
  uri: string;
  /** System wallpaper id, or -1 if the system wouldn't say. */
  id: number;
}

/** One of Leaf's own live notifications (a running timer, a flight in the air). */
export interface LiveUpdateSpec {
  kind: 'timer' | 'stopwatch' | 'flight' | 'sports';
  title: string;
  text?: string;
  subText?: string;
  /** Status-bar chip on Android 16+ ("4:32", "2h 10m"). */
  chip?: string;
  /** Epoch ms for a system-ticked clock: counts down to it with `countDown`, else up from it. */
  chronoBase?: number;
  countDown?: boolean;
  /** 0–1 progress bar. */
  progress?: number;
  /** Epoch ms after which it removes itself. */
  timeoutAt?: number;
  /** ARGB accent, as a number. */
  color?: number;
}
