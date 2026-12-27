import { NativeModule, requireNativeModule } from 'expo';

import type { AppsModuleEvents, ExportedWallpaper, LiveUpdateSpec, NativeApp, NativeWebApp } from './AppsModule.types';

declare class AppsModule extends NativeModule<AppsModuleEvents> {
  /** Every launchable activity, label-sorted. Renders missing icons to disk first. */
  getApps(): Promise<NativeApp[]>;
  /** Web apps (PWAs) a browser added to the home screen, minus any it has since taken away. */
  getWebApps(): Promise<NativeWebApp[]>;
  /** Takes a web app off Leaf (the caller unpins its shortcut with Android). */
  removeWebApp(packageName: string, shortcutId: string): void;
  /** Whether Canopy may read the system wallpaper (All-files access on Android 11+). */
  hasAllFilesAccess(): boolean;
  /** Whether the lock screen is up, and whether the screen is on. */
  getDeviceState(): { locked: boolean; screenOn: boolean };
  /** Opens the system screen to grant All-files access. */
  requestAllFilesAccess(): void;
  /** Copies the system wallpaper to a JPEG; null if unreadable (no access, or a live wallpaper). */
  exportSystemWallpaper(): Promise<ExportedWallpaper | null>;
  /** Sets the picture at `uri` (file://) as the phone's home and/or lock screen wallpaper. */
  setWallpaper(uri: string, which: 'home' | 'lock' | 'both'): Promise<boolean>;
  /** Starts the app's main activity. Returns false if the package has no launch intent. */
  launch(packageName: string, activityName: string | null): boolean;
  /** Starts it growing out of the rect (window pixels) - the launcher open animation. */
  launchFrom(packageName: string, activityName: string | null, x: number, y: number, w: number, h: number): boolean;
  /** Whether Leaf's lock-screen accessibility service is switched on in Android's settings. */
  isLockAccessEnabled(): boolean;
  /** Opens Android's Accessibility settings, where that service is switched on. */
  openAccessibilitySettings(): void;
  /** Locks the screen. False if the service isn't on. */
  lockScreen(): boolean;
  /** Whether the App Limiter's accessibility service is switched on in Android's settings. */
  isWellbeingAccessEnabled(): boolean;
  /** Hands the limiter its limits (JSON: package -> { mode, minutes, waitSeconds }). */
  setWellbeingLimits(json: string): void;
  /** Closes the Save to Leaf window (when that is the one showing). */
  finishShare(): void;
  /** A block the limiter couldn't show by itself: the package, once, if fresh. */
  takePendingBlock(): string | null;
  /** Today's use of one app, when strict mode next lets it open (epoch ms, 0 = now), and its gentle wait. */
  wellbeingState(packageName: string): { usedMs: number; nextGrantAt: number; strict: boolean; waitSeconds: number; windowMinutes: number };
  /** "Open for 2 minutes" (strict) / "Continue" (gentle). False when strict isn't due yet. */
  wellbeingGrant(packageName: string): boolean;
  /** Whether Android lets Leaf install apps, which its own updates count as. */
  mayInstallUpdates(): boolean;
  /** Gives Android a newer Leaf's APK (file://), to install later. Its id. */
  stageUpdate(uri: string): Promise<number>;
  /** Installs it once you've been in another app for a little while. */
  installUpdateWhenAway(id: number): void;
  /** Installs it now, for when Android wants to ask. */
  installUpdateNow(id: number): void;
  /** Ends Leaf's process and starts a fresh one. */
  restartApp(): void;
  /** Posts (or updates) Leaf's live notification for a card, tagged by its id. */
  postLiveUpdate(tag: string, spec: LiveUpdateSpec): void;
  cancelLiveUpdate(tag: string): void;
  /** Cancels every live notification whose tag isn't in `keep`. */
  cancelLiveUpdatesExcept(keep: string[]): void;
  /** Material You tonal palettes ("accent1_200", "neutral1_900"...) as hex; null before Android 12. */
  getSystemColors(): Record<string, string> | null;
  /** Dominant colour of the image at `uri` (file://) as hex; null if unreadable. */
  getImageSeed(uri: string): Promise<string | null>;
  /** Whether the system currently draws cross-window blur (Android 12+, not in battery saver). */
  isWallpaperBlurSupported(): boolean;
  /** Blur the wallpaper behind the launcher window; 0 disables. Resolves true if blur is now active. */
  setWallpaperBlur(radiusPx: number): Promise<boolean>;
}

export default requireNativeModule<AppsModule>('AppsModule');
