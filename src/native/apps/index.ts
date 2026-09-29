import { PixelRatio } from 'react-native';

import AppsModule, {
  type ExportedWallpaper,
  type NativeApp,
  type NativeAppCategory,
  type PackagesChangedEvent,
} from 'apps-module';

export type { ExportedWallpaper, NativeApp, NativeAppCategory, PackagesChangedEvent };

/**
 * Sole app-level entry point for the apps-module native calls — nothing
 * outside `src/native/**` should import `apps-module` directly.
 */
export function getApps(): Promise<NativeApp[]> {
  return AppsModule.getApps();
}

export function launchApp(packageName: string, activityName: string | null = null): boolean {
  return AppsModule.launch(packageName, activityName);
}

/** Launch growing out of `rect` (window dp — converted to pixels here). */
export function launchAppFrom(
  packageName: string,
  activityName: string | null,
  rect: { x: number; y: number; w: number; h: number },
): boolean {
  const px = PixelRatio.get();
  return AppsModule.launchFrom(packageName, activityName, rect.x * px, rect.y * px, rect.w * px, rect.h * px);
}

export function isWallpaperBlurSupported(): boolean {
  return AppsModule.isWallpaperBlurSupported();
}

export function setWallpaperBlur(radiusPx: number): Promise<boolean> {
  return AppsModule.setWallpaperBlur(radiusPx);
}

export function hasAllFilesAccess(): boolean {
  return AppsModule.hasAllFilesAccess();
}

export function requestAllFilesAccess(): void {
  AppsModule.requestAllFilesAccess();
}

export function exportSystemWallpaper(): Promise<ExportedWallpaper | null> {
  return AppsModule.exportSystemWallpaper();
}

export type WallpaperScreen = 'home' | 'lock' | 'both';

/** Sets a picture (file:// URI) as the phone's own wallpaper. */
export function setSystemWallpaper(uri: string, which: WallpaperScreen): Promise<boolean> {
  return AppsModule.setWallpaper(uri, which);
}

/** Fires on install / uninstall / update / enable-disable. Returns an unsubscribe fn. */
export function onPackagesChanged(listener: (event: PackagesChangedEvent) => void): () => void {
  const subscription = AppsModule.addListener('onPackagesChanged', listener);
  return () => subscription.remove();
}
