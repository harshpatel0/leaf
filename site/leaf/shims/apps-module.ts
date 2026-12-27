import { useWellbeingStore } from '@/data/wellbeingStore';

import { later, nothing, now } from '../../../desktop/shims/none';
import { appsNow, MINUTES } from '../made/apps';
import { native } from '../made/changes';
import { allowed, launch } from '../phone/launch';

export default native({
  getApps: async () => appsNow(), getWebApps: later([]), removeWebApp: nothing, launch, launchFrom: launch,
  wellbeingState: (name: string) => ({ usedMs: (MINUTES[name] ?? 0) * 60_000, nextGrantAt: 0, strict: false, waitSeconds: useWellbeingStore.getState().limits[name]?.waitSeconds ?? 5, windowMinutes: 2 }),
  wellbeingGrant: (name: string) => !!allowed.add(name),
  isWellbeingAccessEnabled: now(true), setWellbeingLimits: nothing, takePendingBlock: now(null), getDeviceState: now(null),
  hasAllFilesAccess: now(false), requestAllFilesAccess: nothing, exportSystemWallpaper: later(null), setWallpaper: later(false), getImageSeed: later('#c98a5b'),
  isLockAccessEnabled: now(false), openAccessibilitySettings: nothing, lockScreen: now(false), finishShare: nothing, restartApp: nothing,
  postLiveUpdate: nothing, cancelLiveUpdate: nothing, cancelLiveUpdatesExcept: nothing, getSystemColors: now(null), isWallpaperBlurSupported: now(false), setWallpaperBlur: later(false),
});
