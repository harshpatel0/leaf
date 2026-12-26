import { useBackgroundStore } from '@/data/backgroundStore';
import { useUiStore } from '@/data/uiStore';
import type { DeskLook } from '@/desk/format';

import type { WindowFeature } from '../link/feature';
import { leads } from '../link/host';
import { ask, fast, keepSoon, useLink } from '../link/link';

interface Worn {
  look: DeskLook;
  /** The picture behind everything, and which it is. */
  picture: { of: string; uri: string } | null;
}

let worn: Worn | null = null;

function wear(next: Worn) {
  worn = next;
  const { seed, wallpaper, ...ui } = next.look;
  useUiStore.setState(ui);
  // An older one stays until the new one is here, which Bluetooth isn't up to.
  const photoUri = wallpaper ? (next.picture?.uri ?? null) : null;
  // Leaf's store forgets the colour along with a picture, so it's said again after.
  useBackgroundStore.setState({ source: photoUri ? 'photo' : 'none', photoUri, seed });
  useBackgroundStore.setState({ seed });
}

/** As many pixels as this screen has, whichever way round the picture is: sharp when it fills the window. The tray's window is small. */
const longest = () => (leads ? Math.min(3840, Math.max(1920, Math.round(2 * Math.max(window.screen.width, window.screen.height) * window.devicePixelRatio))) : 1920);

/** Never over Bluetooth: it waits for something faster. */
async function fetchPicture() {
  const of = worn?.look.wallpaper;
  if (!of || worn?.picture?.of === of || !fast()) return;
  const { type, data } = await ask('image', { uri: of, size: longest() });
  if (worn?.look.wallpaper !== of) return;
  wear({ look: worn.look, picture: { of, uri: `data:${type};base64,${data}` } });
  keepSoon();
}

/** How Leaf looks, for another window. */
export const lookNow = (): DeskLook | null => worn?.look ?? null;

/** In a window with nothing behind it. */
export const wearPlain = (as: DeskLook): void => wear({ look: { ...as, wallpaper: null }, picture: null });

/** Leaf's theme, accent, font and the picture behind it all. */
export const look: WindowFeature = {
  name: 'look',
  hear: {
    hello: ({ look: next }) => {
      wear({ look: next, picture: worn?.picture ?? null });
      // Without it, LeafDesk is as Leaf is with no picture.
      fetchPicture().catch(() => {});
    },
  },
  start: () => {
    useLink.subscribe((now, before) => {
      if (fast(now) && !fast(before)) fetchPicture().catch(() => {});
    });
  },
  clear: () => {
    worn = null;
  },
  keep: () => worn,
  restore: (kept) => {
    // Kept by a LeafDesk from before pictures otherwise.
    if (kept && typeof kept === 'object' && 'look' in kept) wear(kept as Worn);
  },
};
