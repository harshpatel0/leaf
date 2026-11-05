import { create } from 'zustand';

import { useRootStore } from '@/data/rootStore';
import { mmkvStorage } from '@/data/storage';
import { useUiStore } from '@/data/uiStore';
import { clearTimetable, findRailStops, getStopTimetable, getTimetableStatus, syncTimetable, type StopTimetable } from '@/native/transit';
import { alertsFor, fetchServiceAlerts, type ServiceAlert } from '@/root/widgets/commute/alerts';
import { nextBusDepartures, plainStopName, type BusDeparture } from '@/root/widgets/commute/buses';
import {
  BUS_LIVE_AUTH_BACKOFF_MS,
  BUS_LIVE_MAX_WAIT_MS,
  BUS_LIVE_POLL_MS,
  BUS_LIVE_SOURCE_ENABLED,
  fetchBusDepartures,
  type BusLiveDeparture,
} from '@/root/widgets/commute/busLive';
import { POLL_MODES, trainPollMs, usePollingStore } from '@/root/widgets/commute/pollingStore';
import { isNearStop } from '@/root/widgets/commute/proximity';
import { blendBoard, carry, delayBucket, describeBucket, observedDelays, onLearned, plannedBoard, recordDelay, typicalDelay, type Recent } from '@/root/widgets/commute/blend';
import { fetchTrainDepartures, isLateNight, servesJourney, stationLabel, TransperthError, type TrainDeparture } from '@/root/widgets/commute/trains';
import { recordRequest, tagged } from '@/data/requestLog';
import { toast } from '@/ui/toast';
import { travelTime, type TravelMode, type TravelTarget } from '@/root/widgets/commute/travel';

// ------------------------------------------------------------------ card data

export interface TrainStop {
  kind: 'train';
  id: string;
  line: string;
  /** As the line table names it: "Claremont Stn". */
  station: string;
  /** Only trains that take you this way (a station on the line); null: every train. */
  towards?: string | null;
  /** Map zoom: 1 is framed automatically, 2 twice as close, 0.5 twice as wide. */
  zoom?: number;
  /** The card group (CommuteGroup id) this stop is in; missing or unknown: the first group. */
  group?: string;
}

export interface BusStop {
  kind: 'bus';
  id: string;
  /** GTFS stop id. */
  stopId: string;
  /** The number on the sign. */
  code: string;
  name: string;
  /** Only these routes; empty / null: all. */
  routes?: string[] | null;
  /** Map zoom: 1 is framed automatically, 2 twice as close, 0.5 twice as wide. */
  zoom?: number;
  /** The card group (CommuteGroup id) this stop is in; missing or unknown: the first group. */
  group?: string;
}

/** The zoom steps a stop's map can be set to. */
export const MAP_ZOOMS = [0.5, 0.75, 1, 1.5, 2, 3, 4];

export type CommuteStop = TrainStop | BusStop;

/** Where the stop alert tells you to get off: any train station on any line, or a bus stop. */
export type AlertTarget =
  | { kind: 'train'; line: string; station: string }
  | { kind: 'bus'; stopId: string; code: string; name: string };

/** A named set of stops on one card - "To work", "From work". A stop belongs to the group named by its `group`. */
export interface CommuteGroup {
  id: string;
  name: string;
  /** Where the stop alert tells you to get off for this group; missing: no alert for it. */
  alertTarget?: AlertTarget;
  /** Older saves: a station on one of the group's own lines (read as a target, see ride.ts). */
  alertStation?: string;
}

export interface LeaveAlert {
  enabled: boolean;
  /** Which of the card's stops you're heading for. */
  stopId: string;
  /** Where you leave from - an address or place name. */
  from: string;
  mode: TravelMode;
  /** Extra minutes of slack. */
  bufferMin: number;
  /** Seven 0/1 flags, Monday first. */
  days: string;
  /** "07:00" – "09:00": when the alert runs. */
  start: string;
  end: string;
}

/** Maps open as one carousel to swipe through, or one under each stop. */
export type MapLayout = 'carousel' | 'each';

export interface CommuteData {
  /** TransTrack's own weekly wake and sleep times (see schedule.ts); it stands in for Settings' idle sleep and wake-up time. */
  schedule?: import('@/root/widgets/commute/schedule').CommuteSchedule;
  /** The wake or sleep moment (epoch ms) the schedule last applied to this card, so each applies once. */
  scheduleEdge?: number;
  /** The stop the pinned card shows (tap it to move along); missing: the one being tracked, else the first. */
  pin?: string | null;
  /** The stop that was nearest to you when `pin` was chosen by hand: the choice holds until a different one is nearest (null: nothing was near). */
  pinFor?: string | null;
  /** How the maps are laid out when the card is open. Default carousel. */
  mapLayout?: MapLayout;
  /** What you've called this journey ("Work", "Uni"); empty: named after its first stop. */
  name?: string;
  stops?: CommuteStop[];
  /** Named sets of the stops above ("To work" / "From work"), in the order they're shown; none: one plain list. */
  groups?: CommuteGroup[];
  /** The group being shown (tabs on the card); missing: the first. */
  activeGroup?: string | null;
  /** The train stop the map watches (a TrainStop id); null / missing: the first train stop. */
  watch?: string | null;
  /** Show the wireframe map when expanded. Default on. */
  map?: boolean;
  /** Carousel only: opens on the map of whichever of this card's stops is closest to you. Off unless turned on (it needs location). */
  nearest?: boolean;
  leave?: LeaveAlert | null;
  /** Realtime bus times from Transperth's unofficial feed, for this card's bus stops; off (timetable only) unless turned on. */
  busRealtime?: boolean;
  /** Turned off for this card (its settings → Live notification). */
  liveNotify?: boolean;
  /**
   * Following a train stop as a live notification (the pinned strip's live
   * button): the next train your way, where it is and when it reaches you.
   * Ends by itself at `until`.
   */
  track?: { stopId: string; until: number } | null;
  /** The get-off place when the card has no groups (with groups, each group has its own). */
  alertTarget?: AlertTarget;
  /** Older saves: a station on one of the card's own lines. */
  alertStation?: string;
  /** A ride you said you're on (the stop alert): see ride.ts. */
  ride?: import('@/root/widgets/commute/ride').Ride | null;
}

