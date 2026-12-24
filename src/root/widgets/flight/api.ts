/**
 * Flight tracking via adsb.lol and adsb.fi - free, keyless, open ADS-B data:
 * live position/altitude/speed for aircraft in the air, plus route (origin /
 * destination airports) from adsb.lol's standing data. Both are asked at once
 * (each rate-limits on its own, and each sees planes the other misses); the
 * fresher fix wins. Nothing about the user is sent beyond the code they typed.
 */

import { withTimeout } from '@/utils/withTimeout';

/** A tracker that never answers mustn't hold up the next look. */
const TIMEOUT_MS = 15_000;

type Kind = FlightQuery['kind'];
const SOURCES: ((kind: Kind, value: string) => string)[] = [
  (kind, value) => `https://api.adsb.lol/v2/${kind}/${encodeURIComponent(value)}`,
  (kind, value) => `https://opendata.adsb.fi/api/v2/${kind === 'reg' ? 'registration' : kind}/${encodeURIComponent(value)}`,
];
const ROUTES = 'https://vrs-standing-data.adsb.lol/routes';

/** IATA (2-char, what's on tickets) → ICAO (3-letter, what planes broadcast). */
const AIRLINES: Record<string, string> = {
  QF: 'QFA', VA: 'VOZ', JQ: 'JST', ZL: 'RXA', TT: 'TGW', NZ: 'ANZ', SQ: 'SIA', TR: 'TGW', MH: 'MAS', AK: 'AXM',
  D7: 'XAX', GA: 'GIA', CX: 'CPA', UO: 'HKE', CI: 'CAL', BR: 'EVA', JL: 'JAL', NH: 'ANA', KE: 'KAL', OZ: 'AAR',
  CA: 'CCA', MU: 'CES', CZ: 'CSN', HU: 'CHH', TG: 'THA', VN: 'HVN', PR: 'PAL', '5J': 'CEB', AI: 'AIC', '6E': 'IGO',
  EK: 'UAE', QR: 'QTR', EY: 'ETD', SV: 'SVA', TK: 'THY', LH: 'DLH', LX: 'SWR', OS: 'AUA', AF: 'AFR', KL: 'KLM',
  BA: 'BAW', VS: 'VIR', IB: 'IBE', AY: 'FIN', SK: 'SAS', AZ: 'ITY', U2: 'EZY', FR: 'RYR', W6: 'WZZ', EI: 'EIN',
  AA: 'AAL', DL: 'DAL', UA: 'UAL', WN: 'SWA', AS: 'ASA', B6: 'JBU', NK: 'NKS', F9: 'FFT', HA: 'HAL', AC: 'ACA',
  WS: 'WJA', AM: 'AMX', LA: 'LAN', AV: 'AVA', CM: 'CMP', ET: 'ETH', KQ: 'KQA', SA: 'SAA', MS: 'MSR', FZ: 'FDB',
};

export type FlightQuery = { kind: 'hex' | 'reg' | 'callsign'; value: string };

/** Works out what was typed: an airline flight number, a registration, or a transponder hex code. */
export function parseQuery(raw: string): FlightQuery | null {
  const q = raw.trim().toUpperCase().replace(/\s+/g, '');
  if (!q) return null;
  if (q.includes('-') || /^N\d{1,5}[A-Z]{0,2}$/.test(q)) return { kind: 'reg', value: q };
  // Before the hex check: 6E1234 (IndiGo) and B61234 (JetBlue) are six hex digits too.
  const iata = /^([A-Z0-9]{2})(\d{1,4}[A-Z]?)$/.exec(q);
  if (iata && AIRLINES[iata[1]]) return { kind: 'callsign', value: `${AIRLINES[iata[1]]}${iata[2]}` };
  if (/^[0-9A-F]{6}$/.test(q) && !/^[A-Z]{2,3}\d/.test(q)) return { kind: 'hex', value: q.toLowerCase() };
  return { kind: 'callsign', value: q };
}

export interface Aircraft {
  callsign: string | null;
  registration: string | null;
  type: string | null;
  lat: number;
  lon: number;
  /** Feet; null on the ground. */
  altitudeFt: number | null;
  /** Knots. */
  groundSpeedKt: number | null;
  /** Heading over the ground, degrees clockwise from north. */
  track: number | null;
}

