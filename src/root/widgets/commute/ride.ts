import { tagged } from '@/data/requestLog';
import { useRootStore } from '@/data/rootStore';
import { useUiStore } from '@/data/uiStore';
import { lineStations, fetchTrainDepartures, stationLabel } from '@/root/widgets/commute/trains';
import { groupOf, orderedStops, trainBackoffLeft, upcomingFor, useCommuteStore, type AlertTarget, type CommuteData, type CommuteGroup, type CommuteStop, type Upcoming } from '@/root/widgets/commute/store';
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
  /** A trip across lines: where to change trains, and when you get there. */
  via?: { station: string; at: number };
  /** Started as a whole journey: when this leg ends, the next one starts by itself (the first departure after a change). */
  chain?: boolean;
  /** The places still to come after `to`, in words - drawn as dashed legs. Only on a chained ride. */
  next?: string[];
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

/** A stop as a place to get off (a leg of a journey ends at the next stop). */
export const placeOfStop = (stop: CommuteStop): AlertTarget =>
  stop.kind === 'train' ? { kind: 'train', line: stop.line, station: stop.station } : { kind: 'bus', stopId: stop.stopId, code: stop.code, name: stop.name };

export interface Leg {
  board: CommuteStop;
  to: AlertTarget;
}

/**
 * A group's journey (the whole card's, with no groups): its stops in order are the start, the interchanges and the end. Each leg
 * boards one stop and gets off at the next; the get-off place set in settings is where the last stop's ride ends, if one is set.
 * Older saves held just a station there.
 */
export function journeyLegs(data: CommuteData, stop: CommuteStop): Leg[] {
  const groups = data.groups ?? [];
  const source = groups.length > 0 ? groupOf(data, stop) : data;
  if (!source) return [];
  const stops = groups.length > 0 ? orderedStops(data).filter((s) => groupOf(data, s)?.id === (source as CommuteGroup).id) : (data.stops ?? []);
  const last = stops[stops.length - 1];
  const end: AlertTarget | null =
    source.alertTarget ?? (source.alertStation && last ? { kind: 'train', line: last.kind === 'train' ? last.line : '', station: source.alertStation } : null);
  return stops.flatMap((board, i) => {
    const to = i < stops.length - 1 ? placeOfStop(stops[i + 1]) : end;
    return to ? [{ board, to }] : [];
  });
}

/** Where a ride boarded at this stop gets off: the next stop of its journey, or the place set beyond the last one. */
export function alertTargetOf(data: CommuteData, stop: CommuteStop): AlertTarget | null {
  return journeyLegs(data, stop).find((leg) => leg.board.id === stop.id)?.to ?? null;
}

/** A target in words: "Claremont" or "Kent St". */
export const targetLabel = (target: AlertTarget) => (target.kind === 'train' ? stationLabel(target.station) : target.name);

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

interface Place {
  lat: number;
  lon: number;
}

/** Where a station or bus stop is, from the timetable's extracts (null until they're loaded). */
function placeOf(kind: 'train' | 'bus', id: string): Place | null {
  const state = useCommuteStore.getState();
  for (const key of kind === 'train' ? (state.railStops[id] ?? []) : [id]) {
    const table = state.buses[key];
    if (table?.lat && table.lon) return { lat: table.lat, lon: table.lon };
  }
  return null;
}

function metres(a: Place, b: Place): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 12_742_000 * Math.asin(Math.sqrt(h));
}

/** Average speeds for a trip nothing in the timetable covers: the straight line, bent a bit, at a train's or bus's pace. */
const ROUGH_TRAIN_MS = 11;
const ROUGH_BUS_MS = 6;
const DETOUR = 1.35;
/** Changing trains: the walk and the wait, as a guess. */
const TRANSFER_SEC = 5 * 60;

function build(stop: CommuteStop, row: Upcoming, to: string, arriveAt: number, basis: Ride['basis'], extra: Partial<Ride> = {}): Ride {
  return {
    stopId: stop.id,
    line: stop.kind === 'train' ? stop.line : (row.route ?? ''),
    from: stop.kind === 'train' ? stop.station : stop.name,
    to,
    headsign: row.destination,
    departAt: row.time,
    startedAt: Date.now(),
    arriveAt,
    basis,
    check: null,
    ...extra,
  };
}

/** A guess from the distance alone, for trips the timetable can't follow (a train to a bus stop, or the other way). */
function roughRide(stop: CommuteStop, row: Upcoming, target: AlertTarget): Ride | string {
  const from = stop.kind === 'train' ? placeOf('train', stop.station) : placeOf('bus', stop.stopId);
  const there = target.kind === 'train' ? placeOf('train', target.station) : placeOf('bus', target.stopId);
  if (!from || !there) return 'Leaf can’t place those two stops yet. Open this card’s settings so the timetable downloads, then try again.';
  const speed = stop.kind === 'train' && target.kind === 'train' ? ROUGH_TRAIN_MS : ROUGH_BUS_MS;
  const sec = (metres(from, there) * DETOUR) / speed;
  return build(stop, row, targetLabel(target), row.time + sec * 1000, 'rough');
}