/** A tracking live notification switches itself off after this. */
const TRACK_MS = 2 * 3600_000;

/** Whether this card is tracking `stopId` right now. */
export function isTracking(data: CommuteData, stopId: string, now: number): boolean {
  return data.track?.stopId === stopId && data.track.until > now;
}

/**
 * The live button: start (or stop) following a stop as a live
 * notification. Starting turns on live notifications for the card - and in
 * Settings, if they were off - since that's what the button is for.
 */
export function toggleTracking(cardId: string, stopId: string): boolean {
  const store = useRootStore.getState();
  const card = store.cards.find((c) => c.id === cardId);
  if (!card) return false;
  const now = Date.now();
  const on = !isTracking(card.data as CommuteData, stopId, now);
  store.updateCardData(cardId, on ? { track: { stopId, until: now + TRACK_MS }, liveNotify: true, pin: stopId } : { track: null });
  if (on && !useUiStore.getState().ownLiveUpdates) useUiStore.getState().setOwnLiveUpdates(true);
  // Fresh times now, so the notification's right from the start.
  const stop = (card.data as CommuteData).stops?.find((s) => s.id === stopId);
  if (on && stop?.kind === 'train') void refreshTrains(stop, 0);
  if (on && stop?.kind === 'bus') void loadBusStops([stop.stopId]);
  return on;
}

export const DEFAULT_LEAVE: Omit<LeaveAlert, 'stopId'> = {
  enabled: false,
  from: '',
  mode: 'WALK',
  bufferMin: 2,
  days: '1111100',
  start: '07:00',
  end: '09:00',
};

/** The group a stop is in: its own if that still exists, else the first. Null when the card has no groups. */
export function groupOf(data: CommuteData, stop: CommuteStop): CommuteGroup | null {
  const groups = data.groups ?? [];
  return groups.find((g) => g.id === stop.group) ?? groups[0] ?? null;
}

/** Every stop, grouped in the groups' order (each group keeps its stops' own order). With no groups, as listed. */
export function orderedStops(data: CommuteData): CommuteStop[] {
  const stops = data.stops ?? [];
  const groups = data.groups ?? [];
  if (groups.length === 0) return stops;
  return groups.flatMap((g) => stops.filter((s) => groupOf(data, s)?.id === g.id));
}

/** The group the card is showing now. */
export function activeGroupOf(data: CommuteData): CommuteGroup | null {
  const groups = data.groups ?? [];
  return groups.find((g) => g.id === data.activeGroup) ?? groups[0] ?? null;
}

/** The stops the card shows: the active group's, or all of them when there are no groups. */
export function visibleStops(data: CommuteData): CommuteStop[] {
  const group = activeGroupOf(data);
  if (!group) return data.stops ?? [];
  return (data.stops ?? []).filter((s) => groupOf(data, s)?.id === group.id);
}

export const stopTitle = (stop: CommuteStop) => (stop.kind === 'train' ? stationLabel(stop.station) : plainStopName(stop.name));

/** A journey's title: its name, else its first stop ("Claremont → Perth"), else "TransTrack". */
export function journeyTitle(data: CommuteData): string {
  if (data.name?.trim()) return data.name.trim();
  const first = data.stops?.[0];
  if (!first) return 'TransTrack';
  if (first.kind === 'train' && first.towards) return `${stopTitle(first)} → ${stationLabel(first.towards)}`;
  return stopTitle(first);
}

/** One upcoming departure, train or bus, in the shape the card draws. */
export interface Upcoming {
  key: string;
  kind: 'train' | 'bus';
  /** Epoch ms it leaves. */
  time: number;
  /** "Perth", "Morley"… */
  destination: string;
  /** Bus route ("950"); trains leave it empty. */
  route: string;
  /** Train details (platform, cars, status); null for buses. */
  train: TrainDeparture | null;
  /** A bus time tracked by Transperth (an estimate), not the timetable's. */
  live?: boolean;
  /** A bus's timetable time, to say how far the shown time is from it (late or early). */
  scheduled?: number;
  /** The shown time was shifted by how late this route usually runs (learned), not by a delay seen just now. */
  learned?: boolean;
  /** A train time from the downloaded timetable, because Transperth's live board couldn't be had. */
  timetable?: boolean;
  /** Where a tracked bus was [lat, lon] when Transperth's feed last said, for the map... */
  position?: [number, number];
  /** ...and when that was (epoch ms): the map moves it along its route from there until the next fix. */
  positionAt?: number;
}

// ------------------------------------------------------------------ shared cache

interface LiveTrains {
  /** The last try, good or not. */
  at: number;
  /** The last time Transperth actually answered (0: never). */
  okAt: number;
  departures: TrainDeparture[];
  error: string | null;
  /** How late the last tracked train here was (kept through failed tries): what's carried to trains not tracked yet. */
  lastDelay?: Recent | null;
  /** Asked for by hand (the refresh tap) - for a stop that isn't being live-updated because you're not near it. */
  manual?: boolean;
}

export interface CommuteState {
  /** `line|station` → last live fetch. */
  trains: Record<string, LiveTrains>;
  /** GTFS stop id → the last realtime bus times fetched (only for stops of cards that have realtime on). */
  busLive: Record<string, { at: number; trips: BusLiveDeparture[]; /** Route → how late its last tracked bus here was. */ delays?: Record<string, Recent> }>;
  /** What the realtime feed is doing, for the card's settings: null until it has been tried. */
  busLiveStatus: { ok: boolean; message: string; at: number } | null;
  /** GTFS stop id → its extract (loaded from disk). */
  buses: Record<string, StopTimetable | null>;
  /** Timetable download: idle, or what it's doing. */
  timetable: { busy: boolean; error: string | null; hasData: boolean; syncedAt: number; bytes: number; /** The last "check for updates": when, and whether it found a newer timetable. */ checkedAt?: number; updated?: boolean };
  /** Station ("Claremont Stn") → its platforms' GTFS stop ids, once the timetable can say (their extracts load into `buses`). */
  railStops: Record<string, string[]>;
  /** Transperth's service alerts for the whole network (null until fetched). */
  alerts: { at: number; items: ServiceAlert[]; error: string | null } | null;
  /** Card id → travel time from Google Maps. */
  travel: Record<string, { at: number; seconds: number | null; estimated?: boolean; error: string | null; key: string }>;
}

