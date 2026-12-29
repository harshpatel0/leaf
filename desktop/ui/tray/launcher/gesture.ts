/**
 * Where one touchpad swipe ends and the next begins. A page only hears a wheel, and a touchpad keeps turning it for a second or more
 * after you let go, longest on a Mac. None of that glide may turn a second page, so nothing is guessed from how fast it turns: a new
 * gesture is one after a rest, one going back the other way, or one the system says your fingers began (the Mac does, fingers.rs).
 */

/** This long without the wheel turning, and the next turn is a new gesture. */
export const QUIET_MS = 220;
/** Turns smaller than this are the noise of fingers settling. */
const NOISE = 4;

export type Trace = {
  last: number;
  /** Which way it last went: the axis, and the sign along it. */
  axis: 'x' | 'y';
  sign: number;
  /** Fingers have come down since the last turn. */
  fingers: boolean;
};

export const trace = (): Trace => ({ last: -Infinity, axis: 'x', sign: 0, fingers: false });

/**
 * Takes one turn of the wheel into the trace, and says whether it starts a new gesture. `spent` is whether the gesture so far has
 * already done something, a page turned or scrolled: until it has, going back is still the same one.
 */
export function startsGesture(at: Trace, x: number, y: number, time: number, spent: boolean): boolean {
  const axis = Math.abs(x) > Math.abs(y) * 1.4 ? 'x' : 'y';
  const turn = axis === 'x' ? x : y;
  const real = Math.abs(turn) >= NOISE;
  const back = spent && real && axis === at.axis && Math.sign(turn) === -at.sign;
  const fresh = at.fingers || back || time - at.last > QUIET_MS;
  at.last = time;
  at.fingers = false;
  if (fresh || real) Object.assign(at, { axis, sign: real ? Math.sign(turn) : 0 });
  return fresh;
}
