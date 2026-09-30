import { RAIL_LINES } from '@/root/widgets/commute/railLines';
import { LINE_STATIONS } from '@/root/widgets/commute/lineData';

/**
 * Laying a train line out in metres around a station, and placing a train on
 * it from how long until it leaves that station - the RailMap's geometry.
 */

/** A run the timetable doesn't give: assume this. */
const DEFAULT_RUN_S = 120;

export type XY = [number, number];

export const key = (name: string) => name.trim().replace(/ (Stn|Station)$/, '').toLowerCase();

/** Metres east / south of an origin (flat - fine over a city). */
export function projector(lat0: number, lon0: number) {
  const kx = 111_320 * Math.cos((lat0 * Math.PI) / 180);
  const ky = 110_540;
  return ([lat, lon]: [number, number]): XY => [(lon - lon0) * kx, (lat0 - lat) * ky];
}

/** A line laid out in metres: its track, the distance along it at each vertex, and where each station sits along it. */
export function layOut(line: string, project: (p: [number, number]) => XY) {
  const data = RAIL_LINES[line];
  const track = data.shape.map(project);
  const along = [0];
  for (let i = 1; i < track.length; i++) along.push(along[i - 1] + Math.hypot(track[i][0] - track[i - 1][0], track[i][1] - track[i - 1][1]));
  const stations = data.stations.map(project);
  // Each station's distance along the track: its nearest point on it.
  const stationAlong = stations.map(([px, py]) => {
    let best = Infinity;
    let at = 0;
    for (let i = 1; i < track.length; i++) {
      const [ax, ay] = track[i - 1];
      const [bx, by] = track[i];
      const dx = bx - ax;
      const dy = by - ay;
      const len2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
      const d = Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
      if (d < best) {
        best = d;
        at = along[i - 1] + t * (along[i] - along[i - 1]);
      }
    }
    return at;
  });
  const pointAt = (s: number): XY => {
    if (s <= 0) return track[0];
    for (let i = 1; i < track.length; i++) {
      if (along[i] >= s) {
        const t = (s - along[i - 1]) / (along[i] - along[i - 1] || 1);
        return [track[i - 1][0] + t * (track[i][0] - track[i - 1][0]), track[i - 1][1] + t * (track[i][1] - track[i - 1][1])];
      }
    }
    return track[track.length - 1];
  };
  return { track, stations, stationAlong, pointAt, run: data.run };
}

/**
 * Where a train is now, if it's `secondsAway` from leaving `here` heading
 * `dir` (+1 = towards the line's outer end): walked back from `here` along
 * the timetable's running times. Null when it hasn't started its run yet.
 */
export function trainPoint(layout: ReturnType<typeof layOut>, here: number, dir: 1 | -1, secondsAway: number): XY | null {
  let remaining = Math.max(0, secondsAway);
  let i = here;
  while (true) {
    const prev = i - dir;
    if (prev < 0 || prev >= layout.stations.length) return remaining < 60 ? layout.pointAt(layout.stationAlong[i]) : null;
    const run = layout.run[Math.min(i, prev)] ?? DEFAULT_RUN_S;
    if (remaining <= run) {
      const f = remaining / run;
      return layout.pointAt(layout.stationAlong[i] + f * (layout.stationAlong[prev] - layout.stationAlong[i]));
    }
    remaining -= run;
    i = prev;
  }
}

export type Layout = ReturnType<typeof layOut>;

// ------------------------------------------------------------------ in stations, not metres

/** Perth's city interchanges: a train leaves its line only through the centre. */
const CBD_STATIONS = ['Perth Stn', 'Perth Underground Stn', 'Elizabeth Quay Stn', 'McIver Stn'];

/** Index of a station on a line, or -1. */
export function stationIndex(line: string, station: string): number {
  return (LINE_STATIONS[line] ?? []).findIndex((s) => key(s) === key(station));
}

/**
 * Which way a train ending at `terminus` runs through station `here` (+1 =
 * towards the line's outer end). A terminus not on the line ("Perth" on a
 * northern line) means it leaves the line at the city. Null when unknown.
 */
export function trainDirection(line: string, here: number, terminus: string): 1 | -1 | null {
  const order = LINE_STATIONS[line] ?? [];
  let end = order.findIndex((s) => key(s) === key(terminus));
  if (end < 0) end = order.findIndex((s) => CBD_STATIONS.includes(s));
  if (end < 0 || end === here) return null;
  return end > here ? 1 : -1;
}

/** Where a train is, in stations. `stopsAway` counts the stations it still has to reach, yours included. */
export type TrainWhere =
  | { kind: 'at'; station: string; stopsAway: number }
  | { kind: 'between'; from: string; to: string; stopsAway: number }
  /** Hasn't started its run yet: leaves the end of the line in `leavesInS`. */
  | { kind: 'start'; station: string; leavesInS: number; stopsAway: number };

/** Seconds either side of a station's time that count as "at" it (dwell, rounding). */
const AT_S = 30;

/**
 * Where a train `secondsAway` from leaving `here` (heading `dir`) is now - 
 * walked back along the timetable's running times, as the map does.
 */
export function trainWhere(line: string, here: number, dir: 1 | -1, secondsAway: number): TrainWhere | null {
  const data = RAIL_LINES[line];
  const order = LINE_STATIONS[line];
  if (!data || !order || here < 0) return null;
  let remaining = Math.max(0, secondsAway);
  let i = here;
  while (true) {
    if (remaining <= AT_S) return { kind: 'at', station: order[i], stopsAway: Math.abs(here - i) };
    const prev = i - dir;
    if (prev < 0 || prev >= order.length) return { kind: 'start', station: order[i], leavesInS: remaining, stopsAway: Math.abs(here - i) };
    const run = data.run[Math.min(i, prev)] ?? DEFAULT_RUN_S;
    if (remaining < run - AT_S) return { kind: 'between', from: order[prev], to: order[i], stopsAway: Math.abs(here - i) + 1 };
    remaining -= run;
    i = prev;
  }
}
