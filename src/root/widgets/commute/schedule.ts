/**
 * TransTrack's own weekly schedule: when the card wakes (starts polling) and sleeps (stops) on each day of the week, so it
 * only runs on the days you need to go somewhere. A card with this on is exempt from Settings' idle sleep and wake-up time.
 * Plain data and maths, no imports.
 */

/** One day's window: minutes after midnight. Awake from `wake` until `sleep` (the same day). */
export interface DayWindow {
  wake: number;
  sleep: number;
}

export interface CommuteSchedule {
  enabled: boolean;
  /** Sunday first (`Date.getDay()`); null: the card stays asleep that day. */
  days: (DayWindow | null)[];
}

export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** What a day gets when switched on: awake for the morning. */
export const DEFAULT_WINDOW: DayWindow = { wake: 6 * 60, sleep: 9 * 60 };

export const emptySchedule = (): CommuteSchedule => ({ enabled: false, days: [null, null, null, null, null, null, null] });

/** The week as it's stored, filled out to seven days (older or damaged data reads as "asleep"). */
export function daysOf(schedule: CommuteSchedule | undefined): (DayWindow | null)[] {
  return Array.from({ length: 7 }, (_, i) => schedule?.days?.[i] ?? null);
}

/** "6:30 am". */
export function clockLabel(minutes: number): string {
  const hour = Math.floor(minutes / 60);
  return `${hour % 12 || 12}:${String(minutes % 60).padStart(2, '0')} ${hour < 12 ? 'am' : 'pm'}`;
}

/** The moment (epoch ms) it was `minutes` after midnight on the day `daysBack` days before `now`'s day. */
function at(now: number, daysBack: number, minutes: number): number {
  const d = new Date(now);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - daysBack, 0, minutes, 0, 0).getTime();
}

/**
 * The most recent wake or sleep moment at or before `now`, and which it was. Null when no day is switched on. A card is
 * brought to this state once (each edge only applies once, so a card you turn on or off by hand stays as you left it until the
 * next one).
 */
export function lastEdge(schedule: CommuteSchedule | undefined, now: number): { at: number; awake: boolean } | null {
  const days = daysOf(schedule);
  let best: { at: number; awake: boolean } | null = null;
  for (let back = 0; back <= 7; back++) {
    const dow = new Date(at(now, back, 0)).getDay();
    const window = days[dow];
    if (!window) continue;
    for (const edge of [
      { at: at(now, back, window.wake), awake: true },
      { at: at(now, back, window.sleep), awake: false },
    ]) {
      if (edge.at <= now && (!best || edge.at > best.at)) best = edge;
    }
  }
  return best;
}

/** A short line for the week: "Mon–Fri 6:30 am–9:00 am", "3 days", "No days". */
export function scheduleSummary(schedule: CommuteSchedule | undefined): string {
  if (!schedule?.enabled) return 'Off';
  const days = daysOf(schedule);
  const on = days.map((w, i) => (w ? i : -1)).filter((i) => i >= 0);
  if (on.length === 0) return 'No days chosen';
  const first = days[on[0]] as DayWindow;
  const same = on.every((i) => days[i]?.wake === first.wake && days[i]?.sleep === first.sleep);
  const weekdays = on.length === 5 && on.every((i) => i >= 1 && i <= 5);
  const where = weekdays ? 'Mon–Fri' : on.length === 7 ? 'Every day' : on.length <= 3 ? on.map((i) => DAY_SHORT[i]).join(', ') : `${on.length} days`;
  return same ? `${where} ${clockLabel(first.wake)}–${clockLabel(first.sleep)}` : where;
}
