import { useEffect, useRef } from 'react';
import { StyleSheet, View, type ViewProps } from 'react-native';

import { host } from '../ui/link/host';
import { elementOf } from '../ui/parts/mouse';

/**
 * Leaf's frosted glass. The tray's Leaf has it as the phone does, so it looks the same and covers what's under it: each surface
 * shows its own part of a blurred copy of the picture. LeafDesk's own windows blur what's really behind, by as much for its size.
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

/** As the phone makes it (FrostView.kt): a quarter the size, blurred by a quarter as much. */
const SMALLER = 4;
const RADIUS = 8;
let made: { of: string; picture: Promise<string> } | null = null;

/** One blurred copy of the picture, shaped like the window, for every surface. */
function blurred(source: string): Promise<string> {
  const of = `${window.innerWidth}x${window.innerHeight} ${source}`;
  if (made?.of === of) return made.picture;
  const picture = new Promise<string>((done, failed) => {
    const image = new Image();
    image.onerror = failed;
    image.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(window.innerWidth / SMALLER);
      canvas.height = Math.ceil(window.innerHeight / SMALLER);
      const ink = canvas.getContext('2d')!;
      // As the background has it: covering the window, from the middle.
      const draw = (beyond: number) => {
        const scale = Math.max((canvas.width + 2 * beyond) / image.width, (canvas.height + 2 * beyond) / image.height);
        ink.drawImage(image, (canvas.width - image.width * scale) / 2, (canvas.height - image.height * scale) / 2, image.width * scale, image.height * scale);
      };
      draw(0);
      ink.filter = `blur(${RADIUS}px)`;
      // A little past the edges, which would otherwise fade.
      draw(RADIUS);
      done(canvas.toDataURL('image/jpeg', 0.9));
    };
    image.src = source;
  });
  made = { of, picture };
  return picture;
}

/** Keeps the surface showing what's behind where it is now, as it moves. */
function slice(glass: HTMLElement, source: string): () => void {
  let frame = 0;
  let gone = false;
  let at = '';
  blurred(source).then(
    (url) => {
      if (gone) return;
      glass.style.backgroundImage = `url(${url})`;
      glass.style.backgroundRepeat = 'no-repeat';
      const follow = () => {
        const { left, top } = glass.getBoundingClientRect();
        const next = `${-left}px ${-top}px / ${window.innerWidth}px ${window.innerHeight}px`;
        if (next !== at) {
          at = next;
          glass.style.backgroundPosition = `${-left}px ${-top}px`;
          glass.style.backgroundSize = `${window.innerWidth}px ${window.innerHeight}px`;
        }
        frame = requestAnimationFrame(follow);
      };
      follow();
    },
    () => {},
  );
  return () => {
    gone = true;
    cancelAnimationFrame(frame);
    glass.style.backgroundImage = '';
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