export const useCommuteStore = create<CommuteState>()(() => ({
  trains: {},
  busLive: {},
  busLiveStatus: null,
  buses: {},
  timetable: { busy: false, error: null, hasData: false, syncedAt: 0, bytes: 0 },
  railStops: {},
  alerts: null,
  travel: {},
}));

export const trainKey = (stop: TrainStop) => `${stop.line}|${stop.station}`;

/** Trains are polled no faster than this. */
/** With nothing running overnight and no timetable to say when it starts again, no faster than this. */
const NIGHT_POLL_MS = 15 * 60_000;
/** Polling picks up again this long before the timetable's first train. */
const RESUME_LEAD_MS = 10 * 60_000;
/** The timetable is checked for a new version this often. */
const TIMETABLE_MAX_AGE_MS = 7 * 86_400_000;
/** Travel time is asked again after this. */
const TRAVEL_MAX_AGE_MS = 20 * 60_000;

/**
 * How often a stop's live times are asked for, by how long until its next train or bus: the closer it
 * is, the more a delay or cancellation matters, so the faster.
 */
export function pollIntervalMs(untilNextMs: number | null, kind: 'train' | 'bus', watching = true): number {
  const { boost, rest } = usePollingStore.getState();
  const base = trainPollMs();
  // The timetable says when the next one is due: a long wait is mostly rested through (it's still checked now and then,
  // in case it's been cancelled or something earlier has appeared). Applies wherever the card is.
  if (rest && untilNextMs != null) {
    if (untilNextMs > 30 * 60_000) return Math.max(base, REST_LONG_MS);
    if (untilNextMs > 15 * 60_000) return Math.max(base, REST_MEDIUM_MS);
  }
  if (!watching || !boost || untilNextMs == null || untilNextMs < 0) return base;
  if (kind === 'train') {
    // A train is checked at a few milestones on its way in - what matters is when it gets here and how late - not followed:
    // once it's moving it keeps moving. Due a check once a milestone has passed with none since; never over 3 minutes between.
    const minutes = untilNextMs / 60_000;
    const passed = TRAIN_CHECKS_MIN.filter((m) => m >= minutes).pop();
    if (passed === undefined) return base;
    return Math.min(Math.max(base, 3 * 60_000), Math.max(15_000, passed * 60_000 - untilNextMs));
  }
  // A bus can be held up anywhere, so it's followed more closely as it nears.
  if (untilNextMs > 5 * 60_000) return base;
  return untilNextMs > 2 * 60_000 ? Math.max(25_000, Math.round(base * (2 / 3))) : Math.max(20_000, Math.round(base / 2));
}

/** Whatever the pace, no more than this many requests to Transperth in any minute (trains and buses together); the nearest-due stops are asked first. */
const sentAt: number[] = [];
function takeRequest(): boolean {
  const now = Date.now();
  while (sentAt.length && now - sentAt[0] > 60_000) sentAt.shift();
  if (sentAt.length >= POLL_MODES[usePollingStore.getState().mode].perMinute) return false;
  sentAt.push(now);
  return true;
}

const inFlight = new Set<string>();
/** Rate-limited (HTTP 429): no asking again for this station until then, and each repeat waits longer. */
const BACKOFF_START_MS = 5 * 60_000;
const BACKOFF_MAX_MS = 30 * 60_000;
/**
 * One for the whole train feed: Transperth limits by network, so a 429 for one station stops asking for all of
 * them. Kept on the phone, so closing and reopening the app doesn't walk straight back into a block.
 */
const GATE_KEY = 'canopy.trainGate.v1';
const trainGate = (() => {
  try {
    const saved = JSON.parse((mmkvStorage.getItem(GATE_KEY) as string | null) ?? '{}') as { until?: number; wait?: number };
    return { until: Number(saved.until) || 0, wait: Number(saved.wait) || 0 };
  } catch {
    return { until: 0, wait: 0 };
  }
})();
const saveGate = () => {
  try {
    mmkvStorage.setItem(GATE_KEY, JSON.stringify(trainGate));
  } catch {
    // Kept for this session only.
  }
};

/** Milliseconds until trains may be asked about again after Transperth said it was busy (0: not held off). */
export const trainBackoffLeft = () => Math.max(0, trainGate.until - Date.now());