/** Actually flying - off the ground and moving (not a transponder at the gate or taxiing). */
export function isAirborne(aircraft: Aircraft | null | undefined): boolean {
  return !!aircraft && aircraft.altitudeFt !== null && aircraft.altitudeFt > 0 && (aircraft.groundSpeedKt ?? 0) > 60;
}

export interface Airport {
  iata: string;
  icao: string;
  name: string;
  city: string;
  lat: number;
  lon: number;
}

export interface Route {
  origin: Airport;
  destination: Airport;
}

/** The tracking service asked us to slow down (HTTP 429) - not an outage. */
export class RateLimitedError extends Error {}

/**
 * Airlines pad flight numbers differently in what the plane broadcasts: CX28
 * flies as CPA028, QF1 as QFA1. Try what was typed, then the other spelling.
 */
export function callsignVariants(callsign: string): string[] {
  const m = /^([A-Z]{3})(\d+)([A-Z]?)$/.exec(callsign);
  if (!m) return [callsign];
  const [, airline, digits, suffix] = m;
  const bare = String(Number(digits));
  const padded = bare.padStart(3, '0');
  return [...new Set([callsign, `${airline}${padded}${suffix}`, `${airline}${bare}${suffix}`])];
}

/** The callsign spelling that last found each typed flight, so later looks go straight to it. */
const resolved = new Map<string, string>();

type RawAircraft = {
  flight?: string;
  r?: string;
  t?: string;
  lat?: number;
  lon?: number;
  alt_baro?: number | 'ground';
  gs?: number;
  track?: number;
  true_heading?: number;
  seen_pos?: number;
};

/** A tracker's answer; says when it's rate limiting, and gives up on one that hangs. */
function getTracker<T>(url: string): Promise<T> {
  return withTimeout(TIMEOUT_MS, async (signal) => {
    const res = await fetch(url, { signal });
    if (res.status === 429) throw new RateLimitedError('Rate limited');
    if (!res.ok) throw new Error(`Tracking failed (${res.status})`);
    return (await res.json()) as T;
  });
}

async function lookOne(url: string): Promise<RawAircraft | null> {
  // adsb.lol says `ac`; adsb.fi says `ac` or `aircraft` depending on the endpoint.
  const json = await getTracker<{ ac?: RawAircraft[]; aircraft?: RawAircraft[] }>(url);
  return (json.ac ?? json.aircraft ?? []).find((a) => typeof a.lat === 'number' && typeof a.lon === 'number') ?? null;
}

/** Every source at once for one spelling: the freshest fix, null if none see it, or the error if none answered. */
async function lookEverywhere(kind: Kind, value: string): Promise<RawAircraft | null> {
  const results = await Promise.allSettled(SOURCES.map((source) => lookOne(source(kind, value))));
  const found = results
    .flatMap((r) => (r.status === 'fulfilled' && r.value ? [r.value] : []))
    .sort((a, b) => (a.seen_pos ?? 99) - (b.seen_pos ?? 99));
  if (found.length > 0) return found[0];
  if (results.some((r) => r.status === 'fulfilled')) return null;
  const errors = results.map((r) => (r as PromiseRejectedResult).reason);
  throw errors.find((e) => e instanceof RateLimitedError) ?? errors[0];
}

export async function fetchAircraft(query: FlightQuery): Promise<Aircraft | null> {
  let ac: RawAircraft | null = null;
  if (query.kind === 'callsign') {
    const known = resolved.get(query.value);
    const spellings = known ? [known, ...callsignVariants(query.value).filter((v) => v !== known)] : callsignVariants(query.value);
    for (const spelling of spellings) {
      ac = await lookEverywhere('callsign', spelling);
      if (ac) {
        resolved.set(query.value, spelling);
        break;
      }
    }
  } else {
    ac = await lookEverywhere(query.kind, query.value);
  }
  if (!ac) return null;
  return {
    callsign: ac.flight?.trim() || null,
    registration: ac.r ?? null,
    type: ac.t ?? null,
    lat: ac.lat as number,
    lon: ac.lon as number,
    altitudeFt: typeof ac.alt_baro === 'number' ? ac.alt_baro : null,
    groundSpeedKt: typeof ac.gs === 'number' ? ac.gs : null,
    track: typeof ac.track === 'number' ? ac.track : typeof ac.true_heading === 'number' ? ac.true_heading : null,
  };
}

