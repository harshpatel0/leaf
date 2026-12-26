/**
 * Place search as you type, with names written the way Google Maps writes
 * them: "12 Example St" over "Claremont WA, Australia", "Westfield
 * Carousel" over "Albany Hwy, Cannington WA, Australia".
 *
 * Keyless: Photon (komoot), OpenStreetMap data made for search-as-you-type - 
 * formatted here to match Google. With a Google Maps key: Google's own Places
 * Autocomplete (one session per search, so it's billed as one lookup).
 */

import type { Spot } from '@/root/widgets/traffic/api';
import { distanceM, type LatLon } from '@/root/widgets/traffic/geo';
import { withTimeout } from '@/utils/withTimeout';

/** A search result; Google's only get coordinates once picked. */
export interface Suggestion {
  id: string;
  name: string;
  detail: string;
  at?: LatLon;
  placeId?: string;
}

const TIMEOUT_MS = 10_000;
const USER_AGENT = 'Leaf launcher (Android home screen; traffic card)';

async function getJson<T>(url: string, init: RequestInit = {}): Promise<T> {
  return withTimeout(TIMEOUT_MS, async (signal) => {
    const response = await fetch(url, { ...init, signal: signal });
    const body = (await response.json().catch(() => ({}))) as T & { error?: { message?: string } };
    if (!response.ok) throw new Error(body.error?.message ?? `HTTP ${response.status}`);
    return body;
  });
}

// ------------------------------------------------------------------ Google-style names

/** Street types Google shortens (in Australia, the US and Canada). */
const STREET_TYPES: Record<string, string> = {
  Street: 'St', Road: 'Rd', Avenue: 'Ave', Highway: 'Hwy', Drive: 'Dr', Crescent: 'Cres', Place: 'Pl', Court: 'Ct',
  Parade: 'Pde', Terrace: 'Tce', Boulevard: 'Blvd', Lane: 'Ln', Close: 'Cl', Circuit: 'Cct', Freeway: 'Fwy',
  Esplanade: 'Esp', Grove: 'Gr', Square: 'Sq', Parkway: 'Pkwy', Circle: 'Cir', Mews: 'Mews', Rise: 'Rise',
};
const SHORT_STREETS = new Set(['AU', 'US', 'CA']);

const STATES: Record<string, Record<string, string>> = {
  AU: {
    'Western Australia': 'WA', 'New South Wales': 'NSW', Victoria: 'VIC', Queensland: 'QLD', 'South Australia': 'SA',
    Tasmania: 'TAS', 'Australian Capital Territory': 'ACT', 'Northern Territory': 'NT',
  },
  US: {
    Alabama: 'AL', Alaska: 'AK', Arizona: 'AZ', Arkansas: 'AR', California: 'CA', Colorado: 'CO', Connecticut: 'CT', Delaware: 'DE',
    Florida: 'FL', Georgia: 'GA', Hawaii: 'HI', Idaho: 'ID', Illinois: 'IL', Indiana: 'IN', Iowa: 'IA', Kansas: 'KS', Kentucky: 'KY',
    Louisiana: 'LA', Maine: 'ME', Maryland: 'MD', Massachusetts: 'MA', Michigan: 'MI', Minnesota: 'MN', Mississippi: 'MS',
    Missouri: 'MO', Montana: 'MT', Nebraska: 'NE', Nevada: 'NV', 'New Hampshire': 'NH', 'New Jersey': 'NJ', 'New Mexico': 'NM',
    'New York': 'NY', 'North Carolina': 'NC', 'North Dakota': 'ND', Ohio: 'OH', Oklahoma: 'OK', Oregon: 'OR', Pennsylvania: 'PA',
    'Rhode Island': 'RI', 'South Carolina': 'SC', 'South Dakota': 'SD', Tennessee: 'TN', Texas: 'TX', Utah: 'UT', Vermont: 'VT',
    Virginia: 'VA', Washington: 'WA', 'West Virginia': 'WV', Wisconsin: 'WI', Wyoming: 'WY', 'District of Columbia': 'DC',
  },
  CA: {
    Ontario: 'ON', Quebec: 'QC', 'British Columbia': 'BC', Alberta: 'AB', Manitoba: 'MB', Saskatchewan: 'SK', 'Nova Scotia': 'NS',
    'New Brunswick': 'NB', 'Newfoundland and Labrador': 'NL', 'Prince Edward Island': 'PE', Yukon: 'YT', 'Northwest Territories': 'NT', Nunavut: 'NU',
  },
};
const COUNTRIES: Record<string, string> = { US: 'USA', GB: 'UK' };
/** Paths and stops nobody drives to - Google doesn't offer them either. */
const NOT_PLACES = new Set(['cycleway', 'footway', 'path', 'bridleway', 'steps', 'track', 'service', 'platform', 'bus_stop', 'stop_position']);
/** Kinds of thing people go to by name: a university, a shop, a golf course, an airport. */
const DESTINATIONS = new Set(['amenity', 'leisure', 'shop', 'tourism', 'aeroway', 'office', 'healthcare', 'club', 'historic', 'craft', 'sport']);
/** …except the ones that are only there to get somewhere else. */
const ON_THE_WAY = new Set(['bus_station', 'parking', 'parking_entrance', 'parking_space', 'bicycle_parking', 'taxi', 'fuel', 'charging_station', 'toilets', 'bench']);

