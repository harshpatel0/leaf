import { AppState } from 'react-native';
import { create } from 'zustand';

import { PageId } from '@/consts/pages';
import { usePinnedStore } from '@/data/pinnedStore';
import { useRootStore } from '@/data/rootStore';
import { mmkvStorage } from '@/data/storage';
import { useUiStore } from '@/data/uiStore';
import { deviceState } from '@/native/apps';

/**
 * Settings → Advanced → Connection log: a record of the requests Leaf makes, for debugging. When it's on, the
 * app's `fetch` is wrapped: each request is noted (what it was for, where, how it was started, how long it took,
 * what came back) and passed on untouched. Nothing is sent anywhere; the log stays on this phone, keys in
 * query strings are hidden, and headers and bodies are never kept.
 *
 * Not seen here: map tiles and images (the image loader makes those itself) and the timetable's native download
 * (noted by hand where it's started).
 */

export type RequestKind = 'real' | 'fake';
export type Invocation = 'manual' | 'polled' | 'on demand' | 'unknown';

/** What a caller can say about the request it's about to make - see `tagged`. */
export interface RequestTag {
  card?: string;
  service?: string;
  purpose?: string;
  invocation?: Invocation;
  /** Who started it, when it wasn't a card on its own schedule. */
  via?: 'assistant';
}

/** What the phone and the app were doing when the request was made. */
export interface RequestContext {
  /** The page showing (the one the pager last settled on). */
  page: 'Root' | 'Tiles' | 'Drawer';
  /** On Tiles only: whether a card of this kind is pinned there; null otherwise (or no card). */
  pinned: boolean | null;
  /** Leaf in front, behind another app (background), or between (inactive). */
  app: 'foreground' | 'background' | 'inactive';
  /** The lock screen was up; null when this build can't tell. */
  locked: boolean | null;
  /** The screen was on; null when this build can't tell. */
  screenOn: boolean | null;
  /** Leaf Assistant started it: a lookup it ran, a quote it fetched, a command it carried out. Missing otherwise. */
  via?: 'assistant';
}

export interface LoggedRequest {
  id: number;
  /** When it started (epoch ms). */
  at: number;
  /** A short name: "Train live board". */
  name: string;
  /** What it does, in a sentence. */
  description: string;
  /** Host and path, with any key-like query values hidden. */
  endpoint: string;
  method: string;
  /** Real API: a documented, public API. Fake API: an unofficial / undocumented endpoint, or a page read for its data. */
  kind: RequestKind;
  invocation: Invocation;
  /** Which service it went to ("Transperth"). */
  service: string;
  /** What for ("Live train times"). */
  purpose: string;
  /** Which card it's for ("commute"), or "-" when none. */
  card: string;
  /** Milliseconds since the previous request to the same service for the same purpose; null for the first. */
  sinceLastMs: number | null;
  /** HTTP status; null when it never got an answer. */
  status: number | null;
  durationMs: number;
  /** Why it failed, when it did. */
  error: string | null;
  /** Where the app was; missing on entries from before it was recorded. */
  context?: RequestContext;
}

const PAGE_NAMES: Record<number, RequestContext['page']> = { [PageId.Root]: 'Root', [PageId.Tiles]: 'Tiles', [PageId.Drawer]: 'Drawer' };

/** The state of the app and the phone right now (taken when a request starts). */
export function snapshotContext(): Omit<RequestContext, 'pinned'> {
  const device = deviceState();
  const state = AppState.currentState;
  return {
    page: PAGE_NAMES[useUiStore.getState().settledPage] ?? 'Root',
    app: state === 'active' ? 'foreground' : state === 'background' ? 'background' : 'inactive',
    locked: device ? device.locked : null,
    screenOn: device ? device.screenOn : null,
  };
}

/** Whether any card of this kind is pinned (to Tiles). */
function pinnedKind(card: string): boolean {
  const cards = useRootStore.getState().cards;
  return usePinnedStore.getState().items.some((item) => item.kind === 'card' && cards.find((c) => c.id === item.cardId)?.type === card);
}

// ------------------------------------------------------------------ what a URL is

interface Rule {
  match: (url: URL) => boolean;
  service: string;
  card: string;
  purpose: string;
  name: string;
  description: string;
  kind: RequestKind;
  /** How it's usually started, when the caller didn't say. */
  invocation?: Invocation;
}

const host = (u: URL, ...names: string[]) => names.some((n) => u.hostname === n || u.hostname.endsWith(`.${n}`));
const path = (u: URL, text: string) => u.pathname.includes(text);

