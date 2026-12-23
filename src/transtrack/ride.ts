import { minutesTo } from '@/transtrack/describe';
import type { Ride, RideStop } from '@/transtrack/feed';
import { formatClock } from '@/utils/formatTime';

/** A ride at a moment, worded as on TransTrack's own ride card. The ride's times already have its delay in them. */

export type RidePhase = 'waiting' | 'onboard' | 'arrived';

export function ridePhase(ride: Ride, now: number): RidePhase {
  if (now >= ride.arriveAt) return 'arrived';
  return ride.boarded || now >= ride.boardAt ? 'onboard' : 'waiting';
}

const share = (from: number, to: number, now: number) => (to <= from ? 1 : Math.min(1, Math.max(0, (now - from) / (to - from))));

/** How far through the ride (0 to 1), by time. */
export const rideProgress = (ride: Ride, now: number) => share(ride.boardAt, ride.arriveAt, now);

/** Every place on the ride, where you got on first. */
export const rideLine = (ride: Ride): RideStop[] => [{ name: ride.from, at: ride.boardAt, waitMin: null }, ...ride.stops];

/** Where along `line` the ride is: 2.5 is halfway from the third place to the fourth. */
export function rideAt(line: RideStop[], now: number): number {
  const next = line.findIndex((p) => p.at > now);
  if (next < 0) return line.length - 1;
  return next === 0 ? 0 : next - 1 + share(line[next - 1].at, line[next].at, now);
}

/** Close enough to getting off to say what's next. */
const SOON_STOPS = 2;

export function rideTitle(ride: Ride, now: number): string {
  const phase = ridePhase(ride, now);
  return phase === 'waiting' ? ride.vehicle : phase === 'onboard' ? `Get off at ${ride.place}` : `Arrived at ${ride.place}`;
}

/** The lines under the title. */
export function rideLines(ride: Ride, now: number): string[] {
  const phase = ridePhase(ride, now);
  const note = ride.note ? `, ${ride.note}` : '';
  const then = ride.transfer ? [`Then ${ride.transfer}`] : [];
  if (phase === 'waiting') {
    const minutes = minutesTo(ride.boardAt, now);
    return [`${minutes === 0 ? 'Leaves now' : `Leaves in ${minutes} min`} (${formatClock(ride.boardAt)})${note}`];
  }
  if (phase === 'arrived') return [ride.vehicle, ...then];
  const ahead = ride.stops.filter((s) => s.at > now);
  const next = ahead[0];
  const waits = next?.waitMin && ahead.length > 1 ? ` (waits ${next.waitMin} min)` : '';
  const minutes = minutesTo(ride.arriveAt, now);
  return [
    ...(ride.placeStand ? [ride.placeStand] : []),
    ...(next ? [`Next: ${next.name}${waits}, ${ahead.length === 1 ? 'your stop' : `${ahead.length} stops to go`}`] : []),
    `${minutes === 0 ? `Arrives now (${formatClock(ride.arriveAt)})` : `${minutes} min, arrives ${formatClock(ride.arriveAt)}`}${note}`,
    ...(ahead.length <= SOON_STOPS ? then : []),
  ];
}

/** One line, where there's only room for that: "Elizabeth Quay in 6 min", "Bus 950 to Morley leaves in 4 min". */
export function rideShort(ride: Ride, now: number): string {
  const phase = ridePhase(ride, now);
  if (phase === 'arrived') return rideTitle(ride, now);
  const minutes = minutesTo(phase === 'waiting' ? ride.boardAt : ride.arriveAt, now);
  return `${phase === 'waiting' ? `${ride.vehicle} leaves` : ride.place} ${minutes === 0 ? 'now' : `in ${minutes} min`}`;
}

const TRANSTRACK = 'com.harshpatel.transtrack';
/** TransTrack's notification ids: rides from 4100 (its LegService), leave alerts 4050 to 4089 (its LeaveAlarm). */
const RIDE_IDS = [4100, Infinity] as const;
const LEAVE_IDS = [4050, 4089] as const;

/** Whether a notification is TransTrack's own for a ride or leave alert that Leaf is already showing. Its others (a followed stop) aren't. */
export function alreadyShown(n: { key: string; packageName: string }, showing: { rides: boolean; leave: boolean }): boolean {
  if (n.packageName !== TRANSTRACK) return false;
  // "0|package|id|tag|uid"
  const id = Number(n.key.split('|')[2]);
  const within = ([from, to]: readonly [number, number]) => id >= from && id <= to;
  return (showing.rides && within(RIDE_IDS)) || (showing.leave && within(LEAVE_IDS));
}
