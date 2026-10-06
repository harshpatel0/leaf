import { tagged } from '@/data/requestLog';
import { useRootStore } from '@/data/rootStore';
import { useUiStore } from '@/data/uiStore';
import { lineStations, fetchTrainDepartures, stationLabel } from '@/root/widgets/commute/trains';
import { groupOf, trainBackoffLeft, useCommuteStore, type CommuteData, type TrainStop, type Upcoming } from '@/root/widgets/commute/store';
import { playStopBeeps } from '@/native/apps';

/**
 * Stop alert: you say you're on a train, and Leaf tells you when to get off.
 *
 * Each group on a TransTrack card has its own get-off station (settings → Stop alert). Tapping "I'm on this train" on a
 * departure starts a ride. When the train reaches the station is worked out from the downloaded timetable alone - no polling
 * - using the way-in path of the get-off station (how many seconds before arriving the train leaves each station on the
 * way). The one thing asked of Transperth is a single live check, a couple of minutes before the train passes the station
 * two stops short: it tells how late this train is, and the arrival moves by that. The result is a live notification (a
 * countdown). There is no alarm: with "quiet beeps" turned on (off by default) and headphones as the output, two soft beeps sound
 * shortly before arriving - nothing is ever played through the phone's speaker.
 */

export interface Ride {
  /** The card's train stop you boarded at. */
  stopId: string;
  line: string;
  /** Where you got on / where to get off, as the line table names them ("Claremont Stn"). */
  from: string;
  to: string;
  /** Where the train is headed (its destination), to pick it out of the board. */
  headsign: string;
  /** When it left `from` (epoch ms; live where known). */
  departAt: number;
  startedAt: number;
  /** When it reaches `to`. */
  arriveAt: number;
  /** Where that came from: the timetable's way-in path, or a rough guess (a stop's worth of minutes) when the timetable lacks it. */
  basis: 'timetable' | 'rough';
  /** The station two before `to`, and when to look at its board (epoch ms); null: too short a ride, no live check. */
  check: { station: string; at: number; before: number; expectDepart: number; state: 'waiting' | 'done' | 'failed' | 'unmatched'; delaySec?: number } | null;
  /** The two beeps have sounded (or were skipped) for this ride. */
  beeped?: boolean;
}

/** The beeps sound this long before the train arrives. */
const BEEP_LEAD_MS = 2 * 60_000;
/** With no timetable to say, a rough minutes per stop. */
const ROUGH_SEC_PER_STOP = 150;
/** The live board is looked at this long before the train is due to leave the station two short. */
const CHECK_LEAD_MS = 2.5 * 60_000;
/** A board entry counts as this train when it leaves within this of when it was expected. */
const MATCH_WINDOW_MS = 4 * 60_000;
/** A finished ride is dropped this long after arriving. */
const KEEP_AFTER_MS = 3 * 60_000;

const norm = (name: string) => name.toLowerCase().replace(/\b(stn|station|platform|pl)\b.*$/, '').trim();
const sameStation = (a: string, b: string) => norm(a) === norm(b);

/** The get-off station set for the group this stop is in (or the whole card, with no groups). */
export function alertStationOf(data: CommuteData, stop: TrainStop): string | null {
  const groups = data.groups ?? [];
  return (groups.length > 0 ? groupOf(data, stop)?.alertStation : data.alertStation) || null;
}

/** The way in to `to` for a train headed `headsign` on `line`: stops before it with the seconds from leaving each to arriving at `to`. */
function approachTo(to: string, line: string, headsign: string): { name: string; before: number }[] | null {
  const state = useCommuteStore.getState();
  const word = line.replace(/ Line$/, '').toLowerCase();
  const found: { headsign: string; points: [number, number, number, string][] }[] = [];
  for (const id of state.railStops[to] ?? []) {
    for (const entry of state.buses[id]?.approach ?? []) {
      if (entry.route.toLowerCase().includes(word)) found.push(entry);
    }
  }
  const exact = found.filter((e) => e.headsign.trim().toLowerCase() === headsign.trim().toLowerCase());
  return (exact.length ? exact : found).map((e) => e.points.map(([, , before, name]) => ({ name, before })))[0] ?? null;
}

/**
 * Works out a ride from boarding `row` (a departure at `stop`) to `to`. Null when `to` isn't on the line, or isn't ahead of
 * the station in the train's direction.
 */
export function planRide(stop: TrainStop, row: Upcoming, to: string): Ride | null {
  const order = lineStations(stop.line);
  const here = order.findIndex((s) => sameStation(s, stop.station));
  const there = order.findIndex((s) => sameStation(s, to));
  if (here < 0 || there < 0 || here === there) return null;
  const dir = there > here ? 1 : -1;
  const stops = Math.abs(there - here);
  const path = approachTo(to, stop.line, row.destination);
  // The seconds from leaving a station on the way to arriving at `to`, by the timetable (else a rough guess by the number of stops).
  const secondsFrom = (station: string, hops: number): { sec: number; timetable: boolean } => {
    const hit = path?.find((p) => sameStation(p.name, station));
    return hit ? { sec: hit.before, timetable: true } : { sec: hops * ROUGH_SEC_PER_STOP, timetable: false };
  };
  const trip = secondsFrom(stop.station, stops);
  const arriveAt = row.time + trip.sec * 1000;
  let check: Ride['check'] = null;
  if (stops >= 3) {
    // Two stations short of the get-off station, along the way.
    const short = order[there - 2 * dir];
    const leg = secondsFrom(short, 2);
    const expectDepart = arriveAt - leg.sec * 1000;
    check = { station: short, at: expectDepart - CHECK_LEAD_MS, before: leg.sec, expectDepart, state: 'waiting' };
  }
  return {
    stopId: stop.id,
    line: stop.line,
    from: stop.station,
    to,
    headsign: row.destination,
    departAt: row.time,
    startedAt: Date.now(),
    arriveAt,
    basis: trip.timetable ? 'timetable' : 'rough',
    check,
  };
}

