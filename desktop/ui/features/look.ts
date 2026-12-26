import { useBackgroundStore } from '@/data/backgroundStore';
import { useUiStore } from '@/data/uiStore';
import type { DeskLook } from '@/desk/format';

import type { WindowFeature } from '../link/feature';
import { fetching } from '../link/fetching';
import { leads } from '../link/host';
import { ask, keepSoon } from '../link/link';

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
  const photoUri = next.picture && next.picture.of === wallpaper ? next.picture.uri : null;
  // Leaf's store forgets the colour along with a picture, so it's said again after.
  useBackgroundStore.setState({ source: photoUri ? 'photo' : 'none', photoUri, seed });
  useBackgroundStore.setState({ seed });
}

/** As many pixels as this screen has, whichever way round the picture is: sharp when it fills the window. The tray's window is small. */
const longest = () => (leads ? Math.min(3840, Math.max(1920, Math.round(2 * Math.max(window.screen.width, window.screen.height) * window.devicePixelRatio))) : 1920);

async function fetchPicture(of: string) {
  const done = fetching('Fetching your wallpaper…');
  const { type, data } = await ask('image', { uri: of, size: longest() }).finally(done);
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
      if (next.wallpaper && worn?.picture?.of !== next.wallpaper) fetchPicture(next.wallpaper).catch(() => {});
    },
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