const RULES: Rule[] = [
  { match: (u) => host(u, 'transperth.wa.gov.au') && path(u, '/API/TrainLiveTimes'), service: 'Transperth', card: 'commute', purpose: 'Live train times', name: 'Train live board', description: 'The next trains at one station, with delays, platform and cars (unofficial live feed).', kind: 'fake', invocation: 'polled' },
  { match: (u) => host(u, 'transperth.wa.gov.au') && path(u, '/Service-Updates'), service: 'Transperth', card: 'commute', purpose: 'Service alerts', name: 'Service alerts page', description: 'Transperth’s service-updates page, read for closures and changes on your lines.', kind: 'fake', invocation: 'polled' },
  { match: (u) => host(u, 'transperth.wa.gov.au') && path(u, 'GetStopTimetableAsync'), service: 'Transperth', card: 'commute', purpose: 'Realtime bus times', name: 'Bus stop times', description: 'Tracked bus times and positions for one stop (unofficial feed).', kind: 'fake', invocation: 'polled' },
  { match: (u) => host(u, 'transperth.wa.gov.au') && path(u, '/Journey-Planner'), service: 'Transperth', card: 'commute', purpose: 'Realtime bus session', name: 'Bus feed session', description: 'Fetches the page that hands out the token the bus feed needs.', kind: 'fake', invocation: 'polled' },
  { match: (u) => host(u, 'transperth.wa.gov.au') && path(u, 'GoogleTransit'), service: 'Transperth', card: 'commute', purpose: 'Timetable download', name: 'Timetable (GTFS)', description: 'The official timetable download, for bus times and as the train fallback.', kind: 'real', invocation: 'polled' },
  { match: (u) => host(u, 'transperth.wa.gov.au'), service: 'Transperth', card: 'commute', purpose: 'Transperth page', name: 'Transperth', description: 'A Transperth web request.', kind: 'fake' },

  { match: (u) => host(u, 'geocoding-api.open-meteo.com'), service: 'Open-Meteo', card: 'weather', purpose: 'Place search', name: 'Weather place search', description: 'Finds a place by name for the weather card.', kind: 'real', invocation: 'on demand' },
  { match: (u) => host(u, 'open-meteo.com'), service: 'Open-Meteo', card: 'weather', purpose: 'Forecast', name: 'Weather forecast', description: 'The forecast and current conditions for a place.', kind: 'real', invocation: 'polled' },

  { match: (u) => host(u, 'adsb.lol', 'adsb.fi') && (path(u, '/point/') || path(u, '/lat/')), service: 'ADS-B (adsb.lol / adsb.fi)', card: 'gps', purpose: 'Nearby flights', name: 'Flights near you', description: 'Aircraft in the air around where you are, for the GPS card (sends your position).', kind: 'real', invocation: 'polled' },
  { match: (u) => host(u, 'vrs-standing-data.adsb.lol'), service: 'ADS-B (adsb.lol / adsb.fi)', card: 'flight', purpose: 'Flight route', name: 'Flight route lookup', description: 'Where a flight is going and where from, by its callsign.', kind: 'real', invocation: 'on demand' },
  { match: (u) => host(u, 'adsb.lol', 'adsb.fi'), service: 'ADS-B (adsb.lol / adsb.fi)', card: 'flight', purpose: 'Flight tracking', name: 'Flight position', description: 'Where a flight is now, by code, registration or hex.', kind: 'real', invocation: 'polled' },

  { match: (u) => host(u, 'lrclib.net'), service: 'LRCLIB', card: 'media', purpose: 'Lyrics', name: 'Lyrics lookup', description: 'Timed or plain lyrics for the song playing.', kind: 'real', invocation: 'on demand' },
  { match: (u) => host(u, 'lyrics.ovh'), service: 'lyrics.ovh', card: 'media', purpose: 'Lyrics', name: 'Lyrics fallback', description: 'Plain lyrics, when LRCLIB hasn’t got the song.', kind: 'real', invocation: 'on demand' },
  { match: (u) => host(u, 'genius.com'), service: 'Genius', card: 'media', purpose: 'Song overview', name: 'Genius song info', description: 'A short description of the song playing.', kind: 'real', invocation: 'on demand' },

  { match: (u) => host(u, 'tomtom.com') && path(u, 'calculateRoute') && u.search.includes('instructionsType'), service: 'TomTom', card: 'gps', purpose: 'Navigation route', name: 'Route with directions', description: 'Ways to your destination with live traffic, turn instructions and speed limits (setting off, rerouting, checking for a quicker way).', kind: 'real', invocation: 'on demand' },
  { match: (u) => host(u, 'overpass-api.de'), service: 'Overpass (OpenStreetMap)', card: 'gps', purpose: 'Speed cameras', name: 'Cameras on the route', description: 'Fixed speed cameras OpenStreetMap has marked along your route.', kind: 'real', invocation: 'on demand' },
  { match: (u) => host(u, 'tomtom.com') && path(u, 'incidentDetails'), service: 'TomTom', card: 'traffic', purpose: 'Incidents nearby', name: 'Traffic incidents', description: 'Hold-ups around you.', kind: 'real', invocation: 'polled' },
  { match: (u) => host(u, 'tomtom.com'), service: 'TomTom', card: 'traffic', purpose: 'Drive time', name: 'Route with traffic', description: 'A drive’s time with live traffic.', kind: 'real', invocation: 'polled' },
  { match: (u) => u.hostname === 'routes.googleapis.com', service: 'Google Maps', card: 'traffic', purpose: 'Drive time', name: 'Google route', description: 'A drive’s time with Google’s traffic.', kind: 'real', invocation: 'polled' },
  { match: (u) => u.hostname === 'places.googleapis.com', service: 'Google Maps', card: 'traffic', purpose: 'Place search', name: 'Google place search', description: 'Finds places through Google.', kind: 'real', invocation: 'on demand' },
  { match: (u) => host(u, 'googleapis.com') && path(u, '/youtube/'), service: 'YouTube', card: 'youtube', purpose: 'Video search', name: 'YouTube search', description: 'Videos matching a search.', kind: 'real', invocation: 'on demand' },
  { match: (u) => host(u, 'project-osrm.org'), service: 'OSRM', card: 'traffic', purpose: 'Route', name: 'Route', description: 'A route between two places (keyless).', kind: 'real', invocation: 'polled' },
  { match: (u) => host(u, 'komoot.io'), service: 'Photon', card: 'traffic', purpose: 'Place search', name: 'Place search', description: 'Finds or names places.', kind: 'real', invocation: 'on demand' },
  { match: (u) => host(u, 'nominatim.openstreetmap.org'), service: 'Nominatim', card: 'commute', purpose: 'Place search', name: 'Address lookup', description: 'Turns an address into a place.', kind: 'real', invocation: 'on demand' },
  { match: (u) => host(u, 'openrouteservice.org'), service: 'OpenRouteService', card: 'commute', purpose: 'Travel time', name: 'Travel time to a stop', description: 'Walking, cycling or driving time, for the leave alert.', kind: 'real', invocation: 'polled' },

  { match: (u) => host(u, 'themoviedb.org'), service: 'TMDB', card: 'popcorn', purpose: 'Movies & TV', name: 'TMDB lookup', description: 'Movies, TV and anime details.', kind: 'real', invocation: 'on demand' },
  { match: (u) => host(u, 'unsplash.com'), service: 'Unsplash', card: '-', purpose: 'Wallpaper search', name: 'Wallpaper search', description: 'Finds wallpapers (Settings → Background).', kind: 'real', invocation: 'on demand' },
  { match: (u) => host(u, 'finance.yahoo.com'), service: 'Yahoo Finance', card: 'stocks', purpose: 'Stock quotes', name: 'Stock quotes', description: 'Prices and charts (an unofficial feed).', kind: 'fake', invocation: 'polled' },
  { match: (u) => host(u, 'espn.com'), service: 'ESPN', card: 'sports', purpose: 'Scores', name: 'Live scores', description: 'Scores and fixtures (an unofficial feed).', kind: 'fake', invocation: 'polled' },
  { match: (u) => host(u, 'duckduckgo.com'), service: 'DuckDuckGo', card: 'duckduckgo', purpose: 'Instant answer', name: 'Instant answer', description: 'A quick answer and summary.', kind: 'real', invocation: 'on demand' },
  { match: (u) => host(u, 'tavily.com'), service: 'Tavily', card: 'websearch', purpose: 'Web search', name: 'Web search', description: 'A real web search for Leaf Assistant, when you add a Tavily key.', kind: 'real', invocation: 'on demand' },
  { match: (u) => host(u, 'wikipedia.org'), service: 'Wikipedia', card: 'wikipedia', purpose: 'Articles', name: 'Wikipedia', description: 'Search and article text.', kind: 'real', invocation: 'on demand' },
  { match: (u) => host(u, 'isalman.dev'), service: 'No as a Service', card: 'no', purpose: 'A no', name: 'A fresh no', description: 'A new way to say no.', kind: 'real', invocation: 'on demand' },
  { match: (u) => host(u, 'bbci.co.uk', 'abc.net.au', 'theverge.com', 'hnrss.org', 'arstechnica.com'), service: 'News feeds', card: 'news', purpose: 'News feed', name: 'News feed', description: 'Headlines from a source you follow.', kind: 'real', invocation: 'polled' },
];