/**
 * How far up the list a result goes: named destinations first, then suburbs
 * and named buildings, then streets and plain addresses.
 */
function kind(p: PhotonProps): number {
  const key = p.osm_key ?? '';
  if (p.name && DESTINATIONS.has(key) && !ON_THE_WAY.has(p.osm_value ?? '')) return 0;
  if (p.name && (key === 'place' || key === 'building' || key === 'railway' || key === 'public_transport')) return 1;
  return 2;
}

/** "Example Avenue" → "Example Ave" where Google would. */
export function shortStreet(street: string, country = 'AU'): string {
  if (!SHORT_STREETS.has(country)) return street;
  return street.replace(/\b([A-Z][a-z]+)$/, (word) => STREET_TYPES[word] ?? word);
}

interface PhotonProps {
  osm_key?: string;
  osm_value?: string;
  type?: string;
  name?: string;
  housenumber?: string;
  street?: string;
  district?: string;
  locality?: string;
  city?: string;
  county?: string;
  state?: string;
  country?: string;
  countrycode?: string;
}

/** Photon's parts → Google's two lines. */
function googleStyle(p: PhotonProps): { name: string; detail: string } {
  const cc = (p.countrycode ?? '').toUpperCase();
  const country = COUNTRIES[cc] ?? p.country ?? '';
  const state = p.state ? (STATES[cc]?.[p.state] ?? p.state) : '';
  const street = p.street ? shortStreet(p.street, cc) : '';
  const isPlace = p.osm_key === 'place' || p.osm_key === 'boundary';
  const town = isPlace ? '' : (p.district ?? p.locality ?? p.city ?? '');
  // Australia: "Claremont WA"; North America: "Seattle, WA"; elsewhere Google leaves the state off.
  const area =
    cc === 'AU' ? [town, state].filter(Boolean).join(' ') : cc === 'US' || cc === 'CA' ? [town, state].filter(Boolean).join(', ') : town || (isPlace ? state : '');
  const tail = [area, country].filter(Boolean).join(', ');

  if (p.osm_key === 'highway') {
    return { name: shortStreet(p.name ?? '', cc), detail: tail };
  }
  const address = p.housenumber && street ? `${p.housenumber} ${street}` : '';
  // A place goes by its name ("IGA Claremont", "Curtin University"); only a place with no name reads as its address.
  if (!p.name) return { name: address || street, detail: tail };
  return { name: p.name, detail: !isPlace && street ? [address || street, tail].filter(Boolean).join(', ') : tail };
}

