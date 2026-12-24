/**
 * The Traffic card's state and its refreshing. Settings and the last results
 * live in the card's data (so they survive restarts and set its stamp);
 * what's in flight and the last error are per session.
 *
 * With a destination it's a route card: the drive now (each of your ways
 * there), travel time if you leave later, and the weather along it. Without
 * one it shows traffic near you, from your location.
 */

import * as Location from 'expo-location';
import { create } from 'zustand';

import { currentFix } from '@/location/locationStore';
import { serviceKey, useServiceKey } from '@/data/connectionsStore';
import { useRootStore, type RootCard } from '@/data/rootStore';
import {
  fetchIncidents,
  fetchOutlook,
  fetchRoute,
  type Incident,
  type Outlook,
  type RouteNow,
  type Spot,
  type TrafficSource,
} from '@/root/widgets/traffic/api';
import { boxAround, distanceM, pointAlong, type LatLon } from '@/root/widgets/traffic/geo';
import { areaName } from '@/root/widgets/traffic/places';
import { fetchRoadWeather, type RoadWeather } from '@/root/widgets/traffic/roadWeather';

/** One way there: straight to the destination, or by some places on the way. */
export interface Way {
  id: string;
  via: Spot[];
}

export type MapMode = 'background' | 'top' | 'off';

export interface Drive extends RouteNow {
  wayId: string;
}

export interface TrafficData {
  name?: string;
  /** Start; none means wherever you are. */
  from?: Spot | null;
  /** Destination; none means traffic near you. */
  to?: Spot | null;
  ways?: Way[];
  /** The way the graph and best time follow; none means the quickest right now. */
  pick?: string | null;
  mapMode?: MapMode;
  /** How far ahead the graph looks, in hours. */
  aheadHours?: number;
  /** With both keys (Settings → Connections), which one to use. */
  prefer?: 'tomtom' | 'google';

  here?: { at: LatLon; fetchedAt: number } | null;
  drives?: Drive[] | null;
  outlook?: (Outlook & { wayId: string }) | null;
  incidents?: { fetchedAt: number; center: LatLon; list: Incident[] } | null;
  weather?: RoadWeather | null;
}

const DEFAULT_WAYS: Way[] = [{ id: 'direct', via: [] }];
export const MAX_WAYS = 3;
export const MAX_VIA = 3;
export const NEARBY_RADIUS_M = 4000;
/** Graph steps. */
const STEP_MIN = 20;

const HERE_MS = 5 * 60_000;
const DRIVES_MS = 5 * 60_000;
const INCIDENTS_MS = 5 * 60_000;
const WEATHER_MS = 30 * 60_000;
/** TomTom's free tier is generous; Google bills each lookup, so the graph refreshes less often. */
const OUTLOOK_MS: Record<TrafficSource, number> = { tomtom: 20 * 60_000, google: 45 * 60_000, osm: Infinity };
/** Your location moving further than this re-routes a drive from "where you are". */
const MOVED_M = 400;

/** Patch that drops results, after a setting they depend on changes. */
export const CLEARED: Partial<TrafficData> = { drives: null, outlook: null, incidents: null, weather: null };

/** Patch that marks every result out of date, so each is fetched again on the next refresh. */
function staled(data: TrafficData): Partial<TrafficData> {
  return {
    drives: data.drives?.map((d) => ({ ...d, fetchedAt: 0 })) ?? null,
    outlook: data.outlook ? { ...data.outlook, fetchedAt: 0 } : null,
    incidents: data.incidents ? { ...data.incidents, fetchedAt: 0 } : null,
    weather: data.weather ? { ...data.weather, fetchedAt: 0 } : null,
  };
}

export const waysOf =(data: TrafficData): Way[] => (data.ways?.length ? data.ways : DEFAULT_WAYS);

/** The keys Traffic uses, from Settings → Connections (shared with every card). */
export interface TrafficKeys {
  tomtom: string | null;
  google: string | null;
}

export const trafficKeys = (): TrafficKeys => ({ tomtom: serviceKey('tomtom'), google: serviceKey('google-maps') });

export function useTrafficKeys(): TrafficKeys {
  return { tomtom: useServiceKey('tomtom'), google: useServiceKey('google-maps') };
}

export function sourceOf(data: TrafficData, keys: TrafficKeys): TrafficSource {
  if (data.prefer === 'google' && keys.google) return 'google';
  if (keys.tomtom) return 'tomtom';
  if (keys.google) return 'google';
  return 'osm';
}

export const keyFor = (keys: TrafficKeys, source: TrafficSource) => (source === 'tomtom' ? keys.tomtom : source === 'google' ? keys.google : '') ?? '';

export function needsLocation(data: TrafficData): boolean {
  return !data.to || !data.from;
}

export const spotAt = (spot: Spot): LatLon => [spot.lat, spot.lon];

/** Where the drive starts: the set start, else where you are. */
export function origin(data: TrafficData): LatLon | null {
  return data.from ? spotAt(data.from) : (data.here?.at ?? null);
}

