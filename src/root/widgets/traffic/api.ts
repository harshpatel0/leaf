/**
 * Where the Traffic card's data comes from.
 *
 * - Maps: OpenStreetMap's own tiles (keyless).
 * - Places: see places.ts.
 * - Traffic: TomTom (a free key) - live and predicted travel times, where the
 *   jams are, incidents near you, and a traffic layer for the map. Or Google
 *   Maps' Routes API with your own key - travel times and traffic along the
 *   route (Google has nothing for incidents near you).
 * - No key: the route and its usual (traffic-free) drive time from OSRM, on
 *   OpenStreetMap data. No live traffic.
 */

import { decodePolyline, simplify, toRuns, type LatLon, type Level, type Run } from '@/root/widgets/traffic/geo';
import { shortStreet } from '@/root/widgets/traffic/places';

export interface Spot {
  name: string;
  /** The rest of the address, Google-style ("Claremont WA, Australia"). */
  detail?: string;
  lat: number;
  lon: number;
}

export type TrafficSource = 'tomtom' | 'google' | 'osm';

/** The drive right now. */
export interface RouteNow {
  fetchedAt: number;
  source: TrafficSource;
  /** The main roads it takes, when the source says ("via Tonkin Hwy"). */
  via: string | null;
  seconds: number;
  /** The same drive with no traffic, when known. */
  freeSeconds: number | null;
  meters: number;
  runs: Run[];
  /** Hold-ups along the way (TomTom only). */
  jams: Jam[];
}

export interface Jam {
  kind: 'jam' | 'roadworks' | 'closed' | 'other';
  delaySeconds: number;
  speedKmh: number | null;
}

/** Travel time if you leave at each of several times from now. */
export interface Outlook {
  fetchedAt: number;
  points: { at: number; seconds: number; freeSeconds: number | null }[];
}

/** Incidents in a box around you (TomTom only). */
export interface Incident {
  id: string;
  /** TomTom icon category: 1 accident, 6 jam, 7 lane closed, 8 road closed, 9 roadworks… */
  category: number;
  /** 0 unknown, 1 minor, 2 moderate, 3 major, 4 closure. */
  magnitude: number;
  description: string;
  road: string;
  from: string;
  to: string;
  delaySeconds: number;
  lengthM: number;
  line: LatLon[];
}

const TIMEOUT_MS = 15_000;
const USER_AGENT = 'Leaf launcher (Android home screen; traffic card)';

async function getJson<T>(url: string, init: RequestInit = {}): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(url, { ...init, signal: controller.signal });
    const text = await response.text();
    let body: unknown = null;
    try {
      body = JSON.parse(text);
    } catch {
      // TomTom answers key / quota errors in XML.
    }
    if (!response.ok) {
      const b = body as { error?: { message?: string }; detailedError?: { message?: string } } | null;
      const message = b?.error?.message ?? b?.detailedError?.message ?? /<h1>(.*?)<\/h1>|<message>(.*?)<\/message>/i.exec(text)?.slice(1).find(Boolean);
      if (response.status === 403 || response.status === 401) throw new Error(message ? `Key refused: ${message}` : 'Key refused - check it’s right');
      if (response.status === 429) throw new Error('Too many requests today - try again later');
      throw new Error(message ?? `HTTP ${response.status}`);
    }
    return body as T;
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw new Error('Timed out');
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

// ------------------------------------------------------------------ routes

const at = (p: LatLon) => `${p[0].toFixed(6)},${p[1].toFixed(6)}`;

/**
 * The drive now, from whichever source. `stops` is the start, any places to
 * go by (your way there), then the destination.
 */
export async function fetchRoute(source: TrafficSource, key: string, stops: LatLon[]): Promise<RouteNow> {
  if (source === 'tomtom') return tomtomRoute(key, stops);
  if (source === 'google') return googleRoute(key, stops);
  return osrmRoute(stops);
}

/** Travel time for each departure time (TomTom and Google only). */
export async function fetchOutlook(source: TrafficSource, key: string, stops: LatLon[], times: number[]): Promise<Outlook> {
  const points: Outlook['points'] = [];
  // One at a time: TomTom's free tier allows a few requests a second.
  for (const time of times) {
    const leave = Math.max(time, Date.now() + 60_000);
    const { seconds, freeSeconds } = source === 'tomtom' ? await tomtomDuration(key, stops, leave) : await googleDuration(key, stops, leave);
    points.push({ at: time, seconds, freeSeconds });
  }
  return { fetchedAt: Date.now(), points };
}

interface TomTomRoute {
  routes?: {
    summary: { lengthInMeters: number; travelTimeInSeconds: number; noTrafficTravelTimeInSeconds?: number };
    legs: { points?: { latitude: number; longitude: number }[] }[];
    sections?: {
      sectionType: string;
      startPointIndex: number;
      endPointIndex: number;
      simpleCategory?: string;
      magnitudeOfDelay?: number;
      effectiveSpeedInKmh?: number;
      delayInSeconds?: number;
    }[];
  }[];
}