/** Live departures for a train stop, unless fetched in the last `maxAgeMs`. */
export async function refreshTrains(stop: TrainStop, maxAgeMs = trainPollMs() - 2000): Promise<void> {
  if (!usePollingStore.getState().liveTrains) return;
  // Out of walking distance: nothing is asked (only a refresh by hand - maxAgeMs 0 - goes through).
  if (maxAgeMs > 0 && !isNearStop(stop, useCommuteStore.getState().buses)) return;
  const key = trainKey(stop);
  const current = useCommuteStore.getState().trains[key];
  // Lines close overnight: with an empty board late at night, hold off until the timetable's first train is
  // near (or, with no timetable to say, only ask every 15 minutes). An explicit refresh - maxAgeMs of 0 - still goes through.
  if (maxAgeMs > 0 && current && !current.error && current.departures.length === 0 && isLateNight(Date.now())) {
    const resume = nextScheduledTrain(stop, useCommuteStore.getState(), Date.now());
    if (resume != null ? Date.now() < resume - RESUME_LEAD_MS : Date.now() - current.at < NIGHT_POLL_MS) return;
  }
  if (inFlight.has(key) || (current && Date.now() - current.at < maxAgeMs)) return;
  if (Date.now() < trainGate.until) {
    // Held off, and nothing yet to show: say so (so the card can fall back to the timetable) instead of waiting forever.
    if (!current) setTrains(key, { at: Date.now(), okAt: 0, departures: [], error: `Transperth is limiting requests - trying again in ${Math.ceil(trainBackoffLeft() / 60_000)} min` });
    return;
  }
  if (!takeRequest() && maxAgeMs > 0) return;
  inFlight.add(key);
  try {
    // A refresh asked for by hand (maxAgeMs 0) is logged as manual; the rest are the polling.
    const departures = await tagged({ invocation: maxAgeMs === 0 ? 'manual' : 'polled' }, () => fetchTrainDepartures(stop.line, stop.station));
    if (trainGate.wait !== 0 || trainGate.until !== 0) {
      trainGate.wait = 0;
      trainGate.until = 0;
      saveGate();
    }
    const now = Date.now();
    // Held against the timetable (if there is one): how late the tracked trains are is learned and carried forward.
    let lastDelay = current?.lastDelay ?? null;
    const seen = observedDelays(departures, timetableTrains(stop, useCommuteStore.getState(), now));
    if (seen.length > 0) {
      lastDelay = { sec: seen[0].sec, at: now };
      // Learned once per train, once it is close (the lateness a few minutes out is the one that sticks), and only for trains going the stop's way.
      for (const s of seen) {
        if (s.time - now > LEARN_WITHIN_MS || (stop.towards && !servesJourney(stop.line, stop.station, s.destination, stop.towards))) continue;
        recordDelay(trainBucket(stop, now), s.sec, now, `${stop.line}|${stop.station}|${s.planned}`);
      }
    }
    setTrains(key, { at: now, okAt: now, departures, error: null, lastDelay, manual: maxAgeMs === 0 });
  } catch (e) {
    let message = e instanceof Error ? e.message : 'Couldn’t reach Transperth';
    if (e instanceof TransperthError && e.status === 429) {
      const wait = Math.min(BACKOFF_MAX_MS, Math.max(e.retryAfterMs ?? 0, trainGate.wait ? trainGate.wait * 2 : BACKOFF_START_MS));
      trainGate.wait = wait;
      trainGate.until = Date.now() + wait;
      saveGate();
      message = `Transperth is limiting requests - trying again in ${Math.ceil(wait / 60_000)} min`;
    }
    setTrains(key, { at: Date.now(), okAt: current?.okAt ?? 0, departures: current?.departures ?? [], error: message, lastDelay: current?.lastDelay ?? null });
  } finally {
    inFlight.delete(key);
  }
}

function setTrains(key: string, value: LiveTrains) {
  useCommuteStore.setState((state) => ({ trains: { ...state.trains, [key]: value } }));
}

// ------------------------------------------------------------------ realtime buses (experimental)

/** Realtime times older than this aren't shown: the card goes back to the timetable. */
const BUS_LIVE_FRESH_MS = BUS_LIVE_POLL_MS * 3;

/**
 * One backoff for the whole feed (it's one server and one token). 401/403: 5 min, doubling. 429, 5xx or
 * anything else: the poll rate doubled each time (40 s, 80 s, ...), never less than Retry-After.
 */
const busLiveGate = { until: 0, wait: 0, kind: '' as '' | 'auth' | 'other', warned: false };

function resetBusLiveGate() {
  busLiveGate.until = 0;
  busLiveGate.wait = 0;
  busLiveGate.kind = '';
  busLiveGate.warned = false;
}

/** Whether the realtime feed is switched on for this card - polling only happens then. */
export function busRealtimeOn(data: CommuteData): boolean {
  return BUS_LIVE_SOURCE_ENABLED && data.busRealtime === true;
}

/** Minutes before a train is due at which Leaf checks Transperth again (descending). */
const TRAIN_CHECKS_MIN = [20, 12, 8, 5, 3, 1.5];

/** Between trains: with the next one over 30 minutes off, a check this often; over 15, this often. */
const REST_LONG_MS = 5 * 60_000;
const REST_MEDIUM_MS = 3 * 60_000;

/** A board refreshed by hand for a stop you're not near keeps showing this long, then it's the timetable again (nothing keeps it up to date). */
const HAND_REFRESH_MS = 5 * 60_000;

/** A hand-triggered refresh is allowed this often (for the whole app), apart from the automatic polling and its budget. */
const MANUAL_GAP_MS = 60_000;
let lastManual = 0;

/**
 * The refresh button: asks Transperth again now for these stops (trains, and buses when realtime is on).
 * Only once a minute; sooner, it says how long to wait. Returns whether it went ahead.
 */
export function manualRefresh(stops: CommuteStop[], realtime: boolean): boolean {
  if (!usePollingStore.getState().liveTrains && stops.some((s) => s.kind === 'train')) {
    toast('Live trains are switched off in this card’s settings (Transperth)');
    return false;
  }
  const held = trainBackoffLeft();
  if (held > 0 && stops.every((s) => s.kind === 'train' || !realtime)) {
    toast(`Transperth is limiting requests - back in ${Math.ceil(held / 60_000)} min`);
    return false;
  }
  const wait = lastManual + MANUAL_GAP_MS - Date.now();
  if (wait > 0) {
    toast(`Just refreshed - again in ${Math.ceil(wait / 1000)}s`);
    return false;
  }
  lastManual = Date.now();
  for (const stop of stops) {
    if (stop.kind === 'train') void refreshTrains(stop, 0);
    else if (realtime) void refreshBusLive(stop, 0);
  }
  return true;
}

/** A train is only learned from once it is this close: the lateness seen far out changes before it arrives. */
const LEARN_WITHIN_MS = 10 * 60_000;

/** The delay history bucket for a train stop: line, station and, when the stop follows one way, that direction. */
const trainBucket = (stop: TrainStop, now: number) => delayBucket(`${stop.line}|${stop.station}${stop.towards ? `|${stop.towards}` : ''}`, now);

/** Per route: how late the soonest tracked bus is against the timetable (learned too, for "usually runs late"). */
function busDelays(stop: BusStop, trips: BusLiveDeparture[], table: StopTimetable, now: number): Record<string, Recent> {
  const planned = nextBusDepartures(table, now - 30 * 60_000, 80, null);
  const found: Record<string, Recent> = {};
  for (const trip of [...trips].sort((a, b) => a.time - b.time)) {
    if (!trip.live || found[trip.route]) continue;
    let best: BusDeparture | null = null;
    for (const p of planned) if (p.route === trip.route && (!best || Math.abs(p.time - trip.time) < Math.abs(best.time - trip.time))) best = p;
    if (!best || Math.abs(best.time - trip.time) > 20 * 60_000) continue;
    const sec = Math.round((trip.time - best.time) / 1000);
    found[trip.route] = { sec, at: now };
    if (trip.time - now <= LEARN_WITHIN_MS) recordDelay(delayBucket(`bus|${stop.stopId}|${trip.route}`, now), sec, now, `bus|${stop.stopId}|${trip.route}|${best.time}`);
  }
  return found;
}

