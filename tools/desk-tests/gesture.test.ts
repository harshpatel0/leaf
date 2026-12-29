/** Where one touchpad swipe in LeafDesk's tray ends and the next begins (desktop/ui/tray/launcher/gesture.ts). */
import { expect, test } from 'bun:test';

import { startsGesture, trace } from '../../desktop/ui/tray/launcher/gesture';

/** A turn of the wheel every 16ms from `from`, along x. It's spent once it has gone far enough to turn the page. */
function swipes(turns: number[], from = 0): number {
  const at = trace();
  let gone = 0;
  let spent = false;
  let gestures = 0;
  turns.forEach((x, i) => {
    if (startsGesture(at, x, 0, from + i * 16, spent)) [gone, spent, gestures] = [0, false, gestures + 1];
    gone += x;
    if (Math.abs(gone) > 60) spent = true;
  });
  return gestures;
}

const PUSH = [2, 8, 20, 38, 52, 60, 58];
/** What a Mac keeps sending after the fingers have gone. */
const GLIDE = [50, 43, 37, 31, 26, 22, 18, 15, 12, 10, 8, 7, 6, 5, 4];

test('a swipe and its glide are one gesture', () => {
  expect(swipes([...PUSH, ...GLIDE, 3, 3, 2, 2, 1, 1, 1])).toBe(1);
});

test('a second swipe in the glide of the first is its own, with no gap between', () => {
  expect(swipes([...PUSH, ...GLIDE.slice(0, 8), ...PUSH, ...GLIDE])).toBe(2);
  // Made so soon that the glide was still fast: the fingers stop it, and start slow.
  expect(swipes([...PUSH, ...GLIDE.slice(0, 3), ...PUSH, ...GLIDE])).toBe(2);
});

test('swiping back in the glide is its own too', () => {
  expect(swipes([...PUSH, ...GLIDE.slice(0, 4), ...PUSH.map((x) => -x)])).toBe(2);
});

test('one big turn in a glide, as two put together, is not a swipe', () => {
  expect(swipes([...PUSH, ...GLIDE.slice(0, 10), 24, 8, 7, 6, 5])).toBe(1);
});

test('after a rest, anything is a new gesture', () => {
  const at = trace();
  expect(startsGesture(at, 20, 0, 0, false)).toBe(true);
  expect(startsGesture(at, 18, 0, 16, true)).toBe(false);
  expect(startsGesture(at, 6, 0, 400, true)).toBe(true);
});
