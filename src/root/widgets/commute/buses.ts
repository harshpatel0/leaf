import type { StopTimetable, TransitService } from '@/native/transit';

/** Perth is UTC+8, with no daylight saving. */
const PERTH_OFFSET_MS = 8 * 3600_000;
const DAY_MS = 86_400_000;

export interface BusDeparture {
  route: string;
  headsign: string;
  /** Timetabled departure, epoch ms. Shown as approximate (~): buses aren't tracked here. */
  time: number;
}

/** Perth midnight (epoch ms) of the day `at` falls in, and that day as yyyymmdd + weekday (Monday 0). */
function perthDay(at: number): { midnight: number; ymd: string; weekday: number } {
  const perth = new Date(at + PERTH_OFFSET_MS);
  const midnight = Date.UTC(perth.getUTCFullYear(), perth.getUTCMonth(), perth.getUTCDate()) - PERTH_OFFSET_MS;
  const ymd = `${perth.getUTCFullYear()}${String(perth.getUTCMonth() + 1).padStart(2, '0')}${String(perth.getUTCDate()).padStart(2, '0')}`;
  return { midnight, ymd, weekday: (perth.getUTCDay() + 6) % 7 };
}

function runsOn(service: TransitService, ymd: string, weekday: number): boolean {
  if (service.remove.includes(ymd)) return false;
  if (service.add.includes(ymd)) return true;
  return service.start <= ymd && ymd <= service.end && service.days[weekday] === '1';
}

/**
 * The next `count` departures from a stop at or after `from`, optionally only
 * some routes. Looks at yesterday's service day too: its trips can run past
 * midnight (a 25:10 departure is 1:10 today).
 */
export function nextBusDepartures(table: StopTimetable, from: number, count: number, routes?: string[] | null): BusDeparture[] {
  const only = routes?.length ? new Set(routes) : null;
  const out: BusDeparture[] = [];
  for (const offset of [-1, 0, 1]) {
    const day = perthDay(from + offset * DAY_MS);
    const running = table.services.map((service) => runsOn(service, day.ymd, day.weekday));
    for (const [seconds, route, headsign, service] of table.departures) {
      if (!running[service] || (only && !only.has(route))) continue;
      const time = day.midnight + seconds * 1000;
      if (time >= from) out.push({ route, headsign, time });
    }
    if (out.length >= count && offset >= 0) break;
  }
  return out.sort((a, b) => a.time - b.time).slice(0, count);
}

/** "Kent St Before Smith Rd" → "Kent St" and "Before Smith Rd" on two lines: where on the road a stop is goes on its own line. */
export function breakAtLandmark(name: string): string {
  return name.replace(/\s+(Before|After)\s+/, '\n$1 ');
}
