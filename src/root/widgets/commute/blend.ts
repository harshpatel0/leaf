import { mmkvStorage } from '@/data/storage';
import { delayMinutes, type TrainDeparture } from '@/root/widgets/commute/trains';

/**
 * Mixing Transperth's live board with the downloaded timetable. Pure helpers (plus a small on-phone
 * history of how late things usually run); the store decides when to use them.
 *
 *  1. Exact seconds: the live board is to the minute, the timetable to the second - when a live train
 *     matches a timetable one, the timetable's seconds (plus the lateness) are used.
 *  2. Carry-over: the lateness of the last tracked train carries to ones not tracked yet, fading.
 *  3. Top-up: timetable trains continue the list beyond what the live board lists.
 *  4. Ghosts: a timetable train missing from a healthy live board may be cancelled.
 *  5. Typical lateness: learned per line, station and time of day, used when nothing recent is known.
 *  6. Sanity: a live train with nothing like it in the timetable is marked.
 */

const MIN = 60_000;
/** A live time this close to (timetable + stated lateness) is the same train. */
const TIGHT_MS = 90_000;
/** ...and for an untracked or unstated one, this close. */
const LOOSE_MS = 10 * MIN;
/** Lateness carried to later trains fades out over this, from when it was seen. */
const CARRY_FADE_MS = 25 * MIN;
/** ...and over how far ahead the train is. */
const AHEAD_FADE_MS = 40 * MIN;
/** The share of a recent delay an untracked train is given (it may well have recovered, or got worse). */
const UNTRACKED_SHARE = 0.7;
/** Never shift a time by more than this. */
const MAX_SHIFT_MS = 8 * MIN;
/** A timetable train this soon, missing from the live board, is called not listed. */
const GHOST_WINDOW_MS = 10 * MIN;

const norm = (s: string) => s.toLowerCase().replace(/\b(stn|station)\b/g, '').replace(/[^a-z0-9]+/g, '');
const sameDestination = (a: string, b: string) => {
  const [x, y] = [norm(a), norm(b)];
  return !!x && !!y && (x === y || x.includes(y) || y.includes(x));
};

export interface Recent {
  /** How late the last tracked train was, seconds (negative: early). */
  sec: number;
  at: number;
}

// ------------------------------------------------------------------ typical lateness

const HISTORY_KEY = 'canopy.commuteDelays.v1';
const HISTORY_MAX = 400;
/** Needs this many sightings before its average is used. */
const HISTORY_MIN = 3;
const HISTORY_MIN_FRESH_DAYS = 45;

interface Typical {
  avg: number;
  n: number;
  at: number;
}
let history: Record<string, Typical> | null = null;

function loadHistory(): Record<string, Typical> {
  if (history) return history;
  try {
    const raw = mmkvStorage.getItem(HISTORY_KEY) as string | null;
    history = raw ? (JSON.parse(raw) as Record<string, Typical>) : {};
  } catch {
    history = {};
  }
  return history;
}

/** "line|station|weekday|hour" - Perth time: lateness has a rhythm to the day (peaks run later). */
export function delayBucket(parts: string, at: number): string {
  const perth = new Date(at + 8 * 3600_000);
  const weekday = perth.getUTCDay() === 0 || perth.getUTCDay() === 6 ? 'we' : 'wd';
  return `${parts}|${weekday}${perth.getUTCHours()}`;
}

const learnedListeners = new Set<(learned: { bucket: string; avg: number }) => void>();

/** Calls back when a bucket has just been seen enough times to be used ("learned"). Returns the unsubscribe. */
export function onLearned(listener: (learned: { bucket: string; avg: number }) => void): () => void {
  learnedListeners.add(listener);
  return () => void learnedListeners.delete(listener);
}

/** "ride|train|Yanchep Line|wd8" -> route "Yanchep Line", time "Weekday 8:00" (a stop board's "line|station|wd8" -> "line · station"). */
export function describeBucket(bucket: string) {
  const parts = bucket.split('|');
  const when = parts.pop() ?? '';
  const route = parts[0] === 'ride' ? (parts[1] === 'bus' ? `Bus ${parts[2]}` : parts[2]) : parts[0] === 'bus' ? `Bus ${parts[2]} · stop ${parts[1]}` : parts.join(' · ');
  return { route, time: `${when.startsWith('we') ? 'Weekend' : 'Weekday'} ${when.slice(2)}:00` };
}

/** Trips already counted (by `trip` key), so a train seen on every poll still counts as one sighting. */
const counted = new Map<string, number>();
const COUNTED_KEEP_MS = 6 * 60 * 60_000;