function classify(url: URL | null): Omit<Rule, 'match'> {
  if (url) {
    for (const rule of RULES) if (rule.match(url)) return rule;
  }
  const name = url?.hostname ?? 'unknown';
  return { service: name, card: '-', purpose: 'Other', name, description: 'A web request Leaf doesn’t have a label for.', kind: 'real' };
}

// ------------------------------------------------------------------ hiding secrets

const SECRET_PARAM = /(key|token|secret|auth|sig|pass|client_?id|api)/i;

/** host + path + query, with the values of key-like parameters hidden. */
export function endpointOf(raw: string): { url: URL | null; endpoint: string } {
  try {
    const url = new URL(raw);
    const params: string[] = [];
    url.searchParams.forEach((value, name) => params.push(`${name}=${SECRET_PARAM.test(name) ? '•••' : value}`));
    return { url, endpoint: `${url.hostname}${url.pathname}${params.length ? `?${params.join('&')}` : ''}` };
  } catch {
    return { url: null, endpoint: raw.slice(0, 160) };
  }
}

// ------------------------------------------------------------------ the log

const SAVED_KEY = 'canopy.connectionLog.v1';

interface LogState {
  entries: LoggedRequest[];
  add: (entry: LoggedRequest) => void;
  clear: () => void;
}