/** The seconds from leaving a station on the way to arriving at the end of `path`, by the timetable (else a rough guess by the number of stops). */
function secondsFrom(path: { name: string; before: number }[] | null, station: string, hops: number): { sec: number; timetable: boolean } {
  const hit = path?.find((p) => sameStation(p.name, station));
  return hit ? { sec: hit.before, timetable: true } : { sec: hops * ROUGH_SEC_PER_STOP, timetable: false };
}

/** A train from `stop` to a station: on the same line by the timetable, or changing at the best station both lines share. */
function planTrain(stop: Extract<CommuteStop, { kind: 'train' }>, row: Upcoming, target: Extract<AlertTarget, { kind: 'train' }>): Ride | string {
  const order = lineStations(stop.line);
  const here = order.findIndex((s) => sameStation(s, stop.station));
  if (here < 0) return `Leaf doesn’t know the ${stop.line} in order.`;
  const there = order.findIndex((s) => sameStation(s, target.station));
  if (there === here) return `You’re boarding at ${stationLabel(target.station)}.`;
  const to = target.station;

  if (there >= 0) {
    const dir = there > here ? 1 : -1;
    const stops = Math.abs(there - here);
    const path = approachTo(to, stop.line, row.destination);
    const trip = secondsFrom(path, stop.station, stops);
    const arriveAt = row.time + trip.sec * 1000;
    let check: Ride['check'] = null;
    if (stops >= 3) {
      // Two stations short of the get-off station, along the way.
      const short = order[there - 2 * dir];
      const leg = secondsFrom(path, short, 2);
      const expectDepart = arriveAt - leg.sec * 1000;
      check = { station: short, at: expectDepart - CHECK_LEAD_MS, before: leg.sec, expectDepart, state: 'waiting' };
    }
    return build(stop, row, to, arriveAt, trip.timetable ? 'timetable' : 'rough', { check });
  }

  // Another line: ride this one to the station both share that costs the fewest stops overall, change, ride on.
  const other = lineStations(target.line);
  const goal = other.findIndex((s) => sameStation(s, target.station));
  if (goal < 0) return `${stationLabel(target.station)} isn’t on the ${target.line}.`;
  const endAt = order.findIndex((s) => sameStation(s, row.destination));
  const dir = endAt < 0 ? 0 : Math.sign(endAt - here);
  let best: { station: string; legOne: number; legTwo: number } | null = null;
  order.forEach((station, i) => {
    const j = other.findIndex((s) => sameStation(s, station));
    if (j < 0 || i === here || (dir !== 0 && Math.sign(i - here) !== dir)) return;
    const legOne = Math.abs(i - here);
    const legTwo = Math.abs(goal - j);
    if (!best || legOne + legTwo < best.legOne + best.legTwo) best = { station, legOne, legTwo };
  });
  const change = best as { station: string; legOne: number; legTwo: number } | null;
  if (!change) return `This train doesn’t reach a station where the ${stop.line.replace(/ Line$/, '')} and the ${target.line.replace(/ Line$/, '')} meet.`;
  const first = secondsFrom(approachTo(change.station, stop.line, row.destination), stop.station, change.legOne);
  const reachChange = row.time + first.sec * 1000;
  const arriveAt = reachChange + (TRANSFER_SEC + change.legTwo * ROUGH_SEC_PER_STOP) * 1000;
  return build(stop, row, to, arriveAt, 'rough', { via: { station: change.station, at: reachChange } });
}

/** A bus from `stop` to a bus stop further along its route, by the timetable's way-in path to that stop. */
function planBus(stop: Extract<CommuteStop, { kind: 'bus' }>, row: Upcoming, target: Extract<AlertTarget, { kind: 'bus' }>): Ride | string {
  if (target.stopId === stop.stopId) return `You’re boarding at ${target.name}.`;
  const state = useCommuteStore.getState();
  const mine = state.buses[stop.stopId];
  const entries = (state.buses[target.stopId]?.approach ?? []).filter((e) => e.route === row.route);
  const exact = entries.filter((e) => e.headsign.trim().toLowerCase() === row.destination.trim().toLowerCase());
  for (const entry of exact.length ? exact : entries) {
    const boardedAt = entry.points.find(
      ([lat, lon, , name]) => name.trim().toLowerCase() === stop.name.trim().toLowerCase() || (!!mine && metres({ lat, lon }, { lat: mine.lat ?? 0, lon: mine.lon ?? 0 }) < 40),
    );
    if (boardedAt) return build(stop, row, target.name, row.time + boardedAt[2] * 1000, 'timetable');
  }
  // Not within the way-in path the timetable keeps (or no timetable for the stop yet): the distance will do for a guess.
  return roughRide(stop, row, target);
}

/**
 * Works out a ride from boarding `row` (a departure at `stop`) to `target`. A message instead when it can't be worked out,
 * to show the person why.
 */