/**
 * Remembers a lateness seen (seconds): a running average per bucket, the newest sightings weighing most.
 * With a `trip` key, each trip is counted once (ponytail: the list lives in memory, so a restart may recount one).
 */
export function recordDelay(bucket: string, sec: number, now: number, trip?: string): void {
  if (trip) {
    if (counted.has(trip)) return;
    for (const [key, at] of counted) if (now - at > COUNTED_KEEP_MS) counted.delete(key);
    counted.set(trip, now);
  }
  const all = loadHistory();
  const clamped = Math.max(-5 * 60, Math.min(15 * 60, sec));
  const was = all[bucket];
  all[bucket] = was ? { avg: was.avg * 0.85 + clamped * 0.15, n: Math.min(50, was.n + 1), at: now } : { avg: clamped, n: 1, at: now };
  if (was && was.n === HISTORY_MIN - 1) for (const listener of learnedListeners) listener({ bucket, avg: all[bucket].avg });
  const keys = Object.keys(all);
  if (keys.length > HISTORY_MAX) {
    for (const key of keys.sort((a, b) => all[a].at - all[b].at).slice(0, keys.length - HISTORY_MAX)) delete all[key];
  }
  try {
    mmkvStorage.setItem(HISTORY_KEY, JSON.stringify(all));
  } catch {
    // Kept for this session only.
  }
}

/** How late it usually runs here at this time of day (seconds), when seen enough to say; else null. */
export function typicalDelay(bucket: string, now: number): number | null {
  const found = loadHistory()[bucket];
  if (!found || found.n < HISTORY_MIN || now - found.at > HISTORY_MIN_FRESH_DAYS * 86_400_000) return null;
  return found.avg;
}

// ------------------------------------------------------------------ carrying lateness forward

/**
 * How far to shift a not-tracked time at `scheduled`: the lateness last seen (fading with its age and with
 * how far ahead this is), else how late it usually runs here, halved. Milliseconds; 0 when nothing's known.
 */
export function carryMs(now: number, scheduled: number, recent: Recent | null, typical: number | null, share = UNTRACKED_SHARE): number {
  return carry(now, scheduled, recent, typical, share).ms;
}

/** carryMs, and whether the shift came from the learned usual lateness (not from a delay seen live just now). */
export function carry(now: number, scheduled: number, recent: Recent | null, typical: number | null, share = UNTRACKED_SHARE): { ms: number; learned: boolean } {
  const ahead = Math.max(0, 1 - Math.max(0, scheduled - now) / AHEAD_FADE_MS);
  let ms = 0;
  let learned = false;
  if (recent) ms = recent.sec * 1000 * share * Math.max(0, 1 - (now - recent.at) / CARRY_FADE_MS) * ahead;
  if (ms === 0 && typical != null) {
    ms = typical * 1000 * 0.5 * ahead;
    learned = true;
  }
  return Math.abs(ms) < 30_000 ? { ms: 0, learned: false } : { ms: Math.max(-MAX_SHIFT_MS, Math.min(MAX_SHIFT_MS, ms)), learned };
}

// ------------------------------------------------------------------ matching live to timetable

/** Lateness stated by the live board, ms: 0 when on time, null when it doesn't say. */
const statedDelayMs = (d: TrainDeparture): number | null => {
  const m = delayMinutes(d);
  return typeof m === 'number' ? m * MIN : null;
};

/** For each live train (by index), the timetable train it is - or nothing. Each timetable train is used once. */
export function matchTimetable(live: TrainDeparture[], planned: TrainDeparture[]): Map<number, TrainDeparture> {
  const used = new Set<TrainDeparture>();
  const out = new Map<number, TrainDeparture>();
  live.forEach((d, i) => {
    if (d.cancelled) return;
    const stated = statedDelayMs(d);
    const expected = d.time - (stated ?? 0);
    const open = planned.filter((p) => !used.has(p));
    const sameWay = open.filter((p) => sameDestination(p.destination, d.destination));
    const pool = sameWay.length > 0 ? sameWay : open;
    let best: TrainDeparture | null = null;
    for (const p of pool) if (!best || Math.abs(p.time - expected) < Math.abs(best.time - expected)) best = p;
    if (!best) return;
    const off = Math.abs(best.time - expected);
    // Tight when the board states its lateness; looser for an untracked train or one that doesn't say.
    if (off <= TIGHT_MS || (off <= LOOSE_MS && (stated === null || !d.live))) {
      used.add(best);
      out.set(i, best);
    }
  });
  return out;
}

