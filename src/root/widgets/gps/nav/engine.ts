/**
 * Turn-by-turn, the part with no phone in it: where you are along a route, what's next, whether you've left it,
 * whether you've arrived, and what to say when. Plain functions over a route, so they can be tried on their own.
 */

import { distanceM, type LatLon, type Run } from '@/root/widgets/traffic/geo';

/** One instruction on the way ("Turn left onto Beach Rd"), placed by how far along the route it is. */
export interface NavStep {
  /** Metres from the start of the route where the manoeuvre is. */
  offset: number;
  point: LatLon;
  /** TomTom's code: TURN_LEFT, KEEP_RIGHT, ROUNDABOUT_LEFT, ARRIVE... */
  maneuver: string;
  street: string | null;
  /** Its own sentence ("Turn left onto Beach Rd"). */
  message: string;
  roundaboutExit: number | null;
}

/** The posted limit along a stretch of the route. */
export interface LimitStretch {
  from: number;
  to: number;
  kmh: number;
}

export interface NavRoute {
  id: string;
  /** Drive time with traffic, seconds. */
  seconds: number;
  freeSeconds: number | null;
  meters: number;
  /** The main road it takes ("Tonkin Hwy"). */
  via: string | null;
  points: LatLon[];
  /** Metres along the route at each point. */
  cum: number[];
  steps: NavStep[];
  limits: LimitStretch[];
  /** Traffic colouring, for drawing. */
  runs: Run[];
}

/** Metres along from the start for each point. */
export function cumulative(points: LatLon[]): number[] {
  const cum: number[] = [0];
  for (let i = 1; i < points.length; i++) cum.push(cum[i - 1] + distanceM(points[i - 1], points[i]));
  return cum;
}

const M_PER_DEG = 111_320;

export interface Snap {
  /** Metres along the route of the nearest point on it. */
  offset: number;
  /** How far you are from the route, metres. */
  away: number;
  /** The segment you're on (point index). */
  index: number;
}

/**
 * The nearest point on the route. Looks near where you last were first (`hint`: metres along), so a loop or an
 * out-and-back doesn't snap you to the wrong half; searches the whole route only if that finds nothing close.
 */
export function snapToRoute(route: Pick<NavRoute, 'points' | 'cum'>, fix: LatLon, hint = 0): Snap | null {
  const { points, cum } = route;
  if (points.length < 2) return null;
  const cosLat = Math.cos((fix[0] * Math.PI) / 180);
  const search = (from: number, to: number): Snap | null => {
    let best: Snap | null = null;
    for (let i = 0; i < points.length - 1; i++) {
      if (cum[i + 1] < from || cum[i] > to) continue;
      const ax = (points[i][1] - fix[1]) * M_PER_DEG * cosLat;
      const ay = (points[i][0] - fix[0]) * M_PER_DEG;
      const bx = (points[i + 1][1] - fix[1]) * M_PER_DEG * cosLat;
      const by = (points[i + 1][0] - fix[0]) * M_PER_DEG;
      const dx = bx - ax;
      const dy = by - ay;
      const len2 = dx * dx + dy * dy;
      // Where the foot of the perpendicular from you falls on this segment (0 to 1).
      const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2));
      const away = Math.hypot(ax + t * dx, ay + t * dy);
      if (!best || away < best.away) best = { offset: cum[i] + (cum[i + 1] - cum[i]) * t, away, index: i };
    }
    return best;
  };
  const near = search(Math.max(0, hint - 150), hint + 2500);
  if (near && near.away <= 60) return near;
  const all = search(0, Infinity);
  return near && all && near.away <= all.away + 15 ? near : all;
}

/** The next manoeuvre ahead of `offset` (the arrival is the last one). */
export function nextStep(route: Pick<NavRoute, 'steps'>, offset: number): { step: NavStep; index: number; metres: number } | null {
  for (let i = 0; i < route.steps.length; i++) {
    const step = route.steps[i];
    // A step you're within a few metres past still counts as ahead (the snap is only so exact).
    if (step.offset > offset - 8 && step.offset > 5) return { step, index: i, metres: Math.max(0, step.offset - offset) };
  }
  return null;
}

/** The posted limit where you are (null when the route says nothing there). */
export function limitAt(route: Pick<NavRoute, 'limits'>, offset: number): number | null {
  for (const l of route.limits) if (offset >= l.from && offset < l.to) return l.kmh;
  return null;
}

/** Metres to go and seconds to go (the route's own time, shared out by distance). */
export function remaining(route: Pick<NavRoute, 'meters' | 'seconds' | 'cum'>, offset: number): { metres: number; seconds: number } {
  const total = route.cum[route.cum.length - 1] || route.meters;
  const left = Math.max(0, total - offset);
  return { metres: left, seconds: total > 0 ? route.seconds * (left / total) : 0 };
}

/** Off the route: this far from it counts, given how sure the GPS is. */
export const offRouteMetres = (accuracy: number | null) => Math.max(40, (accuracy ?? 15) * 1.8);

/** Reached the end: within a few car lengths, or close and stopped. */
export function arrived(metresLeft: number, speed: number): boolean {
  return metresLeft < 25 || (metresLeft < 60 && speed < 1.5);
}

// ------------------------------------------------------------------ saying it

export const roundDistance = (metres: number): string => {
  if (metres >= 1000) {
    const km = Math.round(metres / 100) / 10;
    return `${km} ${km === 1 ? 'kilometre' : 'kilometres'}`;
  }
  if (metres >= 150) return `${Math.round(metres / 50) * 50} metres`;
  return `${Math.max(10, Math.round(metres / 10) * 10)} metres`;
};

/** The distance as it's written on screen: "450 m", "1.2 km". */
export const shortDistance = (metres: number): string => (metres >= 1000 ? `${(metres / 1000).toFixed(metres >= 10_000 ? 0 : 1)} km` : `${Math.max(0, Math.round(metres / 10) * 10)} m`);

/** How far ahead to give the warning: about half a minute of driving, never under 250 m. */
export const warnAt = (speedMps: number) => Math.max(250, Math.min(1200, speedMps * 30));

/** Which announcements of a step have been made - a step is spoken early ("far") and again at the corner ("now"). */
export interface Announced {
  step: number;
  stage: 'none' | 'far' | 'now';
}

/**
 * What to say now, if anything: early (in so many metres...) when the manoeuvre is within `warnAt`, then once
 * more as you reach it. Never repeats; stepping on to the next manoeuvre starts it over.
 */
export function announcement(next: { step: NavStep; index: number; metres: number } | null, speedMps: number, done: Announced): { say: string; made: Announced } | null {
  if (!next) return null;
  const start: Announced = done.step === next.index ? done : { step: next.index, stage: 'none' };
  const closeNow = next.metres <= Math.max(45, speedMps * 5);
  if (closeNow && start.stage !== 'now') return { say: next.step.message, made: { step: next.index, stage: 'now' } };
  if (!closeNow && start.stage === 'none' && next.metres <= warnAt(speedMps) && next.metres > 120) {
    return { say: `In ${roundDistance(next.metres)}, ${lowerFirst(next.step.message)}`, made: { step: next.index, stage: 'far' } };
  }
  return start === done ? null : { say: '', made: start };
}

const lowerFirst = (s: string) => (s ? s[0].toLowerCase() + s.slice(1) : s);

/** The arrival time as a clock ("2:47 pm"). */
export const clockText = (at: number): string => new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).toLowerCase();

export const minutesText = (seconds: number): string => {
  const m = Math.max(1, Math.round(seconds / 60));
  return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`;
};
