/**
 * Flight tracking via adsb.lol — free, keyless, open (ODbL) ADS-B data:
 * live position/altitude/speed for aircraft in the air, plus route (origin /
 * destination airports) from its standing data. Only airborne flights are
 * visible; nothing about the user is sent beyond the code they typed.
 */

const API = 'https://api.adsb.lol/v2';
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
  if (/^[0-9A-F]{6}$/.test(q) && !/^[A-Z]{2,3}\d/.test(q)) return { kind: 'hex', value: q.toLowerCase() };
  const iata = /^([A-Z0-9]{2})(\d{1,4}[A-Z]?)$/.exec(q);
  if (iata && AIRLINES[iata[1]]) return { kind: 'callsign', value: `${AIRLINES[iata[1]]}${iata[2]}` };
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

/** Actually flying — off the ground and moving (not a transponder at the gate or taxiing). */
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

/** The tracking service asked us to slow down (HTTP 429) — not an outage. */
export class RateLimitedError extends Error {}

export async function fetchAircraft(query: FlightQuery): Promise<Aircraft | null> {
  const res = await fetch(`${API}/${query.kind}/${encodeURIComponent(query.value)}`);
  if (res.status === 429) throw new RateLimitedError('Rate limited');
  if (!res.ok) throw new Error(`Tracking failed (${res.status})`);
  const json = (await res.json()) as {
    ac?: { flight?: string; r?: string; t?: string; lat?: number; lon?: number; alt_baro?: number | 'ground'; gs?: number; track?: number; true_heading?: number }[];
  };
  const ac = (json.ac ?? []).find((a) => typeof a.lat === 'number' && typeof a.lon === 'number');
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

export async function fetchRoute(callsign: string): Promise<Route | null> {
  const res = await fetch(`${ROUTES}/${callsign.slice(0, 2)}/${callsign}.json`);
  if (!res.ok) return null;
  const json = (await res.json()) as {
    _airports?: { name: string; icao: string; iata: string; location: string; lat: number; lon: number }[];
  };
  const airports = json._airports ?? [];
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