/** A bus time not tracked, shifted by the lateness of the route's last tracked bus (or how late it usually runs). */
function carriedBy(stop: BusStop, route: string, time: number, now: number, recent: Recent | undefined): { time: number; learned: boolean } {
  const { ms, learned } = carry(now, time, recent ?? null, typicalDelay(delayBucket(`bus|${stop.stopId}|${route}`, now), now));
  return { time: time + ms, learned };
}

const carried = (stop: BusStop, route: string, time: number, now: number, recent: Recent | undefined) => carriedBy(stop, route, time, now, recent).time;

/** Realtime times for a bus stop, unless fetched in the last ~18 s or the feed is backing off. Falls back to the timetable by itself. */
export async function refreshBusLive(stop: BusStop, maxAgeMs = BUS_LIVE_POLL_MS - 2000): Promise<void> {
  if (!BUS_LIVE_SOURCE_ENABLED || !stop.code) return;
  if (maxAgeMs > 0 && !isNearStop(stop, useCommuteStore.getState().buses)) return;
  const key = `live:${stop.stopId}`;
  const current = useCommuteStore.getState().busLive[stop.stopId];
  if (inFlight.has(key) || Date.now() < busLiveGate.until || (current && Date.now() - current.at < maxAgeMs)) return;
  if (!takeRequest() && maxAgeMs > 0) return;
  inFlight.add(key);
  try {
    const trips = await tagged({ invocation: maxAgeMs === 0 ? 'manual' : 'polled' }, () => fetchBusDepartures(stop.code));
    resetBusLiveGate();
    const now = Date.now();
    const table = useCommuteStore.getState().buses[stop.stopId];
    // How late the tracked buses are against the timetable, per route: carried to the ones not tracked yet.
    const delays = { ...current?.delays, ...(table ? busDelays(stop, trips, table, now) : {}) };
    useCommuteStore.setState((s) => ({
      busLive: { ...s.busLive, [stop.stopId]: { at: now, trips, delays } },
      busLiveStatus: { ok: true, message: 'Connected', at: Date.now() },
    }));
  } catch (e) {
    const status = e instanceof TransperthError ? e.status : 0;
    const kind = status === 401 || status === 403 ? 'auth' : 'other';
    const first = kind === 'auth' ? BUS_LIVE_AUTH_BACKOFF_MS : BUS_LIVE_POLL_MS * 2;
    const doubled = busLiveGate.kind === kind ? busLiveGate.wait * 2 : first;
    const wait = Math.min(BUS_LIVE_MAX_WAIT_MS, Math.max(doubled, e instanceof TransperthError ? (e.retryAfterMs ?? 0) : 0));
    busLiveGate.kind = kind;
    busLiveGate.wait = wait;
    busLiveGate.until = Date.now() + wait;
    // Back to the timetable straight away.
    const reason = e instanceof Error ? e.message : 'unknown error';
    const minutes = wait >= 60_000 ? `${Math.round(wait / 60_000)} min` : `${Math.round(wait / 1000)} s`;
    useCommuteStore.setState((s) => ({
      busLive: Object.fromEntries(Object.entries(s.busLive).filter(([id]) => id !== stop.stopId)),
      busLiveStatus: { ok: false, message: `Failed: ${reason} - showing the timetable, trying again in ${minutes}`, at: Date.now() },
    }));
    if (!busLiveGate.warned) {
      busLiveGate.warned = true;
      toast(`Realtime bus times failed (${e instanceof Error ? e.message : 'unknown error'}) - showing the timetable.`);
    }
  } finally {
    inFlight.delete(key);
  }
}

/** The card's realtime switch. Turning it on says what it is; off drops what was fetched, so the timetable shows at once. */
export function setBusRealtime(cardId: string, on: boolean): void {
  const store = useRootStore.getState();
  const card = store.cards.find((c) => c.id === cardId);
  if (!card || !BUS_LIVE_SOURCE_ENABLED) return;
  store.updateCardData(cardId, { busRealtime: on });
  if (on) {
    resetBusLiveGate();
    useCommuteStore.setState({ busLiveStatus: null });
    toast('Realtime bus times come from an unofficial Transperth feed. It isn’t supported, can change or stop working without notice, and the card falls back to the timetable if it fails.', true);
  } else {
    const ids = new Set(((card.data as CommuteData).stops ?? []).flatMap((s) => (s.kind === 'bus' ? [s.stopId] : [])));
    useCommuteStore.setState((s) => ({ busLive: Object.fromEntries(Object.entries(s.busLive).filter(([id]) => !ids.has(id))) }));
  }
}

/** Loads bus extracts into the cache (from disk; no network). */
export async function loadBusStops(stopIds: string[]): Promise<void> {
  const missing = stopIds.filter((id) => !(id in useCommuteStore.getState().buses) || !useCommuteStore.getState().buses[id]);
  if (missing.length === 0) return;
  const loaded = await Promise.all(missing.map(async (id) => [id, await getStopTimetable(id)] as const));
  useCommuteStore.setState((state) => ({ buses: { ...state.buses, ...Object.fromEntries(loaded) } }));
}

/** Service alerts change slowly: asked after no faster than this. */
const ALERTS_MAX_AGE_MS = 15 * 60_000;

/** Transperth's service alerts, unless fetched in the last 15 minutes. */
export async function refreshAlerts(): Promise<void> {
  const current = useCommuteStore.getState().alerts;
  if (inFlight.has('alerts') || (current && Date.now() - current.at < ALERTS_MAX_AGE_MS)) return;
  inFlight.add('alerts');
  try {
    useCommuteStore.setState({ alerts: { at: Date.now(), items: await tagged({ invocation: 'polled' }, () => fetchServiceAlerts()), error: null } });
  } catch (e) {
    // Keep what was there; try again on the next tick.
    useCommuteStore.setState({ alerts: { at: Date.now(), items: current?.items ?? [], error: e instanceof Error ? e.message : 'Couldn’t reach Transperth' } });
  } finally {
    inFlight.delete('alerts');
  }
}