const tomtomUrl = (key: string, stops: LatLon[], extra: string) =>
  `https://api.tomtom.com/routing/1/calculateRoute/${stops.map(at).join(':')}/json?key=${encodeURIComponent(key)}&traffic=true&travelMode=car&routeType=fastest&computeTravelTimeFor=all&${extra}`;

async function tomtomRoute(key: string, stops: LatLon[]): Promise<RouteNow> {
  const json = await getJson<TomTomRoute>(tomtomUrl(key, stops, 'departAt=now&sectionType=traffic'));
  const route = json.routes?.[0];
  if (!route) throw new Error('TomTom found no route');
  const pts: LatLon[] = route.legs.flatMap((leg) => (leg.points ?? []).map((p): LatLon => [p.latitude, p.longitude]));
  const levels: Level[] = pts.map(() => 0);
  const jams: Jam[] = [];
  for (const s of route.sections ?? []) {
    if (s.sectionType !== 'TRAFFIC') continue;
    const m = s.magnitudeOfDelay ?? 0;
    const level: Level = m >= 3 ? 3 : m === 2 ? 2 : 1;
    for (let i = s.startPointIndex; i < s.endPointIndex && i < levels.length; i++) levels[i] = Math.max(levels[i], level) as Level;
    jams.push({
      kind: s.simpleCategory === 'JAM' ? 'jam' : s.simpleCategory === 'ROAD_WORK' ? 'roadworks' : s.simpleCategory === 'ROAD_CLOSURE' ? 'closed' : 'other',
      delaySeconds: s.delayInSeconds ?? 0,
      speedKmh: s.effectiveSpeedInKmh ?? null,
    });
  }
  return {
    fetchedAt: Date.now(),
    source: 'tomtom',
    via: null,
    seconds: route.summary.travelTimeInSeconds,
    freeSeconds: route.summary.noTrafficTravelTimeInSeconds ?? null,
    meters: route.summary.lengthInMeters,
    runs: toRuns(pts, levels),
    jams: jams.sort((a, b) => b.delaySeconds - a.delaySeconds),
  };
}

async function tomtomDuration(key: string, stops: LatLon[], leave: number) {
  // RFC 3339 without milliseconds.
  const when = `${new Date(leave).toISOString().slice(0, 19)}Z`;
  const json = await getJson<TomTomRoute>(tomtomUrl(key, stops, `routeRepresentation=summaryOnly&departAt=${encodeURIComponent(when)}`));
  const summary = json.routes?.[0]?.summary;
  if (!summary) throw new Error('TomTom found no route');
  return { seconds: summary.travelTimeInSeconds, freeSeconds: summary.noTrafficTravelTimeInSeconds ?? null };
}

interface GoogleRoute {
  duration?: string;
  staticDuration?: string;
  distanceMeters?: number;
  description?: string;
  polyline?: { encodedPolyline?: string };
  travelAdvisory?: { speedReadingIntervals?: { startPolylinePointIndex?: number; endPolylinePointIndex?: number; speed?: string }[] };
}

const durationSeconds = (duration?: string) => (duration ? Number.parseInt(duration, 10) : NaN);

async function googleCall(key: string, fields: string, body: Record<string, unknown>): Promise<GoogleRoute> {
  const json = await getJson<{ routes?: GoogleRoute[] }>('https://routes.googleapis.com/directions/v2:computeRoutes', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': fields },
    body: JSON.stringify(body),
  });
  const route = json.routes?.[0];
  if (!route) throw new Error('Google Maps found no route');
  return route;
}

const latLng = ([latitude, longitude]: LatLon) => ({ location: { latLng: { latitude, longitude } } });

const googleStops = (stops: LatLon[]) => ({
  origin: latLng(stops[0]),
  destination: latLng(stops[stops.length - 1]),
  // Places on your way there are driven past, not stopped at.
  intermediates: stops.slice(1, -1).map((p) => ({ ...latLng(p), via: true })),
  travelMode: 'DRIVE',
  routingPreference: 'TRAFFIC_AWARE_OPTIMAL',
});

async function googleRoute(key: string, stops: LatLon[]): Promise<RouteNow> {
  const route = await googleCall(
    key,
    'routes.duration,routes.staticDuration,routes.distanceMeters,routes.description,routes.polyline.encodedPolyline,routes.travelAdvisory.speedReadingIntervals',
    { ...googleStops(stops), extraComputations: ['TRAFFIC_ON_POLYLINE'] },
  );
  const pts = decodePolyline(route.polyline?.encodedPolyline ?? '');
  const levels: Level[] = pts.map(() => 0);
  for (const r of route.travelAdvisory?.speedReadingIntervals ?? []) {
    // A start of 0 is left out of the response (a proto default).
    const level: Level = r.speed === 'TRAFFIC_JAM' ? 3 : r.speed === 'SLOW' ? 2 : 0;
    for (let i = r.startPolylinePointIndex ?? 0; i < (r.endPolylinePointIndex ?? 0) && i < levels.length; i++) levels[i] = level;
  }
  const seconds = durationSeconds(route.duration);
  if (!Number.isFinite(seconds)) throw new Error('Google Maps found no route');
  const free = durationSeconds(route.staticDuration);
  return {
    fetchedAt: Date.now(),
    source: 'google',
    via: route.description ? `via ${route.description}` : null,
    seconds,
    freeSeconds: Number.isFinite(free) ? free : null,
    meters: route.distanceMeters ?? 0,
    runs: toRuns(pts, levels),
    jams: [],
  };
}

