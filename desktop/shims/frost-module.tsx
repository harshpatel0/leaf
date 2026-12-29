import { useEffect, useRef } from 'react';
import { StyleSheet, View, type ViewProps } from 'react-native';

import { host } from '../ui/link/host';
import { elementOf } from '../ui/parts/mouse';

/**
 * Leaf's frosted glass. The tray's Leaf has it as the phone does, so it looks the same and covers what's under it: each surface
 * shows its own part of the picture, blurred. LeafDesk's own windows blur what's really behind, by as much for its size.
 */
const pictured = host.window === 'tray';

export function FrostView({ source, style, ...props }: ViewProps & { source: string | null }) {
  const ref = useRef<View>(null);
  useEffect(() => {
    const glass = elementOf(ref);
    if (!glass || !source) return;
    return pictured ? slice(glass, source) : drawnOnceThere(glass);
  }, [source]);
  return <View ref={ref} {...props} style={[style, source && !pictured ? (blur as object) : null]} />;
}

/** As soft as the phone's (FrostView.kt), which blurs a copy a quarter the size by 8. */
const RADIUS = 32;
/** How far past the surface the picture is drawn, so its edges don't fade. */
const BEYOND = RADIUS * 2;

/**
 * Keeps the surface showing what's behind where it is now, as it moves: its own piece of the picture, blurred. Not drawn
 * into a canvas first, as Safari's engine (the Mac's window, and Linux's) can't blur one.
 */
function slice(glass: HTMLElement, source: string): () => void {
  const piece = document.createElement('div');
  Object.assign(piece.style, { position: 'absolute', inset: `${-BEYOND}px`, filter: `blur(${RADIUS}px)`, backgroundRepeat: 'no-repeat' });
  glass.style.overflow = 'hidden';
  glass.appendChild(piece);
  let frame = 0;
  let at = '';
  const image = new Image();
  image.onload = () => {
    piece.style.backgroundImage = `url("${source}")`;
    const follow = () => {
      const { left, top } = glass.getBoundingClientRect();
      // As the background has it: covering the window, from the middle. A little past it, or the edges would fade.
      const scale = Math.max((window.innerWidth + BEYOND) / image.width, (window.innerHeight + BEYOND) / image.height);
      const width = image.width * scale;
      const height = image.height * scale;
      const next = `${(window.innerWidth - width) / 2 - left + BEYOND}px ${(window.innerHeight - height) / 2 - top + BEYOND}px / ${width}px ${height}px`;
      if (next !== at) {
        at = next;
        const [position, size] = next.split(' / ');
        piece.style.backgroundPosition = position;
        piece.style.backgroundSize = size;
      }
      frame = requestAnimationFrame(follow);
    };
    follow();
  };
  image.src = source;
  return () => {
    image.onload = null;
    cancelAnimationFrame(frame);
    piece.remove();
  };
}

/** For this long it's looked at, which is longer than anything takes to fade in. */
const FRAMES = 180;

/**
 * Glass that arrives on something fading in is drawn with nothing to blur, and Chromium leaves it so until something about it
 * changes. So once it has faded in, it's blurred by a hair more.
 */
function drawnOnceThere(glass: HTMLElement): () => void {
  let left = FRAMES;
  let faded = false;
  let frame = requestAnimationFrame(function look() {
    let there = true;
    for (let at = glass.parentElement; at && there; at = at.parentElement) there = getComputedStyle(at).opacity === '1';
    if (!there) faded = true;
    else if (faded) return void (glass.style.backdropFilter = 'blur(20.1px)');
    if (--left > 0) frame = requestAnimationFrame(look);
  });
  return () => cancelAnimationFrame(frame);
}

const { blur } = StyleSheet.create({ blur: { backdropFilter: 'blur(20px)' } as object });