let nextId = 1;
let saveTimer: ReturnType<typeof setTimeout> | null = null;

function loadSaved(): LoggedRequest[] {
  try {
    const raw = mmkvStorage.getItem(SAVED_KEY) as string | null;
    const parsed = raw ? (JSON.parse(raw) as LoggedRequest[]) : [];
    nextId = parsed.reduce((max, e) => Math.max(max, e.id), 0) + 1;
    return parsed;
  } catch {
    return [];
  }
}

export const useRequestLog = create<LogState>()((set, get) => ({
  entries: loadSaved(),
  add: (entry) => {
    // The newest `connectionLogMax` are kept; the log can't grow past that.
    set({ entries: [...get().entries, entry].slice(-useUiStore.getState().connectionLogMax) });
    // Kept across restarts, written in one go a moment after the last request.
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try {
        mmkvStorage.setItem(SAVED_KEY, JSON.stringify(get().entries));
      } catch {
        // The log just isn't kept past this session.
      }
    }, 2500);
  },
  clear: () => {
    set({ entries: [] });
    try {
      mmkvStorage.removeItem(SAVED_KEY);
    } catch {
      // Nothing kept anyway.
    }
  },
}));

/** Whether the log is on - switching itself off once its timer has run out. */
export function loggingOn(): boolean {
  const { connectionLog, connectionLogOffAt, setConnectionLog } = useUiStore.getState();
  if (!connectionLog) return false;
  if (connectionLogOffAt !== null && Date.now() >= connectionLogOffAt) {
    setConnectionLog(false);
    return false;
  }
  return true;
}

/** About how much room the log takes (characters of its saved form - close to bytes for this text). */
export function logSize(entries: LoggedRequest[]): number {
  try {
    return JSON.stringify(entries).length;
  } catch {
    return 0;
  }
}

