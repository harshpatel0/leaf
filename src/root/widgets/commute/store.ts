import { create } from 'zustand';

import { useRootStore } from '@/data/rootStore';
import { useUiStore } from '@/data/uiStore';
import { clearTimetable, findRailStops, getStopTimetable, getTimetableStatus, syncTimetable, type StopTimetable } from '@/native/transit';
import { alertsFor, fetchServiceAlerts, type ServiceAlert } from '@/root/widgets/commute/alerts';
import { nextBusDepartures, type BusDeparture } from '@/root/widgets/commute/buses';
import {
  BUS_LIVE_AUTH_BACKOFF_MS,
  BUS_LIVE_MAX_WAIT_MS,
  BUS_LIVE_POLL_MS,
  BUS_LIVE_SOURCE_ENABLED,
  fetchBusDepartures,
  type BusLiveDeparture,
} from '@/root/widgets/commute/busLive';
import { fetchTrainDepartures, isLateNight, servesJourney, stationLabel, TransperthError, type TrainDeparture } from '@/root/widgets/commute/trains';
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
}

/** The zoom steps a stop's map can be set to. */
export const MAP_ZOOMS = [0.5, 0.75, 1, 1.5, 2, 3, 4];

export type CommuteStop = TrainStop | BusStop;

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
  /** The stop the pinned card shows (tap it to move along); missing: the one being tracked, else the first. */
  pin?: string | null;
  /** How the maps are laid out when the card is open. Default carousel. */
  mapLayout?: MapLayout;
  /** What you've called this journey ("Work", "Uni"); empty: named after its first stop. */
  name?: string;
  stops?: CommuteStop[];
  /** The train stop the map watches (a TrainStop id); null / missing: the first train stop. */
  watch?: string | null;
  /** Show the wireframe map when expanded. Default on. */
  map?: boolean;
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

export const stopTitle = (stop: CommuteStop) => (stop.kind === 'train' ? stationLabel(stop.station) : stop.name);

/** A journey's title: its name, else its first stop ("Claremont → Perth"), else "Commute". */
export function journeyTitle(data: CommuteData): string {
  if (data.name?.trim()) return data.name.trim();
  const first = data.stops?.[0];
  if (!first) return 'Commute';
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
}

// ------------------------------------------------------------------ shared cache

interface LiveTrains {
  at: number;
  departures: TrainDeparture[];
  error: string | null;
}

