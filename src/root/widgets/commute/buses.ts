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
export function perthDay(at: number): { midnight: number; ymd: string; weekday: number } {
  const perth = new Date(at + PERTH_OFFSET_MS);
  const midnight = Date.UTC(perth.getUTCFullYear(), perth.getUTCMonth(), perth.getUTCDate()) - PERTH_OFFSET_MS;
  const ymd = `${perth.getUTCFullYear()}${String(perth.getUTCMonth() + 1).padStart(2, '0')}${String(perth.getUTCDate()).padStart(2, '0')}`;
  return { midnight, ymd, weekday: (perth.getUTCDay() + 6) % 7 };
}

export function runsOn(service: TransitService, ymd: string, weekday: number): boolean {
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
  // The open Commute card asks this several times a second for each stop (the board, the map's "just left", the
  // buses that left), and every answer used to scan the stop's whole day - three days of it - from scratch. The
  // list only changes as the clock moves on, so it is worked out once per half minute and trimmed to `from`.
  const bucket = Math.floor(from / WINDOW_MS) * WINDOW_MS;
  const wanted = count + WINDOW_SLACK;
  const key = `${bucket}|${wanted}|${routes?.length ? [...routes].sort().join(',') : ''}`;
  let perTable = cache.get(table);
  if (!perTable) cache.set(table, (perTable = new Map()));
  let list = perTable.get(key);
  if (!list) {
    if (perTable.size >= CACHE_PER_TABLE) perTable.clear();
    perTable.set(key, (list = scan(table, bucket, wanted, routes)));
  }
  const out = list.filter((d) => d.time >= from).slice(0, count);
  // The half minute held more departures than the slack allowed for (a very busy stop): ask properly.
  if (out.length < count && list.length >= wanted) return scan(table, from, count, routes);
  return out;
}

/** Cached lists: how wide a window one answer serves, how many extra departures it carries, how many it keeps per stop. */
const WINDOW_MS = 30_000;
const WINDOW_SLACK = 12;
const CACHE_PER_TABLE = 48;
const cache = new WeakMap<StopTimetable, Map<string, BusDeparture[]>>();

function scan(table: StopTimetable, from: number, count: number, routes?: string[] | null): BusDeparture[] {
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

/** "Cannington Stn Stand 6" → the station and "Stand 6": which stand a stop is goes under the name, small. */
export function splitStand(name: string): { main: string; stand: string | null } {
  const found = /^(.*?)[\s,-]+(Stand\s+\w+)$/i.exec(name.trim());
  return found && found[1] ? { main: found[1], stand: found[2] } : { main: name, stand: null };
}

/** "Kent St Before Smith Rd" → "Kent St" and "Before Smith Rd" on two lines; a stand ("Stn Stand 2") too: where a stop is goes on its own line. */
export function breakAtLandmark(name: string): string {
  return name.replace(/\s+(Before|After|Stand)\s+/, '\n$1 ');
}

/** "Walter Rd After Embleton Av" → "Walter Rd" and "After Embleton Av": where along the road the stop is, to draw smaller under the name. */
export function splitLandmark(name: string): { main: string; landmark: string | null } {
  const found = /^(.*?)\s+((?:Before|After)\s+.+)$/i.exec(name.trim());
  return found && found[1] ? { main: found[1], landmark: found[2] } : { main: name, landmark: null };
}

/** "Cannington Stn Stand 6" → "Cannington Stand 6", "Curtin Central Bus Stn" → "Curtin Central": a bus stop at a station doesn't need to say it's the station. */
export const plainStopName = (name: string) => name.replace(/\s+(?:Bus\s+)?(?:Stn|Station)(?=\s|$)/i, '');
