/**
 * Routes for the GPS card's navigation, from TomTom (the key Traffic already uses): the ways there with live
 * traffic, each with its turn-by-turn instructions and the posted speed limits along it. Speed cameras come from
 * OpenStreetMap's own camera points, asked of Overpass.
 */

import { serviceKey } from '@/data/connectionsStore';
import { cumulative, type LimitStretch, type NavRoute, type NavStep } from '@/root/widgets/gps/nav/engine';
import { distanceM, simplify, toRuns, type Level, type LatLon } from '@/root/widgets/traffic/geo';

const TIMEOUT_MS = 20_000;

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
      const b = body as { error?: { description?: string }; detailedError?: { message?: string } } | null;
      if (response.status === 403 || response.status === 401) throw new Error('TomTom refused the key - check it in Settings → Connections');
      if (response.status === 429) throw new Error('Too many requests today - try again later');
      throw new Error(b?.detailedError?.message ?? b?.error?.description ?? `HTTP ${response.status}`);
    }
    return body as T;
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw new Error('Timed out');
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

interface TomTomGuidance {
  routeOffsetInMeters: number;
  point: { latitude: number; longitude: number };
  instructionType?: string;
  maneuver?: string;
  street?: string;
  message?: string;
  roundaboutExitNumber?: number;
}

interface TomTomNavRoute {
  summary: { lengthInMeters: number; travelTimeInSeconds: number; noTrafficTravelTimeInSeconds?: number };
  legs: { points?: { latitude: number; longitude: number }[] }[];
  sections?: { sectionType: string; startPointIndex: number; endPointIndex: number; magnitudeOfDelay?: number; maxSpeedLimitInKmh?: number }[];
  guidance?: { instructions?: TomTomGuidance[] };
}

/** Where along the route (point index) a place falls: the nearest of its points at or after `from`. */
function nearestIndex(points: LatLon[], at: LatLon, from: number): number {
  let best = from;
  let bestD = Infinity;
  for (let i = from; i < points.length; i++) {
    const d = distanceM(points[i], at);
    if (d < bestD) {
      bestD = d;
      best = i;
      if (d < 3) break;
    }
  }
  return best;
}

/** The road that most of the drive is on (the "via"). */
function mainRoad(steps: NavStep[], total: number): string | null {
  const metres = new Map<string, number>();
  for (let i = 0; i < steps.length; i++) {
    const street = steps[i].street;
    if (!street) continue;
    const to = i + 1 < steps.length ? steps[i + 1].offset : total;
    metres.set(street, (metres.get(street) ?? 0) + Math.max(0, to - steps[i].offset));
  }
  let best: string | null = null;
  let most = 0;
  for (const [street, m] of metres) {
    if (m > most) {
      most = m;
      best = street;
    }
  }
  return best;
}

function toNavRoute(route: TomTomNavRoute, id: string): NavRoute {
  const points: LatLon[] = route.legs.flatMap((leg) => (leg.points ?? []).map((p): LatLon => [p.latitude, p.longitude]));
  const cum = cumulative(points);
  const total = cum[cum.length - 1] || route.summary.lengthInMeters;

  // Instructions land on the route's own points, so every distance on screen is measured the same way.
  const steps: NavStep[] = [];
  let from = 0;
  for (const g of route.guidance?.instructions ?? []) {
    const at: LatLon = [g.point.latitude, g.point.longitude];
    const index = nearestIndex(points, at, from);
    from = index;
    const arrive = g.instructionType === 'LOCATION_ARRIVAL' || (g.maneuver ?? '').startsWith('ARRIVE');
    steps.push({
      offset: arrive ? total : cum[index],
      point: at,
      maneuver: g.maneuver ?? (arrive ? 'ARRIVE' : 'STRAIGHT'),
      street: g.street ?? null,
      message: g.message ?? (arrive ? 'You have arrived' : 'Continue'),
      roundaboutExit: g.roundaboutExitNumber ?? null,
    });
  }

  const levels: Level[] = points.map(() => 0);
  const limits: LimitStretch[] = [];
  for (const s of route.sections ?? []) {
    if (s.sectionType === 'TRAFFIC') {
      const m = s.magnitudeOfDelay ?? 0;
      const level: Level = m >= 3 ? 3 : m === 2 ? 2 : 1;
      for (let i = s.startPointIndex; i < s.endPointIndex && i < levels.length; i++) levels[i] = Math.max(levels[i], level) as Level;
    } else if (s.sectionType === 'SPEED_LIMIT' && s.maxSpeedLimitInKmh) {
      limits.push({ from: cum[Math.min(s.startPointIndex, cum.length - 1)], to: cum[Math.min(s.endPointIndex, cum.length - 1)], kmh: s.maxSpeedLimitInKmh });
    }
  }

  return {
    id,
    seconds: route.summary.travelTimeInSeconds,
    freeSeconds: route.summary.noTrafficTravelTimeInSeconds ?? null,
    meters: route.summary.lengthInMeters,
    via: mainRoad(steps, total),
    points,
    cum,
    steps,
    limits,
    runs: toRuns(points, levels),
  };
}

