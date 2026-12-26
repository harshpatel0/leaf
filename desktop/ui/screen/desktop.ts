import { useEffect, type RefObject } from 'react';

import type { ScreenDesktop } from '../link/host';
import type { Prefs } from '../link/prefs';

import { send } from './input';

/** Its size only changes once you've stopped dragging: the phone starts its picture again each time. */
const SETTLED = 250;
/** Its longer side, in pixels, when it fills this screen. Phones give up on making a picture of anything longer than the first. */
const LONGEST: Record<Prefs['screen']['quality'], number> = { sharp: 3840, balanced: 1920, light: 1280 };

const least = (length: number) => Math.max(200, Math.round(length));

/** An app in a small window is worth more of them: its words are small, and there's little of it. */
const ALONE: Record<Prefs['screen']['quality'], { scale: number; longest: number }> = { sharp: { scale: 2, longest: 3840 }, balanced: { scale: 1.5, longest: 2880 }, light: { scale: 1, longest: 1280 } };

/** How many of its pixels go to one of the window's. For the whole of this screen from the start, as what's on it can't change size later. */
function scaleFor(quality: Prefs['screen']['quality'], alone: boolean): number {
  const { width, height } = window.screen;
  if (alone) return Math.min(ALONE[quality].scale, ALONE[quality].longest / Math.max(width, height, 1));
  return Math.min(quality === 'sharp' ? window.devicePixelRatio : 1, LONGEST[quality] / Math.max(width, height, 1));
}

/** As big as the space there is for it. */
export function desktopIn(space: HTMLElement, quality: Prefs['screen']['quality'], alone: boolean): ScreenDesktop {
  const { width, height } = space.getBoundingClientRect();
  const scale = scaleFor(quality, alone);
  return { width: least(width * scale), height: least(height * scale), dpi: Math.round(160 * scale) };
}

/** Keeps the desktop as big as its space, for as long as it's `on`. */
export function useFilling(space: RefObject<HTMLElement | null>, began: RefObject<ScreenDesktop | null>, on: boolean): void {
  useEffect(() => {
    const within = space.current;
    if (!on || !within) return;
    let { current: last } = began;
    let soon: ReturnType<typeof setTimeout>;
    const follow = () => {
      if (!last) return;
      const { width, height } = within.getBoundingClientRect();
      // Its pixels stay the size they began, but for a window over several screens. Both sides alike, or it'd be stretched.
      const scale = Math.min(last.dpi / 160, LONGEST.sharp / Math.max(width, height, 1));
      const now = { ...last, width: least(width * scale), height: least(height * scale) };
      if (now.width === last.width && now.height === last.height) return;
      last = now;
      send({ do: 'size', width: now.width, height: now.height });
    };
    const watch = new ResizeObserver(() => {
      clearTimeout(soon);
      soon = setTimeout(follow, SETTLED);
    });
    watch.observe(within);
    return () => {
      clearTimeout(soon);
      watch.disconnect();
    };
  }, [space, began, on]);
}