export interface CommuteState {
  /** `line|station` → last live fetch. */
  trains: Record<string, LiveTrains>;
  /** GTFS stop id → the last realtime bus times fetched (only for stops of cards that have realtime on). */
  busLive: Record<string, { at: number; trips: BusLiveDeparture[] }>;
  /** What the realtime feed is doing, for the card's settings: null until it has been tried. */
  busLiveStatus: { ok: boolean; message: string; at: number } | null;
  /** GTFS stop id → its extract (loaded from disk). */
  buses: Record<string, StopTimetable | null>;
  /** Timetable download: idle, or what it's doing. */
  timetable: { busy: boolean; error: string | null; hasData: boolean; syncedAt: number; bytes: number };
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
export const TRAIN_POLL_MS = 30_000;
/** With nothing running overnight and no timetable to say when it starts again, no faster than this. */
const NIGHT_POLL_MS = 15 * 60_000;
/** Polling picks up again this long before the timetable's first train. */
const RESUME_LEAD_MS = 10 * 60_000;
/** The timetable is checked for a new version this often. */
const TIMETABLE_MAX_AGE_MS = 7 * 86_400_000;
/** Travel time is asked again after this. */
const TRAVEL_MAX_AGE_MS = 20 * 60_000;

const inFlight = new Set<string>();
/** Rate-limited (HTTP 429): no asking again for this station until then, and each repeat waits longer. */
const BACKOFF_START_MS = 60_000;
const BACKOFF_MAX_MS = 10 * 60_000;
const backoff = new Map<string, { until: number; wait: number }>();

/** Live departures for a train stop, unless fetched in the last `maxAgeMs`. */
export async function refreshTrains(stop: TrainStop, maxAgeMs = TRAIN_POLL_MS - 2000): Promise<void> {
  const key = trainKey(stop);
  const current = useCommuteStore.getState().trains[key];
  // Lines close overnight: with an empty board late at night, hold off until the timetable's first train is
  // near (or, with no timetable to say, only ask every 15 minutes). An explicit refresh - maxAgeMs of 0 - still goes through.
  if (maxAgeMs > 0 && current && !current.error && current.departures.length === 0 && isLateNight(Date.now())) {
    const resume = nextScheduledTrain(stop, useCommuteStore.getState(), Date.now());
    if (resume != null ? Date.now() < resume - RESUME_LEAD_MS : Date.now() - current.at < NIGHT_POLL_MS) return;
  }
  if (inFlight.has(key) || (current && Date.now() - current.at < maxAgeMs)) return;
  if (Date.now() < (backoff.get(key)?.until ?? 0)) return;
  inFlight.add(key);
  try {
    const departures = await fetchTrainDepartures(stop.line, stop.station);
    backoff.delete(key);
    setTrains(key, { at: Date.now(), departures, error: null });
  } catch (e) {
    let message = e instanceof Error ? e.message : 'Couldn’t reach Transperth';
    if (e instanceof TransperthError && e.status === 429) {
      const wait = Math.min(BACKOFF_MAX_MS, Math.max(e.retryAfterMs ?? 0, (backoff.get(key)?.wait ?? BACKOFF_START_MS / 2) * 2));
      backoff.set(key, { until: Date.now() + wait, wait });
      message = `Transperth is busy - trying again in ${Math.ceil(wait / 60_000)} min`;
    }
    setTrains(key, { at: Date.now(), departures: current?.departures ?? [], error: message });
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

/** Realtime times for a bus stop, unless fetched in the last ~18 s or the feed is backing off. Falls back to the timetable by itself. */
export async function refreshBusLive(stop: BusStop, maxAgeMs = BUS_LIVE_POLL_MS - 2000): Promise<void> {
  if (!BUS_LIVE_SOURCE_ENABLED || !stop.code) return;
  const key = `live:${stop.stopId}`;
  const current = useCommuteStore.getState().busLive[stop.stopId];
  if (inFlight.has(key) || Date.now() < busLiveGate.until || (current && Date.now() - current.at < maxAgeMs)) return;
  inFlight.add(key);
  try {
    const trips = await fetchBusDepartures(stop.code);
    resetBusLiveGate();
    useCommuteStore.setState((s) => ({
      busLive: { ...s.busLive, [stop.stopId]: { at: Date.now(), trips } },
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
    useCommuteStore.setState({ alerts: { at: Date.now(), items: await fetchServiceAlerts(), error: null } });
  } catch (e) {
    // Keep what was there; try again on the next tick.
    useCommuteStore.setState({ alerts: { at: Date.now(), items: current?.items ?? [], error: e instanceof Error ? e.message : 'Couldn’t reach Transperth' } });
  } finally {
    inFlight.delete('alerts');
  }
}

/** The alerts that concern any of these stops, each once, earliest start first (so ones under way lead). */
export function alertsForStops(stops: CommuteStop[], state: Pick<CommuteState, 'alerts' | 'buses'>, now: number): ServiceAlert[] {
  if (!state.alerts) return [];
  const found = new Map<string, ServiceAlert>();
  for (const stop of stops) {
    const routes = stop.kind === 'bus' ? (stop.routes?.length ? stop.routes : (state.buses[stop.stopId]?.routes ?? [])) : [];
    const hits = stop.kind === 'train' ? alertsFor(state.alerts.items, { line: stop.line }, now) : alertsFor(state.alerts.items, { routes }, now);
    for (const alert of hits) found.set(alert.url, alert);
  }
  return [...found.values()].sort((a, b) => (a.from ?? 0) - (b.from ?? 0));
}

/** Every stop the cards follow that the timetable holds: bus stops, and the platforms of train stations (for the first train of the day). */
async function followedStopIds(): Promise<{ ids: string[]; unresolved: boolean }> {
  const ids = new Set<string>();
  const stations = new Set<string>();
  for (const card of useRootStore.getState().cards) {
    if (card.type !== 'commute' || card.deactivated) continue;
    for (const stop of (card.data as CommuteData).stops ?? []) {
      if (stop.kind === 'bus') ids.add(stop.stopId);
      else stations.add(stop.station);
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
  return { ids: [...ids], unresolved };
}

/** The timetable's index of train platforms is built on a sync; one installed before that existed is given a single pass to build it. */
let railIndexTried = false;

/**
 * Keeps the downloaded timetable current for the bus stops Commute cards
 * follow: downloads it the first time, re-checks weekly (only fetched again
 * if Transperth changed it), and extracts any stop not done yet. `force`
 * re-downloads.
 */
export async function ensureTimetable(force = false): Promise<void> {
  const state = useCommuteStore.getState().timetable;
  if (state.busy) return;
  try {
    let { ids: stopIds, unresolved } = await followedStopIds();
    const status = await getTimetableStatus();
    useCommuteStore.setState((s) => ({ timetable: { ...s.timetable, hasData: status.hasData, syncedAt: status.syncedAt, bytes: status.bytes } }));
    // A downloaded timetable that predates the train platform index: one sync builds it (no new download if the feed is unchanged).
    const needsRail = unresolved && status.hasData && !railIndexTried;
    if (needsRail) railIndexTried = true;
    // No stops yet: just report - the first download waits for "Download".
    if (!force && stopIds.length === 0 && !status.stops.length && !needsRail) return;
    const stale = !status.hasData || Date.now() - status.syncedAt > TIMETABLE_MAX_AGE_MS;
    const missing = stopIds.some((id) => !status.stops.includes(id));
    const dropped = status.stops.some((id) => !stopIds.includes(id));
    if (!force && !stale && !missing && !dropped && !needsRail) {
      await loadBusStops(stopIds);
      return;
    }
    useCommuteStore.setState((s) => ({ timetable: { ...s.timetable, busy: true, error: null } }));
    const done = await syncTimetable(stopIds, force);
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
      timetable: { busy: false, error: null, hasData: done.hasData, syncedAt: done.syncedAt, bytes: done.bytes },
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
  state: Pick<CommuteState, 'trains' | 'buses'> & Partial<Pick<CommuteState, 'busLive'>>,
  now: number,
  count: number,
): Upcoming[] {
  if (stop.kind === 'train') {
    const live = state.trains[trainKey(stop)];
    if (!live) return [];
    return live.departures
      .filter((d) => d.time >= now - 30_000)
      .filter((d) => !stop.towards || servesJourney(stop.line, stop.station, d.destination, stop.towards))
      .slice(0, count)
      .map((d) => ({ key: `t${d.tripId}-${d.time}`, kind: 'train', time: d.time, destination: d.destination, route: '', train: d }));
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
      ...real.map((t): Upcoming => ({ key: `b${t.route}-${t.time}`, kind: 'bus', time: t.time, destination: t.headsign, route: t.route, train: null, live: t.live })),
      ...rest.map((d): Upcoming => ({ key: `b${d.route}-${d.time}`, kind: 'bus', time: d.time, destination: d.headsign, route: d.route, train: null })),
    ];
  }
  if (!table) return [];
  return nextBusDepartures(table, now - 30_000, count, stop.routes).map((d: BusDeparture) => ({
    key: `b${d.route}-${d.time}`,
    kind: 'bus',
    time: d.time,
    destination: d.headsign,
    route: d.route,
    train: null,
  }));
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