/** The alerts that concern any of these stops, each once, the most recently posted first. */
export function alertsForStops(stops: CommuteStop[], state: Pick<CommuteState, 'alerts' | 'buses'>, now: number): ServiceAlert[] {
  if (!state.alerts) return [];
  const found = new Map<string, ServiceAlert>();
  for (const stop of stops) {
    const routes = stop.kind === 'bus' ? (stop.routes?.length ? stop.routes : (state.buses[stop.stopId]?.routes ?? [])) : [];
    const hits = stop.kind === 'train' ? alertsFor(state.alerts.items, { line: stop.line }, now) : alertsFor(state.alerts.items, { routes }, now);
    for (const alert of hits) found.set(alert.url, alert);
  }
  return [...found.values()].sort((a, b) => b.posted - a.posted || (a.from ?? 0) - (b.from ?? 0));
}

/** Every stop the cards follow that the timetable holds: bus stops, and the platforms of train stations (for the first train of the day). */
async function followedStopIds(): Promise<{ ids: string[]; unresolved: boolean; trains: boolean }> {
  const ids = new Set<string>();
  const stations = new Set<string>();
  for (const card of useRootStore.getState().cards) {
    if (card.type !== 'commute' || card.deactivated) continue;
    for (const stop of (card.data as CommuteData).stops ?? []) {
      if (stop.kind === 'bus') ids.add(stop.stopId);
      else stations.add(stop.station);
    }
    // The stop alert's get-off stations: their way-in paths are what say when a train gets there.
    const data = card.data as CommuteData;
    for (const target of [data, ...(data.groups ?? [])].map((d) => d.alertTarget ?? (d.alertStation ? ({ kind: 'train', line: '', station: d.alertStation } as const) : null))) {
      if (target?.kind === 'train') stations.add(target.station);
      else if (target?.kind === 'bus') ids.add(target.stopId);
    }
  }
  let unresolved = false;
  for (const station of stations) {
    let platforms = useCommuteStore.getState().railStops[station];
    if (!platforms) {
      const found = await findRailStops([station]);
      if (found.length === 0) {
        unresolved = true;
        continue;
      }
      platforms = found;
      useCommuteStore.setState((s) => ({ railStops: { ...s.railStops, [station]: found } }));
    }
    platforms.forEach((id) => ids.add(id));
  }
  return { ids: [...ids], unresolved, trains: stations.size > 0 };
}

/** The timetable's index of train platforms is built on a sync; one installed before that existed is given a single pass to build it. */
let railIndexTried = false;

/**
 * Keeps the downloaded timetable current for the bus stops Commute cards
 * follow: downloads it the first time, re-checks weekly (only fetched again
 * if Transperth changed it), and extracts any stop not done yet. `force`
 * re-downloads.
 */
export async function ensureTimetable(force = false, check = false): Promise<void> {
  const state = useCommuteStore.getState().timetable;
  if (state.busy) return;
  try {
    let { ids: stopIds, unresolved, trains } = await followedStopIds();
    const status = await getTimetableStatus();
    useCommuteStore.setState((s) => ({ timetable: { ...s.timetable, hasData: status.hasData, syncedAt: status.syncedAt, bytes: status.bytes } }));
    // A downloaded timetable that predates the train platform index: one sync builds it (no new download if the feed is unchanged).
    const needsRail = unresolved && status.hasData && !railIndexTried;
    if (needsRail) railIndexTried = true;
    // No stops yet: just report - the first download waits for "Download".
    // (A card with train stations downloads it too: it's what the trains fall back to when Transperth's live board can't be had.)
    if (!force && stopIds.length === 0 && !status.stops.length && !needsRail && !(trains && !status.hasData)) return;
    // `check`: asked for by hand - ask Transperth now (it only sends the file again if it changed), however recent the last check.
    const stale = check || !status.hasData || Date.now() - status.syncedAt > TIMETABLE_MAX_AGE_MS;
    const missing = stopIds.some((id) => !status.stops.includes(id));
    const dropped = status.stops.some((id) => !stopIds.includes(id));
    if (!force && !stale && !missing && !dropped && !needsRail) {
      await loadBusStops(stopIds);
      return;
    }
    useCommuteStore.setState((s) => ({ timetable: { ...s.timetable, busy: true, error: null } }));
    const syncStart = Date.now();
    const done = await syncTimetable(stopIds, force);
    // The download happens in native code, outside `fetch`: noted here.
    recordRequest({
      url: 'https://www.transperth.wa.gov.au/TimetablePDFs/GoogleTransit/Production/google_transit.zip',
      startedAt: syncStart,
      durationMs: Date.now() - syncStart,
      status: done.hasData ? 200 : null,
      tag: { invocation: force || check ? 'manual' : 'polled' },
      description: 'The official timetable download (native; a 304 means it hadn’t changed).',
    });
    // The train platforms can be found now (if they couldn't be): sync their extracts too.
    if (unresolved && done.hasData) {
      const again = await followedStopIds();
      if (again.ids.length !== stopIds.length) {
        stopIds = again.ids;
        unresolved = again.unresolved;
        await syncTimetable(stopIds, false);
      }
    }
    // Fresh extracts: drop what's cached so they reload.
    useCommuteStore.setState((s) => ({
      buses: Object.fromEntries(Object.entries(s.buses).filter(([id]) => !stopIds.includes(id))),
      timetable: {
        busy: false,
        error: null,
        hasData: done.hasData,
        syncedAt: done.syncedAt,
        bytes: done.bytes,
        ...(check ? { checkedAt: Date.now(), updated: done.feedModified !== status.feedModified } : {}),
      },
    }));
    await loadBusStops(stopIds);
  } catch (e) {
    useCommuteStore.setState((s) => ({
      timetable: { ...s.timetable, busy: false, error: e instanceof Error ? e.message : 'Couldn’t download the timetable' },
    }));
  }
}

