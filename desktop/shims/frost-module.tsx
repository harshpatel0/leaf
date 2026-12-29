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

/** As soft as the phone's (FrostView.kt), and made as it makes it: from a copy a quarter the size, blurred by 8. */
const SHRINK = 4;
const RADIUS = 8;

interface Glass {
  element: HTMLElement;
  picture: Picture;
  /** Where it was last put. */
  at: string;
}

interface Picture {
  width: number;
  height: number;
  /** The blurred copy, once it's made. */
  uri: string;
}

const glasses = new Set<Glass>();
let frame = 0;
let made: { of: string; picture: Promise<Picture> } | null = null;

/** A run of pixels along one way, averaged with its neighbours. Three of these, both ways, are a blur. */
function smear(from: Uint8ClampedArray, to: Uint8ClampedArray, lines: number, length: number, step: number, next: number) {
  for (let line = 0; line < lines; line++) {
    for (let channel = 0; channel < 4; channel++) {
      const start = line * next + channel;
      const pixel = (i: number) => from[start + Math.min(length - 1, Math.max(0, i)) * step];
      let sum = 0;
      for (let i = -RADIUS; i <= RADIUS; i++) sum += pixel(i);
      for (let i = 0; i < length; i++) {
        to[start + i * step] = sum / (RADIUS * 2 + 1);
        sum += pixel(i + RADIUS + 1) - pixel(i - RADIUS);
      }
    }
  }
}

/**
 * The picture as the window has it, covering it from the middle, blurred. Worked out here, pixel by pixel, as Safari's engine (the
 * Mac's window, and Linux's) can't blur a canvas. Once for each picture, not for each surface: a blur of its own on every one of
 * them held the window up for long enough that swipes arrived late.
 */
function blurred(source: string): Promise<Picture> {
  const of = `${window.innerWidth}x${window.innerHeight} ${source}`;
  if (made?.of === of) return made.picture;
  const picture = new Promise<Picture>((done) => {
    const image = new Image();
    image.onload = () => {
      const { innerWidth, innerHeight } = window;
      const canvas = document.createElement('canvas');
      const width = (canvas.width = Math.ceil(innerWidth / SHRINK));
      const height = (canvas.height = Math.ceil(innerHeight / SHRINK));
      const context = canvas.getContext('2d')!;
      const scale = Math.max(width / image.width, height / image.height);
      context.drawImage(image, (width - image.width * scale) / 2, (height - image.height * scale) / 2, image.width * scale, image.height * scale);
      const pixels = context.getImageData(0, 0, width, height);
      const other = new Uint8ClampedArray(pixels.data.length);
      for (let pass = 0; pass < 3; pass++) {
        smear(pixels.data, other, height, width, 4, width * 4);
        smear(other, pixels.data, width, height, width * 4, 4);
      }
      context.putImageData(pixels, 0, 0);
      done({ width: innerWidth, height: innerHeight, uri: canvas.toDataURL() });
    };
    image.src = source;
  });
  made = { of, picture };
  return picture;
}

/** Keeps every surface showing what's behind where it is now, as it moves. All are looked at before any is written to. */
function follow() {
  const { innerWidth, innerHeight } = window;
  const moved: [Glass, string][] = [];
  for (const glass of glasses) {
    const { left, top, right, bottom } = glass.element.getBoundingClientRect();
    // Out of sight, it's left as it is.
    if (right <= 0 || bottom <= 0 || left >= innerWidth || top >= innerHeight) continue;
    const at = `${-left}px ${-top}px`;
    if (at !== glass.at) moved.push([glass, at]);
  }
  for (const [glass, at] of moved) glass.element.style.backgroundPosition = glass.at = at;
  frame = glasses.size ? requestAnimationFrame(follow) : 0;
}

/** Has the surface show its own piece of the blurred picture. */
function slice(element: HTMLElement, source: string): () => void {
  let glass: Glass | null = null;
  let gone = false;
  void blurred(source).then((picture) => {
    if (gone) return;
    glass = { element, picture, at: '' };
    Object.assign(element.style, { backgroundImage: `url("${picture.uri}")`, backgroundRepeat: 'no-repeat', backgroundSize: `${picture.width}px ${picture.height}px` });
    glasses.add(glass);
    frame ||= requestAnimationFrame(follow);
  });
  return () => {
    gone = true;
    if (glass) glasses.delete(glass);
    element.style.backgroundImage = '';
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