const cardOf = (cardId: string) => useRootStore.getState().cards.find((c) => c.id === cardId);
const rideOf = (cardId: string): Ride | null => (cardOf(cardId)?.data as CommuteData | undefined)?.ride ?? null;

function save(cardId: string, ride: Ride | null) {
  useRootStore.getState().updateCardData(cardId, { ride });
}

let beepTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * The two quiet beeps, if they're on: timed for shortly before arriving (set again whenever the arrival moves), and made up for by
 * the beat in `tickRide` if the timer didn't survive. Headphones only - the phone says so (see StopBeeps.kt).
 */
function armBeeps(cardId: string, ride: Ride) {
  if (beepTimer) clearTimeout(beepTimer);
  beepTimer = null;
  if (ride.beeped || !useUiStore.getState().stopBeeps) return;
  beepTimer = setTimeout(() => beepNow(cardId, ride.startedAt), Math.max(0, ride.arriveAt - BEEP_LEAD_MS - Date.now()));
}

function beepNow(cardId: string, startedAt: number) {
  const ride = rideOf(cardId);
  if (!ride || ride.startedAt !== startedAt || ride.beeped) return;
  // Marked first: two beeps only, even if the arrival then moves.
  save(cardId, { ...ride, beeped: true });
  if (useUiStore.getState().stopBeeps) playStopBeeps();
}

/** "I'm on this train": starts the ride and its live notification (and the quiet beeps, if they're on). Returns whether it could (the station is ahead on the line). */
export function startRide(cardId: string, stop: TrainStop, row: Upcoming): boolean {
  const card = cardOf(cardId);
  if (!card) return false;
  const to = alertStationOf(card.data as CommuteData, stop);
  if (!to) return false;
  const ride = planRide(stop, row, to);
  if (!ride) return false;
  // The live notification is the point of it: on for this card, and in Settings if it was off.
  useRootStore.getState().updateCardData(cardId, { ride, liveNotify: true });
  if (!useUiStore.getState().ownLiveUpdates) useUiStore.getState().setOwnLiveUpdates(true);
  armBeeps(cardId, ride);
  return true;
}

/** Ends the ride: no more notification, no beeps. */
export function endRide(cardId: string): void {
  const ride = rideOf(cardId);
  if (!ride) return;
  if (beepTimer) clearTimeout(beepTimer);
  beepTimer = null;
  save(cardId, null);
}

/** The ride a card has on, if it still is (it drops itself a few minutes after arriving). */
export function activeRide(data: CommuteData, now: number): Ride | null {
  const ride = data.ride;
  return ride && now < ride.arriveAt + KEEP_AFTER_MS ? ride : null;
}

let checking = false;

/**
 * Called every so often (the live notification's beat): ends a finished ride, and makes the one live check when it is time.
 * Only that one request is ever made for a ride - if it fails, or the train isn't on the board, the timetable's time stands.
 */
export async function tickRide(cardId: string, now = Date.now()): Promise<void> {
  const ride = rideOf(cardId);
  if (!ride) return;
  if (now >= ride.arriveAt + KEEP_AFTER_MS) return endRide(cardId);
  // The beeps' timer doesn't survive Leaf restarting: the beat sees to it (a little late at worst).
  if (!ride.beeped && !beepTimer && useUiStore.getState().stopBeeps) armBeeps(cardId, ride);
  const check = ride.check;
  if (!check || check.state !== 'waiting' || now < check.at || now > check.expectDepart + MATCH_WINDOW_MS || checking) return;
  checking = true;
  try {
    // Transperth asked us to slow down: not worth adding to it.
    if (trainBackoffLeft() > 0) return save(cardId, { ...ride, check: { ...check, state: 'failed' } });
    // The only live request of the ride.
    const board = await tagged({ card: 'commute', invocation: 'polled', purpose: 'Stop alert check' }, () => fetchTrainDepartures(ride.line, check.station)).catch(() => null);
    const current = rideOf(cardId);
    if (!current || current.startedAt !== ride.startedAt) return;
    if (!board) return save(cardId, { ...current, check: { ...check, state: 'failed' } });
    const ours = board
      .filter((d) => d.destination.trim().toLowerCase() === ride.headsign.trim().toLowerCase())
      .map((d) => ({ d, gap: Math.abs(d.time - check.expectDepart) }))
      .filter(({ gap }) => gap <= MATCH_WINDOW_MS)
      .sort((a, b) => a.gap - b.gap)[0]?.d;
    if (!ours || ours.cancelled) return save(cardId, { ...current, check: { ...check, state: 'unmatched' } });
    const arriveAt = ours.time + check.before * 1000;
    const next: Ride = { ...current, arriveAt, check: { ...check, state: 'done', delaySec: Math.round((ours.time - check.expectDepart) / 1000) } };
    save(cardId, next);
    // The beeps follow the train.
    armBeeps(cardId, next);
  } finally {
    checking = false;
  }
}

/** How the arrival was worked out, in words, for the card and the notification. */
export function rideBasis(ride: Ride): string {
  if (ride.check?.state === 'done') {
    const late = Math.round((ride.check.delaySec ?? 0) / 60);
    return `checked live at ${stationLabel(ride.check.station)}${late > 0 ? ` · ${late} min late` : late < 0 ? ` · ${-late} min early` : ' · on time'}`;
  }
  if (ride.check?.state === 'waiting') return `by the timetable · one live check near ${stationLabel(ride.check.station)}`;
  return ride.basis === 'timetable' ? 'by the timetable' : 'roughly - the timetable is not downloaded for this station';
}
