/**
 * How long it takes to get to your stop, for the leave alert: leave by =
 * departure − this − a buffer.
 *
 * With a free OpenRouteService key: a real route along streets and paths. Without one, or when it
 * can't be reached: an estimate from the straight-line distance (a little padded for corners) at a
 * typical speed. Addresses are turned into places by OpenRouteService's search, or OpenStreetMap's
 * Nominatim when there's no key; each is looked up once and remembered.
 */
import { searchStops } from '@/native/transit';

export type TravelMode = 'WALK' | 'DRIVE' | 'BICYCLE';

export const TRAVEL_MODES: { key: TravelMode; label: string }[] = [
  { key: 'WALK', label: 'Walk' },
  { key: 'DRIVE', label: 'Drive' },
  { key: 'BICYCLE', label: 'Cycle' },
];

/** A stop to get to: its address for searching, and its GTFS id when it's a bus stop (known exactly then). */
export interface TravelTarget {
  address: string;
  busStop?: { stopId: string; code: string };
}

export interface Travel {
  seconds: number;
  /** Worked out from distance, not routed. */
  estimated: boolean;
}

interface LatLon {
  lat: number;
  lon: number;
}

const ORS = 'https://api.openrouteservice.org';
const TIMEOUT_MS = 15_000;
/** Perth: results near it win when a name is ambiguous. */
const PERTH: LatLon = { lat: -31.95, lon: 115.86 };
const PROFILE: Record<TravelMode, string> = { WALK: 'foot-walking', BICYCLE: 'cycling-regular', DRIVE: 'driving-car' };
/** Metres per second for the estimate. */
const SPEED: Record<TravelMode, number> = { WALK: 1.35, BICYCLE: 4.2, DRIVE: 9 };
/** Streets aren't straight lines. */
const DETOUR = 1.3;

/** Seconds from `from` to `target`, leaving now. Routed with a key when it works, otherwise estimated. Throws when a place can't be found. */
export async function travelTime(orsKey: string | null, from: string, target: TravelTarget, savedMode: TravelMode): Promise<Travel> {
  // Alerts saved with the old "Transit" mode (Google's) become a walk to the stop.
  const mode: TravelMode = savedMode in PROFILE ? savedMode : 'WALK';
  const [start, end] = await Promise.all([geocode(orsKey, from), stopPlace(orsKey, target)]);
  if (orsKey) {
    try {
      const seconds = await routeSeconds(orsKey, start, end, mode);
      return { seconds, estimated: false };
    } catch {
      // Out of allowance, offline to ORS, no route: fall through to the estimate.
    }
  }
  return { seconds: Math.round((distanceM(start, end) * DETOUR) / SPEED[mode]), estimated: true };
}

async function stopPlace(orsKey: string | null, target: TravelTarget): Promise<LatLon> {
  if (target.busStop) {
    // The downloaded timetable knows where the stop is.
    const hits = await searchStops(target.busStop.code, 10);
    const hit = hits.find((h) => h.id === target.busStop?.stopId);
    if (hit) return { lat: hit.lat, lon: hit.lon };
  }
  return geocode(orsKey, target.address);
}

async function routeSeconds(key: string, from: LatLon, to: LatLon, mode: TravelMode): Promise<number> {
  const url = `${ORS}/v2/directions/${PROFILE[mode]}?api_key=${encodeURIComponent(key)}&start=${from.lon},${from.lat}&end=${to.lon},${to.lat}`;
  const body = await getJson<{ features?: { properties?: { summary?: { duration?: number } } }[] }>(url);
  const seconds = body.features?.[0]?.properties?.summary?.duration;
  if (typeof seconds !== 'number' || !Number.isFinite(seconds)) throw new Error('No route found');
  return Math.round(seconds);
}

const places = new Map<string, LatLon>();

async function geocode(orsKey: string | null, text: string): Promise<LatLon> {
  const query = text.trim();
  const cached = places.get(query.toLowerCase());
  if (cached) return cached;
  let found: LatLon | null = null;
  if (orsKey) {
    const url =
      `${ORS}/geocode/search?api_key=${encodeURIComponent(orsKey)}&text=${encodeURIComponent(query)}&size=1&boundary.country=AU` +
      `&focus.point.lon=${PERTH.lon}&focus.point.lat=${PERTH.lat}`;
    const body = await getJson<{ features?: { geometry?: { coordinates?: [number, number] } }[] }>(url).catch(() => null);
    const c = body?.features?.[0]?.geometry?.coordinates;
    if (c) found = { lon: c[0], lat: c[1] };
  }
  if (!found) {
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=au&q=${encodeURIComponent(query)}`;
    const body = await getJson<{ lat: string; lon: string }[]>(url);
    if (body[0]) found = { lat: Number(body[0].lat), lon: Number(body[0].lon) };
  }
  if (!found || !Number.isFinite(found.lat) || !Number.isFinite(found.lon)) throw new Error(`Couldn’t find “${query}” on the map`);
  places.set(query.toLowerCase(), found);
  return found;
}

async function getJson<T>(url: string): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(url, { headers: { Accept: 'application/json', 'User-Agent': 'Canopy-Launcher' }, signal: controller.signal });
    if (!response.ok) throw new Error(`Map service: HTTP ${response.status}`);
    return (await response.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

/** Metres between two places (haversine). */
function distanceM(a: LatLon, b: LatLon): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}