/** Notes a request (the wrapper's and anything made outside `fetch`). Does nothing while the log is off. */
export function recordRequest(input: {
  url: string;
  method?: string;
  startedAt: number;
  durationMs: number;
  status: number | null;
  error?: string | null;
  tag?: RequestTag | null;
  description?: string;
  /** Taken when the request started; the log takes it now if not given. */
  context?: Omit<RequestContext, 'pinned'>;
  /** Leaf Assistant started it. */
  via?: 'assistant';
}): void {
  if (!loggingOn()) return;
  const { url, endpoint } = endpointOf(input.url);
  const info = classify(url);
  const tag = input.tag ?? {};
  const via = input.via ?? tag.via;
  const service = tag.service ?? info.service;
  const purpose = tag.purpose ?? info.purpose;
  const entries = useRequestLog.getState().entries;
  let previous: LoggedRequest | undefined;
  for (let i = entries.length - 1; i >= 0; i--) {
    if (entries[i].service === service && entries[i].purpose === purpose) {
      previous = entries[i];
      break;
    }
  }
  useRequestLog.getState().add({
    id: nextId++,
    at: input.startedAt,
    name: info.name,
    description: input.description ?? info.description,
    endpoint,
    method: (input.method ?? 'GET').toUpperCase(),
    kind: info.kind,
    // Asked of the assistant, so a person's doing - not the card's own schedule.
    invocation: tag.invocation ?? (via ? 'manual' : (info.invocation ?? 'unknown')),
    service,
    purpose,
    card: tag.card ?? info.card,
    sinceLastMs: previous ? input.startedAt - previous.at : null,
    status: input.status,
    durationMs: input.durationMs,
    error: input.error ?? null,
    context: (() => {
      const base = input.context ?? snapshotContext();
      const card = tag.card ?? info.card;
      return { ...base, pinned: base.page === 'Tiles' && card !== '-' ? pinnedKind(card) : null, ...(via ? { via } : {}) };
    })(),
  });
}

// ------------------------------------------------------------------ saying what a request is for

/**
 * Requests Leaf Assistant is making right now, by the card they're for ("weather"): while its work runs, a request to that
 * card's services is marked as the assistant's. (`tagged` only covers a request made on the spot; a lookup makes several, one
 * after another.) A card polling the same service at the same moment would be marked too - rare, and only while it runs.
 */
const assistantScopes = new Map<string, number>();

/** Runs `work` (the assistant's lookup, quote or command) and marks the requests it makes to `cards`' services as the assistant's. */
export async function runAsAssistant<T>(cards: string[], work: () => T | Promise<T>): Promise<T> {
  for (const c of cards) assistantScopes.set(c, (assistantScopes.get(c) ?? 0) + 1);
  try {
    return await work();
  } finally {
    for (const c of cards) {
      const left = (assistantScopes.get(c) ?? 1) - 1;
      if (left <= 0) assistantScopes.delete(c);
      else assistantScopes.set(c, left);
    }
  }
}

const assistantAsked = (url: string): boolean => assistantScopes.size > 0 && assistantScopes.has(classify(endpointOf(url).url).card);

let pending: RequestTag | null = null;

/**
 * A card's own polling (its schedule, not a person or the assistant) for a kind of card that is archived: none on Root,
 * its saved data set aside. That data is for the assistant to read and for restoring the card - it never keeps a feed
 * going. Anything the assistant asked for, and anything on demand (a place search), is let through.
 */
function archivedPoll(url: string, tag: RequestTag | null): boolean {
  if (tag?.via === 'assistant' || assistantAsked(url)) return false;
  const info = classify(endpointOf(url).url);
  const card = tag?.card ?? info.card;
  if ((tag?.invocation ?? info.invocation) !== 'polled' || card === '-') return false;
  const root = useRootStore.getState();
  if (root.cards.some((c) => c.type === card)) return false;
  return ((root.archived as Record<string, unknown[] | undefined>)[card]?.length ?? 0) > 0;
}

/**
 * Runs `start` (which should make its request right away - before its first `await`) and tells the log what
 * that request is: `tagged({ invocation: 'manual' }, () => fetchTrainDepartures(...))`. A request made later in
 * the same async function isn't covered; it's labelled from its address instead.
 */
export function tagged<T>(tag: RequestTag, start: () => T): T {
  pending = tag;
  try {
    return start();
  } finally {
    pending = null;
  }
}

let installed = false;

/** Wraps `fetch` once. The wrapper does nothing at all while the log is off. */
export function installRequestLogging(): void {
  if (installed) return;
  installed = true;
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const tag = pending;
    pending = null;
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : (input as Request).url;
    // An archived card (deleted, its data kept) never polls: only Leaf Assistant may use what it kept.
    if (archivedPoll(url, tag)) throw new Error('That card is archived, so it isn’t asking the web for anything.');
    if (!loggingOn()) return original(input, init);
    const startedAt = Date.now();
    const context = snapshotContext();
    const method = init?.method ?? (typeof input === 'object' && 'method' in input ? (input as Request).method : 'GET');
    // Decided now, when it starts: the assistant's scope may be over by the time the answer comes back.
    const asked = tag?.via === 'assistant' || assistantAsked(url);
    try {
      const response = await original(input, init);
      recordRequest({ url, method, startedAt, durationMs: Date.now() - startedAt, status: response.status, tag, context, via: asked ? 'assistant' : undefined });
      return response;
    } catch (e) {
      recordRequest({ url, method, startedAt, durationMs: Date.now() - startedAt, status: null, error: e instanceof Error ? e.message : 'Failed', tag, context, via: asked ? 'assistant' : undefined });
      throw e;
    }
  }) as typeof fetch;
}

