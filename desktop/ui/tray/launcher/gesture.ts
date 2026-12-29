/**
 * Where one touchpad swipe ends and the next begins. A page only hears a wheel, and a touchpad keeps turning it for a second or more
 * after you let go, longest on a Mac. A swipe made in that time arrives with no gap before it, so it's told apart by what it does: it
 * goes another way, or it speeds up where what was left of the last one could only slow down.
 */

/** This long without the wheel turning, and the next turn is a new gesture. */
export const QUIET_MS = 220;
/** Turns smaller than this are the noise of fingers settling. */
const NOISE = 4;
/** A swipe has died away once its turns are this much of its biggest one. */
const DIED = 0.35;

export type Trace = {
  last: number;
  /** Which way it's going: the axis, and the sign along it. */
  way: string;
  /** The biggest turn so far, and the smallest since. */
  peak: number;
  low: number;
  /** The turn before this one looked like fingers again. */
  rising: number;
};

export const trace = (): Trace => ({ last: -Infinity, way: '', peak: 0, low: 0, rising: 0 });

/**
 * Takes one turn of the wheel into the trace, and says whether it starts a new gesture. `spent` is whether the gesture so far has
 * already done something, a page turned or scrolled: until it has, there's nothing to tell apart, and every turn adds to it.
 */
export function startsGesture(at: Trace, x: number, y: number, time: number, spent: boolean): boolean {
  const across = Math.abs(x) > Math.abs(y) * 1.4;
  const size = Math.abs(across ? x : y);
  const way = `${across ? 'x' : 'y'}${Math.sign(across ? x : y)}`;
  const quiet = time - at.last > QUIET_MS;
  const turned = size >= NOISE && way !== at.way;
  const faster = at.low <= at.peak * DIED && size >= at.low * 2 + NOISE;
  // Twice running: one big turn on its own can be two that the system put together.
  const again = faster && at.rising > 0 && size >= at.rising;
  at.rising = faster ? size : 0;
  at.last = time;
  if (quiet || (spent && (turned || again))) {
    Object.assign(at, { way, peak: size, low: size, rising: 0 });
    return true;
  }
  if (size >= NOISE) at.way = way;
  if (size > at.peak) Object.assign(at, { peak: size, low: size });
  else at.low = Math.min(at.low, size);
  return false;
}
