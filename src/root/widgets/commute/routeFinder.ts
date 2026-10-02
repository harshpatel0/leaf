import type { RouteTimetable } from '@/native/transit';
import { perthDay, runsOn } from '@/root/widgets/commute/buses';

const DAY_MS = 86_400_000;

/** A route's stops in the order a direction serves them, for choosing one. */
export interface RouteStop {
  stopId: string;
  code: string;
  name: string;
  lat: number;
  lon: number;
}

export interface RouteDirection {
  /** Where it's heading ("City Busport"). */
  headsign: string;
  /** The direction's longest trip's stops, in order. */
  stops: RouteStop[];
}

/** The route's directions, one per headsign, each with its fullest trip's stops (short-working trips serve a subset). */
export function routeDirections(table: RouteTimetable): RouteDirection[] {
  const best = new Map<string, number[]>();
  for (const trip of table.trips) {
    const was = best.get(trip.h);
    if (!was || trip.t.length > was.length) best.set(trip.h, trip.t.map((t) => t[0]));
  }
  return [...best].map(([headsign, indexes]) => ({
    headsign,
    stops: indexes.map((i) => {
      const [stopId, code, name, lat, lon] = table.stops[i];
      return { stopId, code, name, lat, lon };
    }),
  }));
}

/** A bus on the route right now, by the timetable. */
export interface RouteBus {
  headsign: string;
  /** The stop it last left, and the one it's heading for (equal while it waits at one). */
  from: RouteStop;
  to: RouteStop;
  /** How far between the two, 0..1. */
  progress: number;
  /** Lateness carried on from live data, ms (0 when none is known). */
  lateMs: number;
  /** The trip's first departure, epoch ms: names which bus. */
  startedAt: number;
}

const stopAt = (table: RouteTimetable, index: number): RouteStop => {
  const [stopId, code, name, lat, lon] = table.stops[index];
  return { stopId, code, name, lat, lon };
};

/**
 * The buses running on a route at `now`, from the timetable: a trip whose first departure is past and whose last arrival isn't
 * is a bus, and between two stops it is by the clock. `lateMs` shifts the clock back (a bus running late is where the timetable
 * had it a little earlier): the lateness live data last showed for the route, if any.
 */
export function busesOnRoute(table: RouteTimetable, now: number, lateMs = 0): RouteBus[] {
  const out: RouteBus[] = [];
  for (const offset of [-1, 0]) {
    const day = perthDay(now + offset * DAY_MS);
    const running = table.services.map((s) => runsOn(s, day.ymd, day.weekday));
    for (const trip of table.trips) {
      if (!running[trip.s] || trip.t.length < 2) continue;
      const seconds = (now - lateMs - day.midnight) / 1000;
      const first = trip.t[0][2];
      const last = trip.t[trip.t.length - 1][1];
      if (seconds < first || seconds > last) continue;
      for (let i = 0; i < trip.t.length; i++) {
        const [index, arrival, departure] = trip.t[i];
        if (seconds <= departure) {
          // Waiting at this stop (arrived, not yet left), or on its way here from the one before.
          if (seconds >= arrival || i === 0) {
            const at = stopAt(table, index);
            out.push({ headsign: trip.h, from: at, to: at, progress: 0, lateMs, startedAt: day.midnight + first * 1000 });
          } else {
            const [prev, , prevDeparture] = trip.t[i - 1];
            const span = arrival - prevDeparture;
            out.push({
              headsign: trip.h,
              from: stopAt(table, prev),
              to: stopAt(table, index),
              progress: span > 0 ? Math.max(0, Math.min(1, (seconds - prevDeparture) / span)) : 1,
              lateMs,
              startedAt: day.midnight + first * 1000,
            });
          }
          break;
        }
      }
    }
  }
  return out.sort((a, b) => a.startedAt - b.startedAt);
}

/** "Between Kent St and Smith Rd" / "At Kent St". */
export function describeBus(bus: RouteBus): string {
  return bus.from.stopId === bus.to.stopId ? `at ${bus.from.name}` : `between ${bus.from.name} and ${bus.to.name}`;
}
