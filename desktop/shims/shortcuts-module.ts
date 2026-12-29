import { absent, later, now } from './none';
import { takenOver } from './phone';

export default absent({
  hasShortcutHostPermission: later(false), getShortcuts: later([]), getAllShortcuts: later([]), setPinnedShortcuts: later(false),
  // The tray's Leaf opens one as it does an app: on your phone.
  launchShortcut: async (pkg: string, id: string) => takenOver.launch?.(`sc:${pkg}/${id}`) ?? false,
  isAvailable: now(false),
});
