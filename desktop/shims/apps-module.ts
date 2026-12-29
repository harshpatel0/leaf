import { useBackgroundStore } from '@/data/backgroundStore';

import { later, nothing, now } from './none';
import { call, onPhone, present, sparing, takenOver } from './phone';

const apps = sparing(() => call('apps.list'), { of: ['apps'], forMs: 600_000, atLeastMs: 0 });

export default present({
  getApps: apps.get, getWebApps: later([]), removeWebApp: nothing, hasAllFilesAccess: now(false), getDeviceState: now(null),
  requestAllFilesAccess: nothing, exportSystemWallpaper: later(null), setWallpaper: later(false),
  launch: (name: string, activity: string | null) => takenOver.launch?.(name) ?? onPhone('apps.launch', name, activity),
  launchFrom: (name: string, activity: string | null) => takenOver.launch?.(name) ?? onPhone('apps.launch', name, activity),
  isLockAccessEnabled: now(false), openAccessibilitySettings: nothing, lockScreen: now(false), isWellbeingAccessEnabled: now(false),
  setWellbeingLimits: nothing, finishShare: nothing, takePendingBlock: now(null), wellbeingState: now(null), wellbeingGrant: now(false),
  restartApp: nothing, postLiveUpdate: nothing, cancelLiveUpdate: nothing, cancelLiveUpdatesExcept: nothing, getSystemColors: now(null),
  // The phone has worked it out, and sent it with the picture.
  getImageSeed: async () => useBackgroundStore.getState().seed,
  isWallpaperBlurSupported: now(false), setWallpaperBlur: later(false),
});
