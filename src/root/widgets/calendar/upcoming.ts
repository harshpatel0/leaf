import { getCalendarPermissions, getCalendars, listEvents } from 'expo-calendar';
import { create } from 'zustand';

import { formatClock } from '@/utils/formatTime';
import { GAP } from '@/utils/gap';

const DAY_MS = 24 * 60 * 60 * 1000;
/** How far ahead "what's next" looks when today is clear. */
const LOOKAHEAD_DAYS = 60;
/** The phone's calendar is read again at most this often for the assistant. */
const STALE_MS = 60_000;

export interface UpcomingEvent {
  title: string;
  start: number;
  end: number;
  allDay: boolean;
}

interface CalendarCache {
  /** Bumped on every refresh, so a reply built from the cache can be built again. */
  version: number;
  at: number;
  /** Today's events still to come or on now, then the next ones, soonest first. */
  events: UpcomingEvent[];
  /** Whether Leaf may read the calendars at all (null until asked). */
  granted: boolean | null;
}

export const useCalendarCache = create<CalendarCache>(() => ({ version: 0, at: 0, events: [], granted: null }));

/** All-day events are dates, not moments: the UTC date is the local date (see CalendarWidget). */
function localDay(value: string | Date): number {
  const d = new Date(value);
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()).getTime();
}

let loading = false;
/** The settings the cache was read with: with others it is out of date, however new. */
let readWith = '';

/** Reads the phone's calendars (on-device, nothing leaves the phone) into the cache. Quiet when it is fresh already. */
export async function refreshCalendarCache(hiddenCalendarIds: string[] = [], hideAllDay = false, force = false): Promise<void> {
  const state = useCalendarCache.getState();
  const settings = `${hideAllDay ? 1 : 0}|${hiddenCalendarIds.join(',')}`;
  if (loading || (!force && settings === readWith && Date.now() - state.at < STALE_MS)) return;
  loading = true;
  try {
    const granted = (await getCalendarPermissions()).granted;
    if (!granted) {
      readWith = settings;
      useCalendarCache.setState({ granted: false, events: [], at: Date.now(), version: state.version + 1 });
      return;
    }
    const hidden = new Set(hiddenCalendarIds);
    const calendars = (await getCalendars()).filter((c) => c.isVisible !== false && !hidden.has(c.id));
    const now = Date.now();
    const list = calendars.length === 0 ? [] : await listEvents(calendars, new Date(now), new Date(now + LOOKAHEAD_DAYS * DAY_MS));
    const seen = new Set<string>();
    const events = list
      .map((e): UpcomingEvent => {
        const allDay = !!e.allDay;
        return {
          title: e.title || '(No title)',
          start: allDay ? localDay(e.startDate) : new Date(e.startDate).getTime(),
          end: allDay ? localDay(e.endDate) : new Date(e.endDate).getTime(),
          allDay,
        };
      })
      .filter((e) => e.end > now && !(hideAllDay && e.allDay))
      .filter((e) => {
        const key = `${e.title.trim().toLowerCase()}|${e.start}|${e.end}|${e.allDay ? 1 : 0}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .sort((a, b) => a.start - b.start);
    readWith = settings;
    useCalendarCache.setState({ granted: true, events, at: Date.now(), version: useCalendarCache.getState().version + 1 });
  } catch {
    // Keep what we had.
  } finally {
    loading = false;
  }
}

const startOfDay = (t: number) => {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};

/** The next local midnight after the day starting at `day` (not always 24 hours on). */
const nextDay = (day: number) => {
  const d = new Date(day);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
};

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "today 14:30", "tomorrow 09:00", "Thursday 09:00", "Mon 12 Oct 09:00"; all-day ones without the time. */
export function whenLabel(e: UpcomingEvent, now: number): string {
  const today = startOfDay(now);
  const day = startOfDay(e.start);
  const diff = Math.round((day - today) / DAY_MS);
  const time = e.allDay ? '' : ` ${formatClock(e.start)}`;
  if (e.start <= now && e.end > now) return e.allDay ? 'today, all day' : `now until ${formatClock(e.end)}`;
  if (diff <= 0) return `today${time || ', all day'}`;
  if (diff === 1) return `tomorrow${time}`;
  const d = new Date(e.start);
  if (diff < 7) return `${WEEKDAYS[d.getDay()]}${time}`;
  return `${WEEKDAYS[d.getDay()].slice(0, 3)} ${d.getDate()} ${MONTHS[d.getMonth()]}${time}`;
}

export interface CalendarAnswer {
  say: string;
  lines: string[];
}

/**
 * What the calendar has to say: today's events when there are any, otherwise the next event to come (so a clear day
 * says what's next, not just the date). Null until the calendars have been read.
 */
export function calendarAnswer(now = Date.now()): CalendarAnswer | null {
  const { events, granted, at } = useCalendarCache.getState();
  if (granted === null || at === 0) return null;
  if (granted === false) return { say: 'Leaf can’t read your calendar yet.', lines: ['Turn on calendar access from the Calendar card.'] };
  const today = startOfDay(now);
  const todays = events.filter((e) => e.start < nextDay(today) && e.end > now);
  const describe = (e: UpcomingEvent) => `${e.title}${GAP}${whenLabel(e, now)}`;
  if (todays.length > 0) {
    // Timed events first, then all-day ones.
    const ordered = [...todays.filter((e) => !e.allDay), ...todays.filter((e) => e.allDay)];
    return {
      say: todays.length === 1 ? `1 event today: ${describe(ordered[0])}` : `${todays.length} events today`,
      lines: todays.length === 1 ? [] : ordered.slice(0, 5).map(describe),
    };
  }
  const next = events.find((e) => e.start >= nextDay(today));
  if (!next) return { say: 'Nothing on your calendar today.', lines: ['And nothing coming up in the next two months.'] };
  const after = events.filter((e) => e !== next && e.start >= nextDay(today)).slice(0, 3);
  return { say: `Nothing today. Next up: ${describe(next)}`, lines: after.map(describe) };
}

/** One line for the card's summary and the command line: the same rule, shortened. */
export function calendarSummary(now = Date.now()): string {
  const answer = calendarAnswer(now);
  if (!answer) {
    const d = new Date(now);
    return `${WEEKDAYS[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}`;
  }
  return answer.say;
}