/** The way the graph follows: the one you picked, else the quickest now. */
export function pickedWay(data: TrafficData): Way {
  const ways = waysOf(data);
  const picked = ways.find((w) => w.id === data.pick);
  if (picked) return picked;
  const quickest = [...(data.drives ?? [])].sort((a, b) => a.seconds - b.seconds)[0];
  return ways.find((w) => w.id === quickest?.wayId) ?? ways[0];
}

export function wayLabel(way: Way, drive?: Drive | null): string {
  if (way.via.length) return `via ${way.via.map((v) => v.name).join(', ')}`;
  return drive?.via ?? 'Fastest way';
}

/** The departure times the graph asks about: now, then every STEP_MIN minutes. */
function outlookTimes(data: TrafficData, now: number): number[] {
  const hours = data.aheadHours ?? 3;
  const step = STEP_MIN * 60_000;
  // On the :00 / :20 / :40, skipping one that's only a moment after now.
  let first = Math.ceil(now / step) * step;
  if (first - now < 5 * 60_000) first += step;
  return [now, ...Array.from({ length: (hours * 60) / STEP_MIN }, (_, i) => first + i * step)];
}

/** The best time to leave: the earliest time within a minute of the quickest drive. */
export function bestTime(outlook: Outlook, now: number): { index: number; at: number; seconds: number; saves: number } | null {
  const points = outlook.points;
  if (points.length === 0) return null;
  const quickest = Math.min(...points.map((p) => p.seconds));
  const index = points.findIndex((p) => p.seconds <= quickest + 60);
  return { index, at: Math.max(points[index].at, now), seconds: points[index].seconds, saves: points[0].seconds - points[index].seconds };
}

// ------------------------------------------------------------------ refreshing

/** Per-session: what's loading and what went wrong, per card. */
export const useTrafficStatus = create<{ busy: Record<string, boolean>; error: Record<string, string | null>; location: Location.PermissionStatus | null }>(() => ({
  busy: {},
  error: {},
  location: null,
}));

const inflight = new Map<string, Promise<void>>();
/** Which part each card's error came from. */
const errorFrom = new Map<string, string>();

function setError(cardId: string, error: string | null) {
  useTrafficStatus.setState((s) => ({ error: { ...s.error, [cardId]: error } }));
}

function dataOf(cardId: string): TrafficData | null {
  const card = useRootStore.getState().cards.find((c) => c.id === cardId);
  return card?.type === 'traffic' ? (card.data as TrafficData) : null;
}

const save = (cardId: string, patch: Partial<TrafficData>) => useRootStore.getState().updateCardData(cardId, patch);

/** The error shown is the drive's (or what's near you) and still stands: the weather arriving doesn't mean that's fixed. */
function mainErrorStands(cardId: string): boolean {
  const from = errorFrom.get(cardId);
  const data = dataOf(cardId);
  return (from === 'drives' && !!data?.to) || (from === 'incidents' && !!data && !data.to && !!trafficKeys().tomtom);
}

/** Runs `job` once at a time per card + part; asking again while it's running waits for that one. */
function once(cardId: string, part: string, job: () => Promise<void>): Promise<void> {
  const k = `${cardId}:${part}`;
  const running = inflight.get(k);
  if (running) return running;
  const run = runPart(cardId, part, k, job);
  inflight.set(k, run);
  return run;
}

async function runPart(cardId: string, part: string, k: string, job: () => Promise<void>) {
  useTrafficStatus.setState((s) => ({ busy: { ...s.busy, [cardId]: true } }));
  try {
    await job();
    if (errorFrom.get(cardId) === part || !mainErrorStands(cardId)) {
      errorFrom.delete(cardId);
      setError(cardId, null);
    }
  } catch (e) {
    errorFrom.set(cardId, part);
    setError(cardId, (e as Error).message || 'Couldn’t get traffic');
  } finally {
    inflight.delete(k);
    const still = [...inflight.keys()].some((x) => x.startsWith(`${cardId}:`));
    useTrafficStatus.setState((s) => ({ busy: { ...s.busy, [cardId]: still } }));
  }
}

export async function checkLocationPermission(): Promise<Location.PermissionStatus> {
  const { status } = await Location.getForegroundPermissionsAsync();
  useTrafficStatus.setState({ location: status });
  return status;
}

/** Asks for location (from a tap on the card), then refreshes. */
export async function askForLocation(cardId: string): Promise<void> {
  const { status } = await Location.requestForegroundPermissionsAsync();
  useTrafficStatus.setState({ location: status });
  if (status === 'granted') void refreshTraffic(cardId);
}

async function locate(): Promise<LatLon> {
  const fix = await currentFix({ maxAgeMs: HERE_MS, accuracyM: 500 });
  if (!fix) throw new Error('Couldn’t find where you are');
  return [fix.lat, fix.lon];
}

/**
 * Brings whatever the card shows up to date - each part only when it's gone
 * stale. Called every minute while the card is on screen. `drivesOnly` stops after the drive times (what At a Glance needs for
 * its traffic alert), leaving the graph and weather to the card.
 */