/** Reads what's downloaded (size included) without downloading anything. */
export async function refreshTimetableStatus(): Promise<void> {
  try {
    const status = await getTimetableStatus();
    useCommuteStore.setState((s) => ({
      timetable: { ...s.timetable, hasData: status.hasData, syncedAt: status.syncedAt, bytes: status.bytes },
    }));
  } catch {}
}

/** Deletes the downloaded timetable and every bus extract; Commute cards show no bus times until it's downloaded again. */
export async function clearDownloadedTimetable(): Promise<void> {
  try {
    const status = await clearTimetable();
    useCommuteStore.setState((s) => ({
      buses: {},
      timetable: { busy: false, error: null, hasData: status.hasData, syncedAt: status.syncedAt, bytes: status.bytes },
    }));
  } catch {}
}

/** Travel time for a card's leave alert (routed with a key, else estimated), unless worked out recently for the same trip. */
export async function refreshTravel(cardId: string, apiKey: string | null, alert: LeaveAlert, to: TravelTarget): Promise<void> {
  const key = `${alert.from}|${to.address}|${alert.mode}`;
  const current = useCommuteStore.getState().travel[cardId];
  if (current && current.key === key && Date.now() - current.at < TRAVEL_MAX_AGE_MS) return;
  if (inFlight.has(`travel:${cardId}`)) return;
  inFlight.add(`travel:${cardId}`);
  try {
    const { seconds, estimated } = await travelTime(apiKey, alert.from, to, alert.mode);
    setTravel(cardId, { at: Date.now(), seconds, estimated, error: null, key });
  } catch (e) {
    setTravel(cardId, { at: Date.now(), seconds: current?.key === key ? current.seconds : null, error: e instanceof Error ? e.message : 'Couldn’t work out the travel time', key });
  } finally {
    inFlight.delete(`travel:${cardId}`);
  }
}

function setTravel(cardId: string, value: CommuteState['travel'][string]) {
  useCommuteStore.setState((state) => ({ travel: { ...state.travel, [cardId]: value } }));
}

/** Where to route to for a stop. */
export function stopTarget(stop: CommuteStop): TravelTarget {
  return stop.kind === 'train'
    ? { address: `${stationLabel(stop.station)} Station, Perth WA` }
    : { address: `Bus stop ${stop.code}, ${stop.name}, Perth WA`, busStop: { stopId: stop.stopId, code: stop.code } };
}

// ------------------------------------------------------------------ what's coming

/** The next departures for a stop from what's cached, soonest first (gone and cancelled ones last). */
export function upcomingFor(
  stop: CommuteStop,
  state: Pick<CommuteState, 'trains' | 'buses'> & Partial<Pick<CommuteState, 'busLive' | 'railStops'>>,
  now: number,
  count: number,
): Upcoming[] {
  if (stop.kind === 'train') {
    const { departures, timetable } = trainBoard(stop, state, now);
    return departures
      .filter((d) => d.time >= now - 30_000)
      .filter((d) => !stop.towards || servesJourney(stop.line, stop.station, d.destination, stop.towards))
      .slice(0, count)
      .map((d) => ({ key: `t${d.tripId}-${d.time}`, kind: 'train', time: d.time, destination: d.destination, route: '', train: d, timetable }));
  }
  const table = state.buses[stop.stopId];
  const tracked = BUS_LIVE_SOURCE_ENABLED ? state.busLive?.[stop.stopId] : undefined;
  // Realtime when fresh (else the timetable alone - a stale or failed feed never shows).
  if (tracked && now - tracked.at < BUS_LIVE_FRESH_MS) {
    const only = stop.routes?.length ? new Set(stop.routes) : null;
    const real = tracked.trips.filter((t) => t.time >= now - 30_000 && (!only || only.has(t.route))).slice(0, count);
    const last = real.length ? real[real.length - 1].time : now - 30_000;
    // A short list is topped up from the timetable, after the last realtime one.
    const rest = real.length < count && table ? nextBusDepartures(table, last + 1, count - real.length, stop.routes) : [];
    return [
      ...real.map((t): Upcoming => {
        // Not tracked: the timetable's time, shifted by what the route's tracked buses are doing.
        const { time, learned } = t.live ? { time: t.time, learned: false } : carriedBy(stop, t.route, t.time, now, tracked.delays?.[t.route]);
        return { key: `b${t.route}-${t.time}`, kind: 'bus', time, learned, destination: t.headsign, route: t.route, train: null, live: t.live, scheduled: t.scheduled, position: t.position, positionAt: tracked.at };
      }),
      ...rest.map((d): Upcoming => ({ key: `b${d.route}-${d.time}`, kind: 'bus', ...carriedBy(stop, d.route, d.time, now, tracked.delays?.[d.route]), destination: d.headsign, route: d.route, train: null, scheduled: d.time })),
    ].sort((a, b) => a.time - b.time);
  }
  if (!table) return [];
  return nextBusDepartures(table, now - 30_000, count, stop.routes).map((d: BusDeparture) => ({
    key: `b${d.route}-${d.time}`,
    kind: 'bus',
    time: d.time,
    destination: d.headsign,
    route: d.route,
    train: null,
    scheduled: d.time,
  }));
}

/** Live data this old, with the last try having failed, is dropped for the timetable. */
const LIVE_FALLBACK_AFTER_MS = 2 * 60_000;

/** The timetable's trains at a station on a line, soonest first (both directions), shaped like live departures. */
export function timetableTrains(stop: TrainStop, state: Pick<CommuteState, 'buses'> & Partial<Pick<CommuteState, 'railStops'>>, now: number, count = 12, lookBackMs = 30_000): TrainDeparture[] {
  const word = stop.line.replace(/ Line$/, '').toLowerCase();
  const found: TrainDeparture[] = [];
  for (const id of state.railStops?.[stop.station] ?? []) {
    const table = state.buses[id];
    if (!table) continue;
    const routes = table.routes.filter((r) => r.toLowerCase().includes(word));
    for (const d of nextBusDepartures(table, now - lookBackMs, count, routes.length ? routes : null)) {
      found.push({ tripId: 0, line: stop.line, destination: d.headsign, platform: '', time: d.time, live: false, status: '', cancelled: false, cars: null, pattern: '' });
    }
  }
  return found.sort((a, b) => a.time - b.time).slice(0, count);
}