/** The lateness (seconds) of each tracked live train that matches the timetable, soonest first. */
export function observedDelays(live: TrainDeparture[], planned: TrainDeparture[]): { sec: number; time: number; planned: number; destination: string }[] {
  const matches = matchTimetable(live, planned);
  const found: { sec: number; time: number; planned: number; destination: string }[] = [];
  live.forEach((d, i) => {
    const p = matches.get(i);
    if (p && d.live && !d.cancelled) found.push({ sec: Math.round((refinedTime(d, p) - p.time) / 1000), time: d.time, planned: p.time, destination: d.destination });
  });
  return found.sort((a, b) => a.time - b.time);
}

/** A tracked train's time with the timetable's seconds: scheduled + stated lateness, if that agrees with the board's minute. */
function refinedTime(d: TrainDeparture, p: TrainDeparture): number {
  const stated = statedDelayMs(d);
  if (stated === null) return d.time;
  const exact = p.time + stated;
  return Math.abs(exact - d.time) <= TIGHT_MS ? exact : d.time;
}

// ------------------------------------------------------------------ the blended board

export interface BlendContext {
  now: number;
  /** The lateness last seen on a tracked train here. */
  recent: Recent | null;
  /** How late it usually runs here now, seconds. */
  typical: number | null;
  /** Transperth answered recently: the board can be trusted to be complete (needed to call a train not listed). */
  healthy: boolean;
}

/** A timetable train shaped like a live one: unmarked as tracked, so it shows with a ~. */
export const plannedAs = (p: TrainDeparture, time: number, extra: Partial<TrainDeparture> = {}): TrainDeparture => ({ ...p, time, scheduled: p.time, live: false, ...extra });

/**
 * The live board improved with the timetable: exact seconds, lateness carried to untracked trains,
 * timetable trains continuing the list, trains missing from a healthy board flagged, and live trains
 * the timetable has never heard of marked. With no timetable (`planned` empty) it's the live board as is.
 */
export function blendBoard(live: TrainDeparture[], planned: TrainDeparture[], ctx: BlendContext): TrainDeparture[] {
  if (planned.length === 0) return live;
  const { now, recent, typical, healthy } = ctx;
  const matches = matchTimetable(live, planned);
  const matched = new Set(matches.values());

  const board = live.map((d, i): TrainDeparture => {
    const p = matches.get(i);
    if (!p) return { ...d, unscheduled: !d.cancelled };
    if (d.cancelled) return { ...d, scheduled: p.time };
    if (d.live) return { ...d, time: refinedTime(d, p), scheduled: p.time };
    // Not tracked yet: its timetable second, shifted by the lateness around it.
    const { ms: shift, learned } = carry(now, p.time, recent, typical);
    return { ...d, time: p.time + shift, scheduled: p.time, estimated: shift !== 0, learned };
  });

  const lastLive = live.length ? Math.max(...live.map((d) => d.time)) : now;
  const extra: TrainDeparture[] = [];
  for (const p of planned) {
    if (matched.has(p) || p.time < now - 30_000) continue;
    if (p.time > lastLive + 30_000) {
      // Beyond what the board lists: the timetable carries on.
      const { ms: shift, learned } = carry(now, p.time, recent, typical);
      extra.push(plannedAs(p, p.time + shift, { planned: true, estimated: shift !== 0, learned }));
    } else if (healthy && live.length >= 3 && p.time <= now + GHOST_WINDOW_MS) {
      // Inside the board's span, soon, and not on it: untracked or cancelled.
      extra.push(plannedAs(p, p.time, { notListed: true }));
    }
  }
  // One "not listed" at most: more would crowd the list on a board that's just short.
  let ghosts = 0;
  return [...board, ...extra.filter((d) => !d.notListed || ++ghosts <= 1)].sort((a, b) => a.time - b.time);
}

/** The timetable alone, as a fallback: its trains shifted by the lateness last seen (or the usual). */
export function plannedBoard(planned: TrainDeparture[], ctx: Pick<BlendContext, 'now' | 'recent' | 'typical'>): TrainDeparture[] {
  return planned.map((p) => {
    // Full share: with nothing live to correct it, what we last saw is the best guess there is.
    const { ms: shift, learned } = carry(ctx.now, p.time, ctx.recent, ctx.typical, 1);
    return plannedAs(p, p.time + shift, { estimated: shift !== 0, learned });
  });
}

/** Everything learned, for the debug screen: [bucket, usual seconds late, sightings, last seen]. */
export function delayHistory(): [string, number, number, number][] {
  return Object.entries(loadHistory()).map(([k, v]) => [k, v.avg, v.n, v.at]);
}

export function clearDelayHistory(): void {
  history = {};
  try {
    mmkvStorage.setItem(HISTORY_KEY, '{}');
  } catch {
    // Cleared for this session only.
  }
}