export async function refreshTraffic(cardId: string, drivesOnly = false): Promise<void> {
  let data = dataOf(cardId);
  if (!data) return;
  const now = Date.now();

  if (needsLocation(data)) {
    const status = useTrafficStatus.getState().location ?? (await checkLocationPermission());
    if (status !== 'granted') return;
    if (!data.here || now - data.here.fetchedAt > HERE_MS) {
      await once(cardId, 'here', async () => {
        const at = await locate();
        // As it is now: its route may have been changed while finding you.
        const card = dataOf(cardId);
        const moved = card?.here ? distanceM(card.here.at, at) : Infinity;
        // Moved far enough that the drive (or what's near) is somewhere else: refetch, keeping what's shown till then.
        save(cardId, { here: { at, fetchedAt: Date.now() }, ...(moved > MOVED_M && card ? staled(card) : {}) });
      });
      data = dataOf(cardId);
      if (!data) return;
    }
  }

  const keys = trafficKeys();
  const source = sourceOf(data, keys);
  const key = keyFor(keys, source);
  // The route can be changed in the card's settings while an answer is on its way: one for the old route isn't kept.
  const asked = data;
  const same = () => {
    const card = dataOf(cardId);
    return !!card && card.to === asked.to && card.from === asked.from && card.ways === asked.ways && card.prefer === asked.prefer;
  };

  if (!data.to) {
    // Near you: incidents (TomTom only) and the weather here.
    const here = data.here?.at;
    if (!here) return;
    const tomtom = keys.tomtom;
    if (tomtom && (!data.incidents || now - data.incidents.fetchedAt > INCIDENTS_MS)) {
      void once(cardId, 'incidents', async () => {
        const list = await fetchIncidents(tomtom, boxAround(here, NEARBY_RADIUS_M));
        if (same()) save(cardId, { incidents: { fetchedAt: Date.now(), center: here, list } });
      });
    }
    if (!data.weather || now - data.weather.fetchedAt > WEATHER_MS) {
      void once(cardId, 'weather', async () => {
        const name = (await areaName(here).catch(() => null)) ?? 'Here';
        const weather = await fetchRoadWeather([{ label: name, at: here }], (data?.aheadHours ?? 3) + 2);
        if (same()) save(cardId, { weather });
      });
    }
    return;
  }

  const start = origin(data);
  if (!start) return;
  const end = spotAt(data.to);
  const ways = waysOf(data);
  const stopsFor = (way: Way): LatLon[] => [start, ...way.via.map(spotAt), end];

  if (!data.drives || data.drives.length !== ways.length || data.drives.some((d) => d.source !== source) || now - Math.min(...data.drives.map((d) => d.fetchedAt)) > DRIVES_MS) {
    await once(cardId, 'drives', async () => {
      const drives: Drive[] = [];
      for (const way of ways) drives.push({ ...(await fetchRoute(source, key, stopsFor(way))), wayId: way.id });
      if (same()) save(cardId, { drives });
    });
    if (dataOf(cardId) && !same()) return refreshTraffic(cardId, drivesOnly);
    data = dataOf(cardId);
    if (!data?.to) return;
    // Waited on a look that was for the route before this one: whoever started it is asking again, and carries on from there.
    if (!data.drives && errorFrom.get(cardId) !== 'drives') return;
  }
  if (drivesOnly) return;

  const way = pickedWay(data);
  if (source !== 'osm' && (!data.outlook || data.outlook.wayId !== way.id || now - data.outlook.fetchedAt > OUTLOOK_MS[source])) {
    void once(cardId, 'outlook', async () => {
      const outlook = await fetchOutlook(source, key, stopsFor(way), outlookTimes(data!, Date.now()));
      if (same() && dataOf(cardId)?.aheadHours === asked.aheadHours) save(cardId, { outlook: { ...outlook, wayId: way.id } });
    });
  }

  if (!data.weather || now - data.weather.fetchedAt > WEATHER_MS) {
    const drive = data.drives?.find((d) => d.wayId === way.id);
    const line = drive?.runs.flatMap((r) => r.pts) ?? [];
    const fromName = data.from?.name ?? 'Here';
    const toName = data.to.name;
    void once(cardId, 'weather', async () => {
      // The start, two places on the way (named by their suburb), and the end.
      const mids = line.length > 1 ? [pointAlong(line, 1 / 3), pointAlong(line, 2 / 3)] : [];
      const midNames = await Promise.all(mids.map((p) => areaName(p).catch(() => null)));
      const places = [
        { label: fromName, at: start },
        ...mids.map((at, i) => ({ label: midNames[i] ?? 'On the way', at })),
        { label: toName, at: end },
      ];
      const weather = await fetchRoadWeather(places, (dataOf(cardId)?.aheadHours ?? 3) + 2);
      if (same()) save(cardId, { weather });
    });
  }
}

/** The card's own title: "Home → Work", or "Nearby traffic". */
export function trafficTitle(card: RootCard): string {
  const data = card.data as TrafficData;
  const named = data.name?.trim();
  if (named) return named;
  if (!data.to) return 'Nearby traffic';
  return `${data.from?.name ?? 'Here'} → ${data.to.name}`;
}
