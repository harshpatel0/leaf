import { create } from 'zustand';

import { useRootStore } from '@/data/rootStore';
import { useUiStore } from '@/data/uiStore';
import { getStopTimetable, getTimetableStatus, syncTimetable, type StopTimetable } from '@/native/transit';
import { nextBusDepartures, type BusDeparture } from '@/root/widgets/commute/buses';
import { fetchTrainDepartures, servesJourney, stationLabel, TransperthError, type TrainDeparture } from '@/root/widgets/commute/trains';
import { travelSeconds, type TravelMode } from '@/root/widgets/commute/travel';

// ------------------------------------------------------------------ card data

export interface TrainStop {
  kind: 'train';
  id: string;
  line: string;
  /** As the line table names it: "Claremont Stn". */
  station: string;
  /** Only trains that take you this way (a station on the line); null: every train. */
  towards?: string | null;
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
}

export type CommuteStop = TrainStop | BusStop;

export interface LeaveAlert {
  enabled: boolean;
  /** Which of the card's stops you're heading for. */
  stopId: string;
  /** Where you leave from - an address or place Google Maps understands. */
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

export interface CommuteData {
  /** What you've called this journey ("Work", "Uni"); empty: named after its first stop. */
  name?: string;
  stops?: CommuteStop[];
  /** The train stop the map watches (a TrainStop id); null / missing: the first train stop. */
  watch?: string | null;
  /** Show the wireframe map when expanded. Default on. */
  map?: boolean;
  leave?: LeaveAlert | null;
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
 * The live button: start (or stop) following a train stop as a live
 * notification. Starting turns on live notifications for the card - and in
 * Settings, if they were off - since that's what the button is for.
 */
export function toggleTracking(cardId: string, stopId: string): boolean {
  const store = useRootStore.getState();
  const card = store.cards.find((c) => c.id === cardId);
  if (!card) return false;
  const now = Date.now();
  const on = !isTracking(card.data as CommuteData, stopId, now);
  store.updateCardData(cardId, on ? { track: { stopId, until: now + TRACK_MS }, liveNotify: true } : { track: null });
  if (on && !useUiStore.getState().ownLiveUpdates) useUiStore.getState().setOwnLiveUpdates(true);
  // Fresh times now, so the notification's right from the start.
  const stop = (card.data as CommuteData).stops?.find((s) => s.id === stopId);
  if (on && stop?.kind === 'train') void refreshTrains(stop, 0);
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
}

// ------------------------------------------------------------------ shared cache

interface LiveTrains {
  at: number;
  departures: TrainDeparture[];
  error: string | null;
}

interface CommuteState {
  /** `line|station` → last live fetch. */
  trains: Record<string, LiveTrains>;
  /** GTFS stop id → its extract (loaded from disk). */
  buses: Record<string, StopTimetable | null>;
  /** Timetable download: idle, or what it's doing. */
  timetable: { busy: boolean; error: string | null; hasData: boolean; syncedAt: number };
  /** Card id → travel time from Google Maps. */
  travel: Record<string, { at: number; seconds: number | null; error: string | null; key: string }>;
}

export const useCommuteStore = create<CommuteState>()(() => ({
  trains: {},
  buses: {},
  timetable: { busy: false, error: null, hasData: false, syncedAt: 0 },
  travel: {},
}));

export const trainKey = (stop: TrainStop) => `${stop.line}|${stop.station}`;

/** Trains are polled no faster than this. */
export const TRAIN_POLL_MS = 30_000;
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

/** Loads bus extracts into the cache (from disk; no network). */
export async function loadBusStops(stopIds: string[]): Promise<void> {
  const missing = stopIds.filter((id) => !(id in useCommuteStore.getState().buses) || !useCommuteStore.getState().buses[id]);
  if (missing.length === 0) return;
  const loaded = await Promise.all(missing.map(async (id) => [id, await getStopTimetable(id)] as const));
  useCommuteStore.setState((state) => ({ buses: { ...state.buses, ...Object.fromEntries(loaded) } }));
}

/** Every bus stop any Commute card follows (extracts for anything else are dropped). */
function followedBusStops(): string[] {
  const ids = new Set<string>();
  for (const card of useRootStore.getState().cards) {
    if (card.type !== 'commute') continue;
    for (const stop of (card.data as CommuteData).stops ?? []) if (stop.kind === 'bus') ids.add(stop.stopId);
  }
  return [...ids];
}

/**
 * Keeps the downloaded timetable current for the bus stops Commute cards
 * follow: downloads it the first time, re-checks weekly (only fetched again
 * if Transperth changed it), and extracts any stop not done yet. `force`
 * re-downloads.
 */
export async function ensureTimetable(force = false): Promise<void> {
  const state = useCommuteStore.getState().timetable;
  if (state.busy) return;
  const stopIds = followedBusStops();
  try {
    const status = await getTimetableStatus();
    useCommuteStore.setState((s) => ({ timetable: { ...s.timetable, hasData: status.hasData, syncedAt: status.syncedAt } }));
    // No bus stops yet: just report - the first download waits for "Download".
    if (!force && stopIds.length === 0 && !status.stops.length) return;
    const stale = !status.hasData || Date.now() - status.syncedAt > TIMETABLE_MAX_AGE_MS;
    const missing = stopIds.some((id) => !status.stops.includes(id));
    const dropped = status.stops.some((id) => !stopIds.includes(id));
    if (!force && !stale && !missing && !dropped) {
      await loadBusStops(stopIds);
      return;
    }
    useCommuteStore.setState((s) => ({ timetable: { ...s.timetable, busy: true, error: null } }));
    const done = await syncTimetable(stopIds, force);
    // Fresh extracts: drop what's cached so they reload.
    useCommuteStore.setState((s) => ({
      buses: Object.fromEntries(Object.entries(s.buses).filter(([id]) => !stopIds.includes(id))),
      timetable: { busy: false, error: null, hasData: done.hasData, syncedAt: done.syncedAt },
    }));
    await loadBusStops(stopIds);
  } catch (e) {
    useCommuteStore.setState((s) => ({
      timetable: { ...s.timetable, busy: false, error: e instanceof Error ? e.message : 'Couldn’t download the timetable' },
    }));
  }
}

/** Travel time for a card's leave alert, from Google Maps, unless asked recently for the same trip. */
export async function refreshTravel(cardId: string, apiKey: string, alert: LeaveAlert, to: string): Promise<void> {
  const key = `${alert.from}|${to}|${alert.mode}`;
  const current = useCommuteStore.getState().travel[cardId];
  if (current && current.key === key && Date.now() - current.at < TRAVEL_MAX_AGE_MS) return;
  if (inFlight.has(`travel:${cardId}`)) return;
  inFlight.add(`travel:${cardId}`);
  try {
    const seconds = await travelSeconds(apiKey, alert.from, to, alert.mode);
    setTravel(cardId, { at: Date.now(), seconds, error: null, key });
  } catch (e) {
    setTravel(cardId, { at: Date.now(), seconds: current?.key === key ? current.seconds : null, error: e instanceof Error ? e.message : 'Google Maps didn’t answer', key });
  } finally {
    inFlight.delete(`travel:${cardId}`);
  }
}

function setTravel(cardId: string, value: CommuteState['travel'][string]) {
  useCommuteStore.setState((state) => ({ travel: { ...state.travel, [cardId]: value } }));
}

/** Where Google Maps should route to for a stop. */
export function stopAddress(stop: CommuteStop): string {
  return stop.kind === 'train' ? `${stationLabel(stop.station)} Station, Perth WA` : `Bus stop ${stop.code}, ${stop.name}, Perth WA`;
}

// ------------------------------------------------------------------ what's coming

/** The next departures for a stop from what's cached, soonest first (gone and cancelled ones last). */
export function upcomingFor(stop: CommuteStop, state: Pick<CommuteState, 'trains' | 'buses'>, now: number, count: number): Upcoming[] {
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