/** The route for a callsign, trying its other spellings too. */
export async function fetchRoute(callsign: string): Promise<Route | null> {
  let failed: unknown = null;
  for (const spelling of callsignVariants(callsign)) {
    const route = await fetchRouteExact(spelling).catch((e: unknown) => {
      failed = e ?? new Error('No answer');
      return null;
    });
    if (route) return route;
  }
  // No answer isn't the same as no route: callers that remember "none" mustn't remember a dropped connection.
  if (failed) throw failed;
  return null;
}

async function fetchRouteExact(callsign: string): Promise<Route | null> {
  type Standing = { _airports?: { name: string; icao: string; iata: string; location: string; lat: number; lon: number }[] };
  const json = await withTimeout(TIMEOUT_MS, async (signal) => {
    const res = await fetch(`${ROUTES}/${callsign.slice(0, 2)}/${callsign}.json`, { signal });
    return res.ok ? ((await res.json()) as Standing) : null;
  });
  const airports = json?._airports ?? [];
  if (airports.length < 2) return null;
  const toAirport = (a: (typeof airports)[number]): Airport => ({
    iata: a.iata || a.icao,
    icao: a.icao,
    name: a.name,
    city: a.location,
    lat: a.lat,
    lon: a.lon,
  });
  // Multi-leg routes: the last airport is where it ends up.
  return { origin: toAirport(airports[0]), destination: toAirport(airports[airports.length - 1]) };
}

/** Great-circle distance in km. */
export function distanceKm(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const rad = Math.PI / 180;
  const dLat = (bLat - aLat) * rad;
  const dLon = (bLon - aLon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export interface FlightProgress {
  /** 0–1 along the route. */
  fraction: number;
  remainingKm: number;
  /** Null when too slow to estimate (taxiing, holding). */
  remainingMs: number | null;
}

export function flightProgress(aircraft: Aircraft, route: Route): FlightProgress {
  const total = distanceKm(route.origin.lat, route.origin.lon, route.destination.lat, route.destination.lon);
  const remainingKm = distanceKm(aircraft.lat, aircraft.lon, route.destination.lat, route.destination.lon);
  const fraction = total > 0 ? Math.min(1, Math.max(0, 1 - remainingKm / total)) : 0;
  const speedKmh = (aircraft.groundSpeedKt ?? 0) * 1.852;
  return { fraction, remainingKm, remainingMs: speedKmh > 80 ? (remainingKm / speedKmh) * 3_600_000 : null };
}

// ------------------------------------------------------------------ around a point

export interface NearbyAircraft extends Aircraft {
  hex: string;
}

type RawNearby = RawAircraft & { hex?: string };

/**
 * Aircraft in the air within `radiusNm` nautical miles of a point (adsb.lol, then adsb.fi if it can't be reached).
 * This sends the point - where you are - to those services, so it's only used when asked for in a card's settings.
 */
export async function fetchNearbyAircraft(lat: number, lon: number, radiusNm: number): Promise<NearbyAircraft[]> {
  const urls = [
    `https://api.adsb.lol/v2/point/${lat.toFixed(3)}/${lon.toFixed(3)}/${radiusNm}`,
    `https://opendata.adsb.fi/api/v2/lat/${lat.toFixed(3)}/lon/${lon.toFixed(3)}/dist/${radiusNm}`,
  ];
  let failure: unknown = null;
  for (const url of urls) {
    try {
      const json = await getTracker<{ ac?: RawNearby[]; aircraft?: RawNearby[] }>(url);
      return (json.ac ?? json.aircraft ?? []).flatMap((ac): NearbyAircraft[] => {
        if (typeof ac.lat !== 'number' || typeof ac.lon !== 'number' || !ac.hex) return [];
        const aircraft: NearbyAircraft = {
          hex: ac.hex,
          callsign: ac.flight?.trim() || null,
          registration: ac.r ?? null,
          type: ac.t ?? null,
          lat: ac.lat,
          lon: ac.lon,
          altitudeFt: typeof ac.alt_baro === 'number' ? ac.alt_baro : null,
          groundSpeedKt: typeof ac.gs === 'number' ? ac.gs : null,
          track: typeof ac.track === 'number' ? ac.track : typeof ac.true_heading === 'number' ? ac.true_heading : null,
        };
        return isAirborne(aircraft) ? [aircraft] : [];
      });
    } catch (e) {
      failure = e;
    }
  }
  throw failure instanceof Error ? failure : new Error('Couldn’t reach the flight trackers');
}