// ------------------------------------------------------------------ the numbers

export interface ServiceSummary {
  service: string;
  /** Requests in the last hour. */
  lastHour: number;
  total: number;
  /** Average gap between its requests across the log (ms); null with fewer than two. */
  averageGapMs: number | null;
  failures: number;
}

export interface Summary {
  /** In the last hour: all requests, and how many came while Leaf was in the background or the phone was locked / dark. */
  hour: { total: number; unseen: number };
  services: ServiceSummary[];
  /** Who made the requests in the last hour, most first. */
  consumers: { card: string; count: number; share: number }[];
}

export function summarise(entries: LoggedRequest[], now: number): Summary {
  const hourAgo = now - 3_600_000;
  const byService = new Map<string, LoggedRequest[]>();
  for (const e of entries) byService.set(e.service, [...(byService.get(e.service) ?? []), e]);
  const services: ServiceSummary[] = [...byService.entries()].map(([service, list]) => {
    const times = list.map((e) => e.at).sort((a, b) => a - b);
    return {
      service,
      lastHour: list.filter((e) => e.at >= hourAgo).length,
      total: list.length,
      averageGapMs: times.length > 1 ? (times[times.length - 1] - times[0]) / (times.length - 1) : null,
      failures: list.filter((e) => e.status === null || e.status >= 400).length,
    };
  });
  services.sort((a, b) => b.lastHour - a.lastHour || b.total - a.total);
  const recent = entries.filter((e) => e.at >= hourAgo);
  const byCard = new Map<string, number>();
  for (const e of recent) byCard.set(e.card, (byCard.get(e.card) ?? 0) + 1);
  const consumers = [...byCard.entries()]
    .map(([card, count]) => ({ card, count, share: recent.length ? count / recent.length : 0 }))
    .sort((a, b) => b.count - a.count);
  return { hour: { total: recent.length, unseen: recent.filter((e) => isUnseen(e)).length }, services, consumers };
}

/** Made while nobody could have been looking: Leaf behind another app, the phone locked, or the screen off. */
export const isUnseen = (e: LoggedRequest) => !!e.context && (e.context.app === 'background' || e.context.locked === true || e.context.screenOn === false);

/** "Tiles · card pinned", "Root", "backgrounded", "phone locked" - the context as words. */
export function contextWords(c: RequestContext | undefined): string[] {
  if (!c) return [];
  const words: string[] = [c.page === 'Tiles' && c.pinned !== null ? `Tiles (${c.pinned ? 'card pinned' : 'card not pinned'})` : c.page];
  if (c.via === 'assistant') words.push('asked by Leaf Assistant');
  if (c.app === 'background') words.push('app in background');
  else if (c.app === 'inactive') words.push('app inactive');
  if (c.locked) words.push('phone locked');
  if (c.screenOn === false) words.push('screen off');
  return words;
}

/** "850 ms", "42 s", "3 min 10 s". */
export function formatGap(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)} ms`;
  const s = ms / 1000;
  if (s < 60) return `${s < 10 ? s.toFixed(1) : Math.round(s)} s`;
  const m = Math.floor(s / 60);
  const rest = Math.round(s % 60);
  return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : rest ? `${m} min ${rest} s` : `${m} min`;
}

/** The log as plain text, to share. */
export function logAsText(entries: LoggedRequest[]): string {
  return entries
    .map((e) => {
      const t = new Date(e.at).toLocaleTimeString('en-AU', { hour12: false });
      return [
        `${t}  ${e.method} ${e.status ?? 'ERR'}  ${e.service} - ${e.purpose}`,
        `  ${e.name}: ${e.endpoint}`,
        `  while: ${contextWords(e.context).join(', ') || 'unknown'}`,
        `  ${e.kind === 'fake' ? 'Fake API' : 'Real API'} · ${e.invocation} · card ${e.card} · ${e.durationMs} ms${e.sinceLastMs != null ? ` · ${formatGap(e.sinceLastMs)} since last` : ''}${e.error ? ` · ${e.error}` : ''}`,
      ].join('\n');
    })
    .join('\n\n');
}