/**
 * The ways from `from` to `to` right now, fastest first: the best one and up to two other ways, each with its
 * instructions, limits and traffic. `alternatives` 0 asks for the best alone (a reroute).
 */
export async function fetchNavRoutes(from: LatLon, to: LatLon, alternatives = 2): Promise<NavRoute[]> {
  const key = serviceKey('tomtom');
  if (!key) throw new Error('Add a TomTom key in Settings → Connections to plan a route');
  const at = (p: LatLon) => `${p[0].toFixed(6)},${p[1].toFixed(6)}`;
  const url =
    `https://api.tomtom.com/routing/1/calculateRoute/${at(from)}:${at(to)}/json?key=${encodeURIComponent(key)}` +
    `&traffic=true&travelMode=car&routeType=fastest&computeTravelTimeFor=all&departAt=now&maxAlternatives=${alternatives}` +
    '&instructionsType=text&language=en-GB&sectionType=traffic&sectionType=speedLimit';
  const json = await getJson<{ routes?: TomTomNavRoute[] }>(url);
  const routes = (json.routes ?? []).map((r, i) => toNavRoute(r, `${Date.now()}-${i}`));
  if (!routes.length) throw new Error('TomTom found no route there');
  return routes.sort((a, b) => a.seconds - b.seconds);
}

// ------------------------------------------------------------------ speed cameras

/** A fixed camera on OpenStreetMap, placed along the route. */
export interface CameraPoint {
  id: number;
  lat: number;
  lon: number;
  /** Metres along the route. */
  offset: number;
  /** Its posted limit when the map says (km/h). */
  kmh: number | null;
}

/** How close to the route a camera has to be to count. */
const CAMERA_M = 40;

/** Metres from `at` to the route around its nearest point `index` (to the road between points, not just the points). */
function metresOff(points: LatLon[], index: number, at: LatLon): number {
  const kx = 111_320 * Math.cos((at[0] * Math.PI) / 180);
  let best = distanceM(points[index], at);
  for (const [a, b] of [[index - 1, index], [index, index + 1]]) {
    if (a < 0 || b >= points.length) continue;
    const ax = (points[a][1] - at[1]) * kx;
    const ay = (points[a][0] - at[0]) * 111_320;
    const dx = (points[b][1] - points[a][1]) * kx;
    const dy = (points[b][0] - points[a][0]) * 111_320;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.min(1, Math.max(0, -(ax * dx + ay * dy) / len2));
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return best;
}

/**
 * Cameras the OpenStreetMap map has marked within 40 m of the route (highway=speed_camera). It's a volunteer
 * map - it has some fixed cameras and misses others, and it knows nothing of mobile ones.
 */
export async function fetchCameras(route: NavRoute): Promise<CameraPoint[]> {
  // Coarser until it's short enough to ask with; the search widens by as much as the line may have moved, and what
  // comes back is measured against the real route below.
  let tolerance = 0.0003;
  let sparse = simplify(route.points, tolerance);
  while (sparse.length > 300 && tolerance < 0.02) {
    tolerance *= 1.6;
    sparse = simplify(route.points, tolerance);
  }
  const reach = Math.round(CAMERA_M + tolerance * 111_320);
  const coords = sparse.map((p) => `${p[0].toFixed(5)},${p[1].toFixed(5)}`).join(',');
  const query = `[out:json][timeout:25];node["highway"="speed_camera"](around:${reach},${coords});out;`;
  const json = await getJson<{ elements?: { id: number; lat: number; lon: number; tags?: { maxspeed?: string } }[] }>('https://overpass-api.de/api/interpreter', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'Leaf launcher (Android home screen; GPS card)' },
    body: `data=${encodeURIComponent(query)}`,
  });
  const out: CameraPoint[] = [];
  for (const e of json.elements ?? []) {
    const index = nearestIndex(route.points, [e.lat, e.lon], 0);
    if (metresOff(route.points, index, [e.lat, e.lon]) > CAMERA_M) continue;
    const posted = e.tags?.maxspeed ?? '';
    const kmh = Number.parseInt(posted, 10) * (/mph/i.test(posted) ? 1.609344 : 1);
    out.push({ id: e.id, lat: e.lat, lon: e.lon, offset: route.cum[index], kmh: Number.isFinite(kmh) ? Math.round(kmh) : null });
  }
  return out.sort((a, b) => a.offset - b.offset);
}
