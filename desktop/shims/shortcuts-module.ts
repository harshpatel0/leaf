import { absent, later, now } from './none';

export default absent({
  hasShortcutHostPermission: later(false), getShortcuts: later([]), getAllShortcuts: later([]), launchShortcut: later(false), setPinnedShortcuts: later(false),
  isAvailable: now(false),
});