async function googleDuration(key: string, stops: LatLon[], leave: number) {
  const route = await googleCall(key, 'routes.duration,routes.staticDuration', { ...googleStops(stops), departureTime: new Date(leave).toISOString() });
  const seconds = durationSeconds(route.duration);
  if (!Number.isFinite(seconds)) throw new Error('Google Maps found no route');
  const free = durationSeconds(route.staticDuration);
  return { seconds, freeSeconds: Number.isFinite(free) ? free : null };
}

/** No key: OSRM's demo server on OpenStreetMap data - the route and its traffic-free time. */
async function osrmRoute(stops: LatLon[]): Promise<RouteNow> {
  const coords = stops.map(([lat, lon]) => `${lon.toFixed(6)},${lat.toFixed(6)}`).join(';');
  const json = await getJson<{
    code: string;
    routes?: { duration: number; distance: number; legs: { summary?: string }[]; geometry: { coordinates: [number, number][] } }[];
  }>(`https://router.project-osrm.org/route/v1/driving/${coords}?overview=full&geometries=geojson&steps=true`, { headers: { 'User-Agent': USER_AGENT } });
  const route = json.routes?.[0];
  if (json.code !== 'Ok' || !route) throw new Error('No route found between those places');
  const pts = route.geometry.coordinates.map(([lon, lat]): LatLon => [lat, lon]);
  // Steps are only asked for so each leg names its main roads: "Guildford Road, Tonkin Highway" → "via Guildford Rd, Tonkin Hwy".
  const roads = [...new Set(route.legs.flatMap((leg) => (leg.summary ?? '').split(', ')).filter(Boolean))].slice(0, 2);
  return {
    fetchedAt: Date.now(),
    source: 'osm',
    via: roads.length ? `via ${roads.map((road) => shortStreet(road)).join(', ')}` : null,
    seconds: route.duration,
    freeSeconds: route.duration,
    meters: route.distance,
    runs: [{ level: 0, pts: simplify(pts) }],
    jams: [],
  };
}

// ------------------------------------------------------------------ incidents near you

/** Incidents in a box [south, west, north, east] (TomTom). */
export async function fetchIncidents(key: string, [south, west, north, east]: [number, number, number, number]): Promise<Incident[]> {
  const fields = '{incidents{type,geometry{type,coordinates},properties{id,iconCategory,magnitudeOfDelay,events{description},from,to,length,delay,roadNumbers}}}';
  const json = await getJson<{
    incidents?: {
      geometry: { type: string; coordinates: unknown };
      properties: {
        id?: string;
        iconCategory?: number;
        magnitudeOfDelay?: number;
        events?: { description?: string }[];
        from?: string;
        to?: string;
        length?: number;
        delay?: number;
        roadNumbers?: string[];
      };
    }[];
  }>(
    `https://api.tomtom.com/traffic/services/5/incidentDetails?key=${encodeURIComponent(key)}&bbox=${west},${south},${east},${north}&fields=${encodeURIComponent(fields)}&language=en-GB&timeValidityFilter=present`,
  );
  return (json.incidents ?? []).map((inc, i) => {
    const p = inc.properties;
    const coords = inc.geometry.type === 'Point' ? [inc.geometry.coordinates as [number, number]] : (inc.geometry.coordinates as [number, number][]);
    return {
      id: p.id ?? String(i),
      category: p.iconCategory ?? 0,
      magnitude: p.magnitudeOfDelay ?? 0,
      description: p.events?.[0]?.description ?? '',
      road: p.roadNumbers?.[0] ?? '',
      from: p.from ?? '',
      to: p.to ?? '',
      delaySeconds: p.delay ?? 0,
      lengthM: p.length ?? 0,
      line: simplify(coords.map(([lon, lat]): LatLon => [lat, lon])),
    };
  });
}

/** TomTom's live traffic layer for the map (relative to free flow). */
export function flowTileUrl(key: string, dark: boolean, z: number, x: number, y: number): string {
  return `https://api.tomtom.com/traffic/map/4/tile/flow/${dark ? 'relative0-dark' : 'relative0'}/${z}/${x}/${y}.png?tileSize=512&key=${encodeURIComponent(key)}`;
}