export function planRide(stop: CommuteStop, row: Upcoming, target: AlertTarget): Ride | string {
  if (stop.kind === 'train' && target.kind === 'train') return planTrain(stop, row, target);
  if (stop.kind === 'bus' && target.kind === 'bus') return planBus(stop, row, target);
  return roughRide(stop, row, target);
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

/** "I'm on this train / bus": starts the ride and its live notification (and the quiet beeps, if they're on). True, or why it couldn't. */
export function startRide(cardId: string, stop: CommuteStop, row: Upcoming, chain = false): true | string {
  const card = cardOf(cardId);
  if (!card) return 'That card is gone.';
  const legs = journeyLegs(card.data as CommuteData, stop);
  const at = legs.findIndex((leg) => leg.board.id === stop.id);
  const target = legs[at]?.to;
  if (!target) return 'Pick where to get off in this card\u2019s settings first.';
  const planned = planRide(stop, row, target);
  if (typeof planned === 'string') return planned;
  const ride = chain ? withChain(planned, legs, at) : planned;
  // The live notification is the point of it: on for this card, and in Settings if it was off.
  useRootStore.getState().updateCardData(cardId, { ride, liveNotify: true });
  if (!useUiStore.getState().ownLiveUpdates) useUiStore.getState().setOwnLiveUpdates(true);
  armBeeps(cardId, ride);
  return true;
}

/** A ride that carries on into the legs after leg `at`. */
function withChain(ride: Ride, legs: Leg[], at: number): Ride {
  const next = legs.slice(at + 1).map((leg) => targetLabel(leg.to));
  return { ...ride, chain: true, next: next.length ? next : undefined };
}

/** The first departure from `stop` at or after `after` that can be boarded. */
function departureAfter(stop: CommuteStop, after: number): Upcoming | null {
  const rows = upcomingFor(stop, useCommuteStore.getState(), after, 8);
  return rows.find((r) => r.time >= after && (r.train ? !r.train.cancelled && !r.train.notListed : stop.kind === 'bus')) ?? null;
}

/** "I've started my journey": boards the first departure from the journey's first stop; each change then follows by itself. */
export function startJourney(cardId: string, data: CommuteData, any: CommuteStop): true | string {
  const first = journeyLegs(data, any)[0];
  if (!first) return 'Pick where the journey ends in this card’s settings first.';
  const row = departureAfter(first.board, Date.now());
  if (!row) return `Nothing to board at ${targetLabel(placeOfStop(first.board))} right now.`;
  return startRide(cardId, first.board, row, true);
}

/** The leg just finished and the journey goes on: the next leg boards the first departure after a change, and takes over the ride. */
function advance(cardId: string, ride: Ride) {
  const data = cardOf(cardId)?.data as CommuteData | undefined;
  const stop = data?.stops?.find((s) => s.id === ride.stopId);
  const legs = data && stop ? journeyLegs(data, stop) : [];
  const at = legs.findIndex((leg) => leg.board.id === ride.stopId);
  const leg = legs[at + 1];
  const row = leg ? departureAfter(leg.board, ride.arriveAt + TRANSFER_SEC * 1000) : null;
  const planned = leg && row ? planRide(leg.board, row, leg.to) : null;
  // Nothing to carry on with: the ride just ends as any other does.
  if (!planned || typeof planned === 'string') return save(cardId, { ...ride, chain: false, next: undefined });
  const next = withChain(planned, legs, at + 1);
  save(cardId, next);
  armBeeps(cardId, next);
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
  if (ride.chain && now >= ride.arriveAt) return advance(cardId, ride);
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

/** What to do next, in words: change trains first on a trip across lines, else get off. */
export function rideHeadline(ride: Ride, now: number): string {
  const changing = !!ride.via && now < ride.via.at;
  const place = stationLabel(changing ? (ride.via as { station: string }).station : ride.to);
  const at = changing ? (ride.via as { at: number }).at : ride.arriveAt;
  const minutes = Math.max(0, Math.ceil((at - now) / 60_000));
  const verb = changing ? 'Change at' : 'Get off at';
  return minutes <= 1 ? `${verb} ${place} now` : `${verb} ${place} in ${minutes} min`;
}

/** How the arrival was worked out, in words, for the card and the notification. */
export function rideBasis(ride: Ride): string {
  if (ride.via) return `${Math.round((ride.arriveAt - ride.via.at) / 60_000)} min after changing - a guess`;
  if (ride.check?.state === 'done') {
    const late = Math.round((ride.check.delaySec ?? 0) / 60);
    return `checked live at ${stationLabel(ride.check.station)}${late > 0 ? ` · ${late} min late` : late < 0 ? ` · ${-late} min early` : ' · on time'}`;
  }
  if (ride.check?.state === 'waiting') return `by the timetable · one live check near ${stationLabel(ride.check.station)}`;
  return ride.basis === 'timetable' ? 'by the timetable' : 'roughly - the timetable is not downloaded for this station';
}
