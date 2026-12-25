import { absent, later, nothing, now } from './none';

export default absent({
  getApps: later([]), getWebApps: later([]), removeWebApp: nothing, hasAllFilesAccess: now(false), getDeviceState: now(null),
  requestAllFilesAccess: nothing, exportSystemWallpaper: later(null), setWallpaper: later(false), launch: now(false), launchFrom: now(false),
  isLockAccessEnabled: now(false), openAccessibilitySettings: nothing, lockScreen: now(false), isWellbeingAccessEnabled: now(false),
  setWellbeingLimits: nothing, finishShare: nothing, takePendingBlock: now(null), wellbeingState: now(null), wellbeingGrant: now(false),
  restartApp: nothing, postLiveUpdate: nothing, cancelLiveUpdate: nothing, cancelLiveUpdatesExcept: nothing, getSystemColors: now(null),
  getImageSeed: later(null), isWallpaperBlurSupported: now(false), setWallpaperBlur: later(false),
});