/** How long after leaving a station a train or bus still shows on the map (running on from it). */
const LEFT_WINDOW_MS = 8 * 60_000;

/**
 * Trains that have already left this station, for the map: the timetable's (a train past its station isn't on
 * Transperth's board any more), shifted by the lateness last seen. Empty without a downloaded timetable.
 */
export function trainsLeft(stop: TrainStop, state: Pick<CommuteState, 'trains' | 'buses'> & Partial<Pick<CommuteState, 'railStops'>>, now: number): TrainDeparture[] {
  const planned = timetableTrains(stop, state, now, 16, LEFT_WINDOW_MS);
  if (planned.length === 0) return [];
  const live = state.trains[trainKey(stop)];
  const shifted = plannedBoard(planned, { now, recent: live?.lastDelay ?? null, typical: typicalDelay(delayBucket(`${stop.line}|${stop.station}`, now), now) });
  return shifted.filter((d) => d.time < now && d.time >= now - LEFT_WINDOW_MS);
}

/** Buses that have already left this stop (timetable), for the map. */
export function busesLeft(stop: BusStop, state: Pick<CommuteState, 'buses'> & Partial<Pick<CommuteState, 'busLive'>>, now: number): Upcoming[] {
  const table = state.buses[stop.stopId];
  if (!table) return [];
  const delays = state.busLive?.[stop.stopId]?.delays;
  return nextBusDepartures(table, now - LEFT_WINDOW_MS, 30, stop.routes)
    .map((d) => ({ d, time: carried(stop, d.route, d.time, now, delays?.[d.route]) }))
    .filter(({ time }) => time < now && time >= now - LEFT_WINDOW_MS)
    .map(({ d, time }): Upcoming => ({ key: `bl${d.route}-${d.time}`, kind: 'bus', time, destination: d.headsign, route: d.route, train: null }));
}

/**
 * What a train stop shows: Transperth's live board, or - when it couldn't be reached (offline, or it's
 * limiting us) and what we last had is over two minutes old - the downloaded timetable, if there is one.
 */
export function trainBoard(
  stop: TrainStop,
  state: Pick<CommuteState, 'trains' | 'buses'> & Partial<Pick<CommuteState, 'railStops'>>,
  now: number,
): { departures: TrainDeparture[]; timetable: boolean } {
  const live = state.trains[trainKey(stop)];
  const planned = timetableTrains(stop, state, now, 14);
  const context = {
    now,
    recent: live?.lastDelay ?? null,
    typical: typicalDelay(delayBucket(`${stop.line}|${stop.station}`, now), now),
  };
  // Switched off in settings: the timetable alone (the live board is never asked for).
  // Also when you're not within walking distance: nothing is asked for it, so the timetable is all there is.
  const refreshedByHand = !!live?.manual && now - live.okAt < HAND_REFRESH_MS;
  const off = !usePollingStore.getState().liveTrains || (!isNearStop(stop, state.buses) && !refreshedByHand);
  const unavailable = off || (!!live?.error && now - live.okAt > LIVE_FALLBACK_AFTER_MS);
  if (unavailable && planned.length > 0) return { departures: plannedBoard(planned, context), timetable: true };
  if (!live) return { departures: [], timetable: false };
  // Live and (if the timetable's downloaded) mixed with it: exact seconds, lateness carried on, the list continued.
  const healthy = !live.error && now - live.okAt < 90_000;
  return { departures: blendBoard(live.departures, planned, { ...context, healthy }), timetable: false };
}

/**
 * When the next train leaves a station according to the timetable (epoch ms) - for a line that's
 * finished for the night. Null when the timetable hasn't been downloaded or doesn't cover it.
 */
export function nextScheduledTrain(stop: TrainStop, state: Pick<CommuteState, 'buses' | 'railStops'>, now: number): number | null {
  const word = stop.line.replace(/ Line$/, '').toLowerCase();
  let best: number | null = null;
  for (const id of state.railStops[stop.station] ?? []) {
    const table = state.buses[id];
    if (!table) continue;
    const routes = table.routes.filter((r) => r.toLowerCase().includes(word));
    const next = nextBusDepartures(table, now, 1, routes.length ? routes : null)[0];
    if (next && (best === null || next.time < best)) best = next.time;
  }
  return best;
}

/**
 * Why a line's board might be empty, from Transperth's service alerts: the current one for the line that
 * sounds like a closure or disruption (works, replacement buses, suspended...), else null. A platform or
 * timetable change doesn't empty a board, so those don't count.
 */
export function lineDisruption(stop: TrainStop, alerts: CommuteState['alerts'], now: number): ServiceAlert | null {
  if (!alerts) return null;
  const hits = alertsFor(alerts.items, { line: stop.line }, now).filter((a) => !/platform|timetable change/i.test(a.title));
  return hits.find((a) => /closure|closed|replac|suspend|shut|works|disrupt|cancel/i.test(a.title)) ?? hits[0] ?? null;
}

/** "07:40" → minutes after midnight; null when unreadable. */
export function parseHm(value: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!m || +m[1] > 23 || +m[2] > 59) return null;
  return +m[1] * 60 + +m[2];
}

/** Whether the leave alert's window is open at `now` (phone's local time). */
export function leaveWindowOpen(alert: LeaveAlert, now: number): boolean {
  const date = new Date(now);
  const weekday = (date.getDay() + 6) % 7;
  if (alert.days[weekday] !== '1') return false;
  const start = parseHm(alert.start);
  const end = parseHm(alert.end);
  if (start == null || end == null) return false;
  const minutes = date.getHours() * 60 + date.getMinutes();
  return start <= end ? minutes >= start && minutes < end : minutes >= start || minutes < end;
}

// A short note when a route's usual lateness has just been learned (3 trips seen), if it's enough to move a time on screen.
onLearned(({ bucket, avg }) => {
  if (Math.abs(avg) < 60) return;
  const { route, time } = describeBucket(bucket);
  toast(`Learned: ${route} usually runs ~${Math.round(Math.abs(avg) / 60)} min ${avg > 0 ? 'late' : 'early'} · ${time}`, true);
});
