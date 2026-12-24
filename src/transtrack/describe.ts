import type { Board, Departure, Journey, JourneysAnswer, JourneyStop, LeaveAlert, Ride, StopWeather } from '@/transtrack/feed';

/** A departure stays up this long after its time (it's often still at the platform). */
const GONE_MS = 30_000;
/** A ride stays up this long after it should have arrived, as in TransTrack. */
const RIDE_OVER_MS = 3 * 60_000;

export const minutesTo = (at: number, now: number) => Math.max(0, Math.ceil((at - now) / 60_000));

/** What's still to come: the answer may be a little old, so what has left since is dropped. */
export const upcoming = (board: Board, now: number): Departure[] => board.departures.filter((d) => d.at >= now - GONE_MS);

/** The next one you could catch. */
export const nextFrom = (board: Board, now: number): Departure | null => upcoming(board, now).find((d) => !d.cancelled) ?? null;

export const currentRides = (answer: JourneysAnswer | null, now: number): Ride[] => (answer?.rides ?? []).filter((r) => now <= r.arriveAt + RIDE_OVER_MS);

/** Leave alerts from their heads-up until it's too late to go. */
export const currentLeave = (answer: JourneysAnswer | null, now: number): LeaveAlert[] => (answer?.leave ?? []).filter((l) => l.from <= now && now < l.until);

/** An alert's title for this moment (the answer may be from just before it was time to go). */
export const leaveTitle = (alert: LeaveAlert, now: number) => (now >= alert.leaveAt ? 'Time to leave' : alert.title);

/** "in 4 min", "in ~4 min" (by the timetable), "now". */
export function inMinutes(d: Departure, now: number): string {
  const minutes = minutesTo(d.at, now);
  return minutes === 0 ? 'now' : `in ${d.live ? '' : '~'}${minutes} min`;
}

/** "Cancelled", "4 min late", "On time"; null when there's nothing to say. */
export function statusOf(d: Departure): { text: string; bad: boolean } | null {
  if (d.cancelled) return { text: 'Cancelled', bad: true };
  if (d.notListed) return { text: 'May be cancelled', bad: true };
  if (d.delayMin == null) return null;
  if (d.delayMin === 0) return d.live ? { text: 'On time', bad: false } : null;
  return { text: `${Math.abs(d.delayMin)} min ${d.delayMin > 0 ? 'late' : 'early'}`, bad: true };
}

/** "950 to Morley", "to Elizabeth Quay" (a train's line is clear from its stop). */
export const whereTo = (d: Departure, kind: JourneyStop['kind']) => `${kind === 'bus' && d.route ? `${d.route} ` : ''}to ${d.to}`;

/** The journey a card is for: the one picked, else the first. */
export const journeyFor = (answer: JourneysAnswer | null, journeyId: string | undefined): Journey | null =>
  answer?.journeys.find((j) => j.id === journeyId) ?? answer?.journeys[0] ?? null;

/** The stop you're nearest to; the journey's first with no location. */
export function nearestStop(stops: JourneyStop[]): JourneyStop | null {
  let best: JourneyStop | null = null;
  for (const stop of stops) if (stop.metres != null && (best?.metres == null || stop.metres < best.metres)) best = stop;
  return best ?? stops[0] ?? null;
}

export const stopIn = (answer: JourneysAnswer | null, stopId: string): JourneyStop | null =>
  answer?.journeys.flatMap((j) => j.stops).find((s) => s.id === stopId) ?? null;

/** What the heat does to a line's trains: "Yanchep Line trains may run slower". Null when it does nothing, or there's no limit to go by. */
export function heatText(effect: StopWeather['effect'], line: string | null): string | null {
  if (effect !== 'slower' && effect !== 'much_slower') return null;
  return `${line ? `${line} trains` : 'Trains'} may run ${effect === 'much_slower' ? 'much slower' : 'slower'}`;
}

export function distanceText(metres: number): string {
  // Rounded first, so 996 m is "1.0 km", not "1000 m".
  const near = Math.round(metres / 10) * 10;
  if (near < 1000) return `${near} m`;
  return `${(metres / 1000).toFixed(metres < 9950 ? 1 : 0)} km`;
}

/** Links into TransTrack for what Leaf shows itself (anything looked up brings its own). */
export const journeyLink = (id: string) => `transtrack://?journey=${encodeURIComponent(id)}`;
/** Its settings: everything is changed there. */
export const journeySettingsLink = (id: string) => `transtrack://journey?id=${encodeURIComponent(id)}`;
export const stopSettingsLink = (id: string) => `transtrack://stop?id=${encodeURIComponent(id)}`;
export const LEAVE_LINK = 'transtrack://leave';
export const SETTINGS_LINK = 'transtrack://settings';
export const stopLink = (id: string) => `transtrack://?stop=${encodeURIComponent(id)}`;
export const rideLink = (id: string) => `transtrack://ride?id=${encodeURIComponent(id)}`;