// ------------------------------------------------------------------ search

/** A name as bare lowercase words, to compare places ("McDonald's" = "mcdonalds"). */
export const letters = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Curtin's main campus, in Bentley. */
const CURTIN_BENTLEY: Spot = { name: 'Curtin University', detail: 'Kent St, Bentley WA, Australia', lat: -32.0059, lon: 115.8941 };

/** Words that still mean the Bentley campus: "Curtin uni", "Curtin University Bentley campus", "Curtin Perth". */
const CURTIN_FILLER = new Set(['curtin', 'uni', 'university', 'the', 'campus', 'bentley', 'perth', 'main']);

/** Further than this from the campus and you're not around Perth. */
const AROUND_PERTH_M = 100_000;

/**
 * The Bentley campus when the search is for Curtin without naming another campus or place ("Curtin Kalgoorlie", "Curtin Stadium").
 * Only around Perth, or when it isn't known where you are.
 */
export function curtinBentley(query: string, near: LatLon | null): Spot | null {
  if (near && distanceM(near, [CURTIN_BENTLEY.lat, CURTIN_BENTLEY.lon]) > AROUND_PERTH_M) return null;
  const words = letters(query).split(' ').filter(Boolean);
  return words.includes('curtin') && words.every((w) => CURTIN_FILLER.has(w)) ? CURTIN_BENTLEY : null;
}

/** Short names that search badly as typed. */
const ALIASES: Record<string, string> = { ecu: 'Edith Cowan University' };

/** What to search for: an abbreviation spelled out. */
export const searchTermFor = (query: string) => ALIASES[letters(query)] ?? query;

/**
 * Results with the right one first. Around Perth, Curtin is its Bentley campus unless another is named. Places that go by the same name as the best
 * match (every McDonald's, Coles, IGA, and a university's campuses - "Edith Cowan University Mount Lawley") come first, closest to
 * `near` first; the rest keep their order. Google's results have no coordinates yet, so they stay as Google ranks them (it is already
 * biased towards `near`).
 */
function preferred(list: Suggestion[], near: LatLon | null, query: string): Suggestion[] {
  const curtin = curtinBentley(query, near);
  if (curtin) {
    const campus: Suggestion = { id: 'curtin-bentley', name: curtin.name, detail: curtin.detail ?? '', at: [curtin.lat, curtin.lon] };
    return [campus, ...list.filter((s) => !(letters(s.name).startsWith('curtin university') && s.at && distanceM(s.at, [curtin.lat, curtin.lon]) < 2_000))];
  }
  const best = list[0];
  if (!near || !best) return list;
  const bestName = letters(best.name);
  const campuses = bestName.includes('university');
  const same = (s: Suggestion) => !!s.at && (letters(s.name) === bestName || (campuses && letters(s.name).startsWith(bestName)));
  const group = list.filter(same).sort((a, b) => distanceM(near, a.at as LatLon) - distanceM(near, b.at as LatLon));
  return group.length < 2 ? list : [...group, ...list.filter((s) => !same(s))];
}

export async function suggestPlaces(query: string, near: LatLon | null, googleKey: string | null, session: string): Promise<Suggestion[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const term = searchTermFor(q);
  const found = googleKey ? await googleSuggest(term, near, googleKey, session) : await photonSuggest(term, near);
  return preferred(found, near, q);
}

