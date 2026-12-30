import { useBackgroundStore } from '@/data/backgroundStore';
import { useUiStore } from '@/data/uiStore';
import type { DeskLook } from '@/desk/format';

import type { WindowFeature } from '../link/feature';
import { host, leads } from '../link/host';
import { ask, fast, useLink } from '../link/link';

/** The picture behind everything, and which it is. */
interface Picture {
  of: string;
  uri: string;
}

interface Worn {
  look: DeskLook;
  picture: Picture | null;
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

/** By itself: with the rest, it would be written again every time a card changes. */
async function keepPicture(picture: Picture) {
  const { phone } = useLink.getState();
  if (leads && phone) await host.call('keep_picture', { phone, json: JSON.stringify(picture) });
}

/** The one that was here last, then the phone's if that's another. Never over Bluetooth: it waits for something faster. */
async function fetchPicture() {
  const { phone } = useLink.getState();
  if (leads && phone && worn && !worn.picture) {
    const json = await host.call('kept_picture', { phone });
    if (json && worn && !worn.picture && useLink.getState().phone === phone) wear({ look: worn.look, picture: JSON.parse(json) as Picture });
  }
  const of = worn?.look.wallpaper;
  if (!of || worn?.picture?.of === of || !fast()) return;
  const { type, data } = await ask('image', { uri: of, size: longest() });
  if (worn?.look.wallpaper !== of) return;
  const picture = { of, uri: `data:${type};base64,${data}` };
  wear({ look: worn.look, picture });
  await keepPicture(picture);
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
  keep: () => worn && { look: worn.look },
  restore: (kept) => {
    // Kept by a LeafDesk from before pictures otherwise.
    if (!kept || typeof kept !== 'object' || !('look' in kept)) return;
    // One from before pictures were by themselves has it here.
    const { look: next, picture = null } = kept as Worn;
    wear({ look: next, picture });
    (picture ? keepPicture(picture) : fetchPicture()).catch(() => {});
  },
};
