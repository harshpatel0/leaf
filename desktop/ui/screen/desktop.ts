import { useEffect, type RefObject } from 'react';

import type { ScreenDesktop } from '../link/host';

import { send } from './input';

/** Its size only changes once you've stopped dragging: the phone starts its picture again each time. */
const SETTLED = 250;
/** Longer than this, and phones give up on making a picture of it. */
const LONGEST = 3840;

/** As big as the space there is for it, with one of its pixels to each of this screen's, or fewer (`sharp`: false). */
export function desktopIn(space: HTMLElement, sharp: boolean): ScreenDesktop {
  const { width, height } = space.getBoundingClientRect();
  const scale = Math.min(sharp ? window.devicePixelRatio : 1, LONGEST / Math.max(width, height, 1));
  const pixels = (length: number) => Math.max(200, Math.round(length * scale));
  return { width: pixels(width), height: pixels(height), dpi: Math.round(160 * scale) };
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
      // Its pixels stay the size they began.
      const scale = Math.min(last.dpi / 160, LONGEST / Math.max(width, height, 1));
      const now = { ...last, width: Math.max(200, Math.round(width * scale)), height: Math.max(200, Math.round(height * scale)) };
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