async function photonSuggest(q: string, near: LatLon | null): Promise<Suggestion[]> {
  const bias = near ? `&lat=${near[0].toFixed(3)}&lon=${near[1].toFixed(3)}` : '';
  // More than we show, so a campus isn't pushed off the list by its buildings and bus stands.
  const json = await getJson<{ features?: { properties: PhotonProps & { extent?: number[] }; geometry: { coordinates: [number, number] } }[] }>(
    `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=15&lang=en${bias}`,
    { headers: { 'User-Agent': USER_AGENT } },
  );
  const seen = new Set<string>();
  const out: (Suggestion & { rank: number })[] = [];
  for (const f of json.features ?? []) {
    const p = f.properties;
    if (NOT_PLACES.has(p.osm_value ?? '')) continue;
    const { name, detail } = googleStyle(p);
    // A long street comes back once per piece of road.
    const k = `${name}|${detail}`;
    if (!name || seen.has(k)) continue;
    seen.add(k);
    const [lon, lat] = f.geometry.coordinates;
    // Within a kind: a name with every word you typed ("IGA Claremont"), then somewhere near you,
    // then an area (a campus, a course) before a point in it. Photon's own order holds after that.
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const far = near && distanceM(near, [lat, lon]) > 300_000 ? 1 : 0;
    const point = p.extent ? 0 : 1;
    let score: number;
    if (/^\d/.test(q)) {
      // An address ("12 example"): the one that matches it, near you, whatever's there.
      const matches = words.every((w) => `${name} ${detail}`.toLowerCase().includes(w)) ? 0 : 1;
      score = matches * 16 + far * 8 + kind(p) * 2 + point;
    } else {
      const named = words.every((w) => name.toLowerCase().includes(w)) ? 0 : 1;
      score = kind(p) * 8 + named * 4 + far * 2 + point;
    }
    out.push({ id: k, name, detail, at: [lat, lon], rank: score });
  }
  return out
    .sort((a, b) => a.rank - b.rank)
    .slice(0, 6)
    .map(({ rank: _, ...s }) => s);
}

async function googleSuggest(q: string, near: LatLon | null, key: string, session: string): Promise<Suggestion[]> {
  const json = await getJson<{
    suggestions?: { placePrediction?: { placeId: string; structuredFormat?: { mainText?: { text: string }; secondaryText?: { text: string } }; text?: { text: string } } }[];
  }>('https://places.googleapis.com/v1/places:autocomplete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key },
    body: JSON.stringify({
      input: q,
      sessionToken: session,
      ...(near ? { locationBias: { circle: { center: { latitude: near[0], longitude: near[1] }, radius: 50_000 } } } : {}),
    }),
  });
  return (json.suggestions ?? []).flatMap((s) => {
    const p = s.placePrediction;
    if (!p) return [];
    return [{ id: p.placeId, placeId: p.placeId, name: p.structuredFormat?.mainText?.text ?? p.text?.text ?? '', detail: p.structuredFormat?.secondaryText?.text ?? '' }];
  });
}

/** A picked suggestion as a place with coordinates (Google's are looked up now, ending the session). */
export async function resolveSuggestion(s: Suggestion, googleKey: string | null, session: string): Promise<Spot> {
  if (s.at) return { name: s.name, detail: s.detail, lat: s.at[0], lon: s.at[1] };
  if (!s.placeId || !googleKey) throw new Error('No location for that place');
  const json = await getJson<{ location?: { latitude: number; longitude: number } }>(
    `https://places.googleapis.com/v1/places/${encodeURIComponent(s.placeId)}?sessionToken=${encodeURIComponent(session)}`,
    { headers: { 'X-Goog-Api-Key': googleKey, 'X-Goog-FieldMask': 'location' } },
  );
  if (!json.location) throw new Error('No location for that place');
  return { name: s.name, detail: s.detail, lat: json.location.latitude, lon: json.location.longitude };
}

/** The suburb or town at a point, for naming places along the way ("Midland"). */
export async function areaName([lat, lon]: LatLon): Promise<string | null> {
  const json = await getJson<{ features?: { properties: PhotonProps }[] }>(
    `https://photon.komoot.io/reverse?lat=${lat.toFixed(5)}&lon=${lon.toFixed(5)}&lang=en`,
    { headers: { 'User-Agent': USER_AGENT } },
  );
  const p = json.features?.[0]?.properties;
  return p?.district ?? p?.locality ?? p?.city ?? null;
}
