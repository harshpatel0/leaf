import { PixelRatio, Platform } from 'react-native';

import AppsModule, {
  type ExportedWallpaper,
  type LiveUpdateSpec,
  type NativeApp,
  type NativeAppCategory,
  type NativeWebApp,
  type PackagesChangedEvent,
  type UpdateSaid,
} from 'apps-module';

export type { ExportedWallpaper, LiveUpdateSpec, NativeApp, NativeAppCategory, NativeWebApp, PackagesChangedEvent, UpdateSaid };

/**
 * Sole app-level entry point for the apps-module native calls - nothing
 * outside `src/native/**` should import `apps-module` directly.
 */
export function getApps(): Promise<NativeApp[]> {
  return AppsModule.getApps();
}

export function launchApp(packageName: string, activityName: string | null = null): boolean {
  return AppsModule.launch(packageName, activityName);
}

/** Launch growing out of `rect` (window dp - converted to pixels here). */
export function launchAppFrom(
  packageName: string,
  activityName: string | null,
  rect: { x: number; y: number; w: number; h: number },
): boolean {
  const px = PixelRatio.get();
  return AppsModule.launchFrom(packageName, activityName, rect.x * px, rect.y * px, rect.w * px, rect.h * px);
}

/** Whether the accessibility service that can lock the screen is switched on (older builds: false). */
export function isLockAccessEnabled(): boolean {
  return typeof AppsModule.isLockAccessEnabled === 'function' && AppsModule.isLockAccessEnabled();
}

export function openAccessibilitySettings(): void {
  if (typeof AppsModule.openAccessibilitySettings === 'function') AppsModule.openAccessibilitySettings();
}

export interface WellbeingState {
  usedMs: number;
  /** Epoch ms strict mode next lets the app open (0 = now). */
  nextGrantAt: number;
  strict: boolean;
  waitSeconds: number;
  windowMinutes: number;
}

/** Whether the App Limiter's accessibility service is on (older builds: false). */
export function isWellbeingAccessEnabled(): boolean {
  return typeof AppsModule.isWellbeingAccessEnabled === 'function' && AppsModule.isWellbeingAccessEnabled();
}

export function setWellbeingLimits(json: string): void {
  if (typeof AppsModule.setWellbeingLimits === 'function') AppsModule.setWellbeingLimits(json);
}

export function takePendingBlock(): string | null {
  return typeof AppsModule.takePendingBlock === 'function' ? AppsModule.takePendingBlock() : null;
}

export function wellbeingState(packageName: string): WellbeingState | null {
  return typeof AppsModule.wellbeingState === 'function' ? AppsModule.wellbeingState(packageName) : null;
}

export function wellbeingGrant(packageName: string): boolean {
  return typeof AppsModule.wellbeingGrant === 'function' && AppsModule.wellbeingGrant(packageName);
}

/** Locks the screen. False when it can't (no access yet, or a build from before this existed). */
export function lockScreen(): boolean {
  return typeof AppsModule.lockScreen === 'function' && AppsModule.lockScreen();
}

/** The dominant colour of a picture (file:// uri) as hex; null if unreadable or an older build. */
export async function getImageSeed(uri: string): Promise<string | null> {
  return typeof AppsModule.getImageSeed === 'function' ? AppsModule.getImageSeed(uri).catch(() => null) : null;
}

/** Material You colours (older builds / Android < 12: null). */
export function getSystemColors(): Record<string, string> | null {
  return typeof AppsModule.getSystemColors === 'function' ? AppsModule.getSystemColors() : null;
}

export function isWallpaperBlurSupported(): boolean {
  return AppsModule.isWallpaperBlurSupported();
}

export function setWallpaperBlur(radiusPx: number): Promise<boolean> {
  return AppsModule.setWallpaperBlur(radiusPx);
}

/** Locked / screen on right now; null on a build from before this existed. */
export function deviceState(): { locked: boolean; screenOn: boolean } | null {
  try {
    return AppsModule.getDeviceState();
  } catch {
    return null;
  }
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

/** Closes the Save to Leaf window (a no-op on a build from before sharing). */
export function finishShare(): void {
  if (typeof AppsModule.finishShare === 'function') AppsModule.finishShare();
}

/** Sets a picture (file:// URI) as the phone's own wallpaper. */
export function setSystemWallpaper(uri: string, which: WallpaperScreen): Promise<boolean> {
  return AppsModule.setWallpaper(uri, which);
}

/** Web apps (PWAs) browsers have added to Leaf. Empty on a build from before they existed. */
export async function getWebApps(): Promise<NativeWebApp[]> {
  if (typeof AppsModule.getWebApps !== 'function') return [];
  return AppsModule.getWebApps().catch(() => []);
}

export function removeWebApp(packageName: string, shortcutId: string): void {
  if (typeof AppsModule.removeWebApp === 'function') AppsModule.removeWebApp(packageName, shortcutId);
}

/** Fires when a browser adds a web app (or one is removed). Returns an unsubscribe fn. */
export function onWebAppsChanged(listener: () => void): () => void {
  const subscription = AppsModule.addListener('onWebAppsChanged', listener);
  return () => subscription.remove();
}

/** Fires on install / uninstall / update / enable-disable. Returns an unsubscribe fn. */
export function onPackagesChanged(listener: (event: PackagesChangedEvent) => void): () => void {
  const subscription = AppsModule.addListener('onPackagesChanged', listener);
  return () => subscription.remove();
}

/** Native live-update calls are missing on a build from before they existed: do nothing then. */
function hasLiveUpdates(): boolean {
  return typeof AppsModule.postLiveUpdate === 'function';
}

export function postLiveUpdate(tag: string, spec: LiveUpdateSpec): void {
  if (hasLiveUpdates()) AppsModule.postLiveUpdate(tag, spec);
}

export function cancelLiveUpdate(tag: string): void {
  if (hasLiveUpdates()) AppsModule.cancelLiveUpdate(tag);
}

export function cancelLiveUpdatesExcept(keep: string[]): void {
  if (hasLiveUpdates()) AppsModule.cancelLiveUpdatesExcept(keep);
}

/**
 * Restarts Leaf in a fresh process (frees all memory). False on a build from
 * before this existed - the caller falls back to a JS reload.
 */
export function restartApp(): boolean {
  if (typeof AppsModule.restartApp !== 'function') return false;
  AppsModule.restartApp();
  return true;
}

/** Whether Leaf can put a newer Leaf in without Android asking: Android 12 and up, and not on a build from before this existed. */
export const canUpdateQuietly = (): boolean => Number(Platform.Version) >= 31 && typeof AppsModule.stageUpdate === 'function';

/** Whether you've let Leaf install its own updates, in Android's settings. */
export const mayInstallUpdates = (): boolean => AppsModule.mayInstallUpdates();
export const stageUpdate = (uri: string): Promise<number> => AppsModule.stageUpdate(uri);
export const installUpdateWhenAway = (id: number): void => AppsModule.installUpdateWhenAway(id);
export const installUpdateNow = (id: number): void => AppsModule.installUpdateNow(id);

/** Why one didn't go in. When one does, this Leaf is gone. */
export function onUpdateSaid(listener: (what: UpdateSaid) => void): void {
  AppsModule.addListener('onUpdateSaid', ({ what }) => listener(what));
}
