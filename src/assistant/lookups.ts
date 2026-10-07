import * as Location from 'expo-location';

import { newId } from '@/utils/newId';
import { currentFix } from '@/location/locationStore';
import { definitionOf, destinationIn, explicitSearch, flightCodeIn, longestMentioned, stockQuery } from '@/assistant/specifiers';
import { searchUrl as youtubeSearchUrl, searchYouTube, videoUrl } from '@/root/widgets/youtube/api';
import { weatherPlace } from '@/assistant/actions';
import { destinationSpot } from '@/assistant/destination';
import { assistantUsesDeleted } from '@/assistant/store';
import { useRootStore, type RootCard, type WidgetType } from '@/data/rootStore';
import { serviceKey } from '@/data/connectionsStore';
import { isWidgetEnabled, WIDGETS } from '@/root/registry';
import { getRouteTimetable } from '@/native/transit';
import { busesOnRoute, describeBus } from '@/root/widgets/commute/routeFinder';
import { stopTitle, upcomingFor, useCommuteStore, visibleStops, refreshTrains, ensureTimetable, type CommuteData } from '@/root/widgets/commute/store';
import { fetchTrainDepartures, lineStations, stationLabel, TRAIN_LINES, type TrainDeparture } from '@/root/widgets/commute/trains';
import { fetchAnswer, hasAnswer, searchUrl } from '@/root/widgets/duckduckgo/api';
import { pickWord, searchPack, type DictionaryHit } from '@/native/dictionary';
import { labelOf } from '@/root/widgets/dictionary/languages';
import { fetchArticle, findArticle, firstSentence } from '@/root/widgets/wikipedia/api';
import { bestSentences, extractPage, hostOf, searchWeb } from '@/root/widgets/websearch/api';
import { fetchAircraft, fetchRoute as fetchFlightRoute, isAirborne, parseQuery } from '@/root/widgets/flight/api';
import { fetchFeed, PRESET_FEEDS } from '@/root/widgets/news/feed';
import { fetchScoreboard, LEAGUES, pickGames } from '@/root/widgets/sports/api';
import { changeOf, fetchQuote, formatPrice, searchSymbols } from '@/root/widgets/stocks/api';
import { fetchRoute, type RouteNow } from '@/root/widgets/traffic/api';
import { keyFor, origin, pickedWay, sourceOf, spotAt, trafficKeys, waysOf, type TrafficData } from '@/root/widgets/traffic/model';
import { trafficSummary } from '@/root/widgets/TrafficWidget';
import { fetchForecast, searchPlaces, type Forecast, type Place } from '@/root/widgets/weather/api';

/**
 * One-time answers without adding a card. For the kinds of card that ask the web (weather, traffic, trains,
 * news, scores, stocks) the assistant fetches the same data the card would, from the same sources, and reads it
 * - the card is never created, nothing appears on Root. What it fetches comes from WHAT YOU SAID ("traffic to
 * Fremantle", "next train from Claremont") or, when that option is on, from what deleted cards kept. With neither
 * it doesn't guess: it says it doesn't know and what to specify.
 *
 * Only runs when the question is submitted (never while typing): it goes online.
 */
export interface Looked {
  say: string;
  lines: string[];
  /** The card's data, for "Keep it as a card" - the same card, set up the same way. Null: nothing worth keeping. */
  keep: Record<string, unknown> | null;
  /** Places to open (a button each): the article it came from, DuckDuckGo's own search. */
  opens?: { label: string; url: string }[];
  /** `keep` makes a card of this kind rather than the one that was asked (a Wikipedia article answers a DuckDuckGo question). */
  keepType?: WidgetType;
  /** More of the same answer on a tap - the next paragraphs of the article. */
  readMore?: () => Promise<{ say: string; lines: string[] }>;
}

export interface Lookup {
  /** What it's looking up, for the preview ("Nairobi", "trains from Claremont"). */
  name: string;
  /** Null when it can't be answered (no such place). */
  run: () => Promise<Looked | null>;
}

/** Nothing to go on: it doesn't know, and says what would tell it. */
export interface Needs {
  needs: { say: string; lines: string[] };
}

export const isNeeds = (found: Lookup | Needs): found is Needs => 'needs' in found;

type Data = Record<string, unknown>;

/** A card that only exists in memory, so the card's own summary can read what was fetched. */
const unsaved = (type: WidgetType, data: Data): RootCard => ({ id: 'lookup', type, collapsed: false, updatedAt: Date.now(), data });

/**
 * What a DELETED card was last set up with (kept when a card is deleted, erased in Settings → Card data). Only used
 * when "Use data from cards that aren’t on Root" is on; otherwise it's as if there were none.
 */
const savedFor = (type: WidgetType): Data => (assistantUsesDeleted() ? ((useRootStore.getState().archived[type]?.[0]?.data ?? {}) as Data) : {});

const USED_DELETED = 'Using what an archived card kept - delete it in Settings → Root → Card data.';
const minutesTo = (t: number, now: number) => Math.max(0, Math.ceil((t - now) / 60_000));
const inMinutes = (t: number, now: number) => (minutesTo(t, now) <= 0 ? 'now' : `in ${minutesTo(t, now)} min`);

/** Every train station on the Transperth lines, with the lines that stop there. */
const STATIONS = (() => {
  const byName = new Map<string, { station: string; label: string; lines: string[] }>();
  for (const line of TRAIN_LINES) {
    for (const station of lineStations(line)) {
      const entry = byName.get(station) ?? { station, label: stationLabel(station), lines: [] };
      entry.lines.push(line);
      byName.set(station, entry);
    }
  }
  return [...byName.values()];
})();

/** Whether the question names a train station ("from Claremont"). */
export const namesStation = (question: string): boolean => longestMentioned(question, STATIONS, (s) => s.label) !== null;

/**
 * "Where is the 950": the route's timetable says where each bus on it should be by the clock, and the lateness live data last showed
 * for the route (if the experimental live buses are on and a stop has one) moves them along. It isn't tracking - the buses are
 * placed, not followed - so the answer says so. Transperth's own app is what follows a bus.
 */
export function busWhereLookup(code: string): Lookup {
  return {
    name: `where the ${code} is`,
    run: async () => {
      void ensureTimetable();
      const table = await getRouteTimetable(code);
      if (!table) return null;
      const now = Date.now();
      // The freshest lateness seen for this route at any stop the Commute card follows.
      let recent: { sec: number; at: number } | null = null;
      for (const entry of Object.values(useCommuteStore.getState().busLive)) {
        const seen = entry.delays?.[code];
        if (seen && now - seen.at < 10 * 60_000 && (!recent || seen.at > recent.at)) recent = seen;
      }
      const lateMs = recent ? recent.sec * 1000 : 0;
      const buses = busesOnRoute(table, now, lateMs);
      if (buses.length === 0) return { say: `No ${code} should be running right now.`, lines: ['Going by the timetable.'], keep: null };
      const lines = buses.slice(0, 5).map((b) => `To ${b.headsign || 'the end of the route'}: ${describeBus(b)}`);
      const more = buses.length > 5 ? [`And ${buses.length - 5} more on the route.`] : [];
      const how = recent ? `By the timetable, moved ${Math.abs(Math.round(recent.sec / 60))} min ${recent.sec >= 0 ? 'late' : 'early'} by live data.` : 'By the timetable - Leaf doesn’t track buses.';
      return { say: `${buses.length === 1 ? 'A' : buses.length} ${code} ${buses.length === 1 ? 'bus is' : 'buses are'} out: ${describeBus(buses[0])}`, lines: [...lines.slice(1), ...more, how], keep: null };
    },
  };
}

/** The Tavily key, when the Web Search card hasn't been switched off (Leaf → Cards) - it's that card's connection. */
const webSearchKey = () => (isWidgetEnabled('websearch') ? serviceKey('tavily') : null);

const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

/**
 * Looking something up on the web: what it is (a person, a thing, "capital of Peru"). With `article` (a question, or exactly what
 * the person asked to look up) Wikipedia goes first - its summary is the answer - then DuckDuckGo's instant answer; otherwise
 * DuckDuckGo first (it also does sums and conversions). With a Tavily key (Connections) a real web search is the last resort.
 */
export function webLookup(query: string, article: boolean): Lookup {
  const search = { label: 'Search DuckDuckGo', url: searchUrl(query) };

  const fromWikipedia = async (): Promise<Looked | null> => {
    const summary = await findArticle('en', query);
    if (!summary) return null;
    const first = firstSentence(summary.extract);
    const rest = summary.extract.slice(first.length).trim();
    const lines = [rest ? clip(rest, 320) : '', `From Wikipedia: ${summary.title}${summary.description ? ` - ${summary.description}` : ''}`].filter(Boolean);
    return {
      say: first,
      lines,
      keep: { page: { title: summary.title, description: summary.description, thumb: summary.thumb }, summary: { ...summary, key: summary.title } },
      keepType: 'wikipedia',
      readMore: async () => {
        // The rest of the article: the next paragraphs after the summary, plainly.
        const blocks = await fetchArticle('en', summary.title);
        const more = blocks.filter((b) => b.type === 'paragraph' && b.text.length > 60 && !summary.extract.includes(b.text.slice(0, 50))).slice(0, 3);
        return more.length ? { say: summary.title, lines: more.map((b) => clip(b.text, 480)) } : { say: 'That’s all the summary has.', lines: ['The full article is on Wikipedia.'] };
      },
      opens: [{ label: 'Read on Wikipedia', url: summary.url }, search],
    };
  };

  const fromDuckDuckGo = async (): Promise<Looked | null> => {
    const answer = await fetchAnswer(query);
    if (!hasAnswer(answer)) return null;
    const say = answer.answer ?? (answer.abstract ? firstSentence(answer.abstract) : (answer.heading ?? query));
    const lines: string[] = [];
    if (answer.abstract && say !== answer.abstract) lines.push(clip(answer.abstract, 300));
    if (answer.source) lines.push(`From ${answer.source} (via DuckDuckGo)`);
    for (const related of answer.related.slice(0, 2)) lines.push(clip(related.text, 120));
    return { say, lines, keep: { pending: query }, opens: answer.sourceUrl ? [{ label: `Read on ${answer.source ?? 'the source'}`, url: answer.sourceUrl }, search] : [search] };
  };

  const fromWeb = async (): Promise<Looked | null> => {
    const key = webSearchKey();
    if (!key) return null;
    const hits = await searchWeb(query, key, 5);
    if (hits.length === 0) return null;
    const best = hits[0];
    // Go inside the best result: read the page for the passages that answer the question (the page's own sentences).
    let inside: string[] = [];
    try {
      const page = await extractPage(best.url, query, key);
      if (page) inside = bestSentences(page, query, 3);
    } catch {
      // The page wouldn't open: the search snippet stands.
    }
    const others = hits.slice(1, 4);
    return {
      say: clip(inside[0] ?? firstSentence(best.snippet), 260),
      lines: [
        ...(inside.length > 1 ? inside.slice(1).map((s) => clip(s, 300)) : [clip(best.snippet, 320)]),
        `From ${hostOf(best.url)} (${inside.length ? 'read inside the page' : 'web search'} via Tavily)`,
        ...others.map((h) => `${h.title} - ${hostOf(h.url)}`),
      ],
      keep: null,
      opens: [{ label: `Read on ${hostOf(best.url)}`, url: best.url }, ...others.slice(0, 2).map((h) => ({ label: `Open ${hostOf(h.url)}`, url: h.url })), search],
    };
  };

  return {
    name: `“${query}”`,
    run: async () => {
      // "Search the web for…" goes to the real search engine when there's a key; DuckDuckGo's instant answer is the fallback.
      const order = article ? [fromWikipedia, fromDuckDuckGo, fromWeb] : webSearchKey() ? [fromWeb, fromDuckDuckGo] : [fromDuckDuckGo];
      for (const source of order) {
        try {
          const found = await source();
          if (found) return found;
        } catch {
          // That source didn't answer: the next may.
        }
      }
      return { say: `Couldn’t find “${query}”.`, lines: [webSearchKey() ? 'Wikipedia, DuckDuckGo and the web search had nothing - the full search is a tap away.' : 'Neither Wikipedia nor DuckDuckGo had anything - the full search is a tap away.'], keep: null, opens: [search] };
    },
  };
}

export function lookupFor(type: WidgetType, question: string): Lookup | Needs | null {
  const saved = savedFor(type);
  const usedSaved = Object.keys(saved).length > 0;
  const note = (lines: string[]) => (usedSaved ? [...lines, USED_DELETED] : lines);

  switch (type) {
    case 'weather': {
      const asked = weatherPlace(question);
      const savedPlace = saved.place as Place | undefined;
      if (!asked && !savedPlace) return { needs: { say: 'I don’t know where you are.', lines: ['Say a place - “weather in Perth” - or add a Weather card.'] } };
      return {
        name: asked ?? savedPlace?.name ?? 'the weather',
        run: async () => {
          const place = asked ? (await searchPlaces(asked))[0] : savedPlace;
          if (!place) return null;
          const forecast: Forecast = await fetchForecast(place);
          const data: Data = { ...(asked ? {} : saved), place, forecast };
          const toUnit = (c: number) => Math.round((data.unit as string) === 'f' ? (c * 9) / 5 + 32 : c);
          const today = forecast.daily;
          const lines = [`High ${toUnit(today.max[0])}° · low ${toUnit(today.min[0])}°`];
          if (today.rainMax?.[0] != null) lines.push(`Chance of rain ${Math.round(today.rainMax[0])}%`);
          return { say: WIDGETS.weather.summary(unsaved('weather', data)), lines: asked ? lines : note(lines), keep: data };
        },
      };
    }

    case 'commute': {
      // A station named in the question - no card needed for that.
      const named = longestMentioned(question, STATIONS, (s) => s.label);
      if (named) {
        return {
          name: `trains from ${named.label}`,
          run: async () => {
            let board: TrainDeparture[] = [];
            try {
              for (const line of named.lines.slice(0, 3)) board = board.concat(await fetchTrainDepartures(line, named.station));
            } catch {
              return { say: 'Transperth didn’t answer just now.', lines: ['Try again in a moment.'], keep: null };
            }
            const now = Date.now();
            const next = board.filter((d) => !d.cancelled && d.time >= now - 30_000).sort((a, b) => a.time - b.time).slice(0, 4);
            if (next.length === 0) return { say: `Nothing is due from ${named.label} soon.`, lines: [], keep: null };
            const where = (d: TrainDeparture) => `${d.destination}${d.platform ? ` · platform ${d.platform}` : ''}${d.status && !/on time/i.test(d.status) ? ` · ${d.status}` : ''}`;
            return {
              say: `${named.label} ${inMinutes(next[0].time, now)}`,
              lines: [where(next[0]), ...next.slice(1).map((d) => `Then ${inMinutes(d.time, now).replace('in ', '')} - ${d.destination}`)],
              keep: { stops: [{ kind: 'train', id: newId(), line: next[0].line, station: named.station }] },
            };
          },
        };
      }
      const savedStops = visibleStops(saved as unknown as CommuteData).filter((s) => s.kind === 'train').slice(0, 2);
      if (savedStops.length === 0) {
        return { needs: { say: 'I don’t know which trains you use.', lines: ['Say a station - “next train from Claremont” - or add a TransTrack card.'] } };
      }
      return {
        name: stopTitle(savedStops[0]),
        run: async () => {
          void ensureTimetable();
          await Promise.all(savedStops.map((s) => (s.kind === 'train' ? refreshTrains(s, 0) : Promise.resolve())));
          const now = Date.now();
          const lines: string[] = [];
          let say = `Nothing is due from ${stopTitle(savedStops[0])} soon.`;
          savedStops.forEach((stop, i) => {
            const next = upcomingFor(stop, useCommuteStore.getState(), now, 3);
            if (next.length === 0) return;
            if (i === 0) say = `${stopTitle(stop)} ${inMinutes(next[0].time, now)}`;
            lines.push(`${stopTitle(stop)}: ${next.map((d) => `${d.destination} ${inMinutes(d.time, now)}`).join(', ')}`);
          });
          return { say, lines: note(lines), keep: null };
        },
      };
    }

    case 'traffic': {
      const keys = trafficKeys();
      const run = async (to: { name: string; lat: number; lon: number; detail?: string }, via: TrafficData | null): Promise<Looked> => {
        const source = via ? sourceOf(via, keys) : sourceOf({} as TrafficData, keys);
        let start = via ? origin(via) : null;
        if (!start) {
          // "From here": where you are now, if Leaf may know.
          const fix = await currentFix();
          if (!fix) return { say: 'I need your location to start the drive from where you are.', lines: ['Allow location for Leaf, or say where from.'], keep: null };
          start = [fix.lat, fix.lon];
        }
        const way = via ? pickedWay(via) : { id: 'direct', via: [] as never[] };
        const stops = [start, ...way.via.map(spotAt), spotAt(to)];
        const route: RouteNow = await fetchRoute(source, keyFor(keys, source), stops);
        const kept: Data = { ...(via ?? {}), to, drives: [{ ...route, wayId: way.id }] };
        return { say: trafficSummary(unsaved('traffic', kept)), lines: [`To ${to.name}${via && waysOf(via).length > 1 ? ` · ${way.id}` : ''}`], keep: kept };
      };
      // A destination in the question - no card needed for that.
      const destination = destinationIn(question);
      if (destination) {
        return {
          name: `the drive to ${destination}`,
          run: async () => {
            // Curtin means its Bentley campus unless another is named; of several places by one name, the closest is meant.
            const spot = await destinationSpot(destination, serviceKey('google-maps'), `assistant-${Date.now()}`);
            if (!spot) return null;
            return run(spot, null);
          },
        };
      }
      const data = saved as unknown as TrafficData;
      if (!data.to) return { needs: { say: 'I don’t know where you drive.', lines: ['Say where to - “traffic to Fremantle” - or set up a Traffic card.'] } };
      const to = data.to;
      return {
        name: `your drive to ${to.name}`,
        run: async () => {
          const found = await run(to, data);
          return { ...found, lines: note(found.lines) };
        },
      };
    }

    case 'stocks': {
      const query = stockQuery(question);
      const savedSymbols = saved.symbols as string[] | undefined;
      if (!query && !savedSymbols?.length) return { needs: { say: 'Which stock?', lines: ['Say a company or ticker - “how is Apple doing?” - or add a Stocks card.'] } };
      return {
        name: query ?? (savedSymbols ?? []).slice(0, 2).join(', '),
        run: async () => {
          let symbols = (savedSymbols ?? []).slice(0, 4);
          if (query) {
            const hit = (await searchSymbols(query))[0];
            if (!hit) return null;
            symbols = [hit.symbol];
          }
          const quotes = (await Promise.all(symbols.map((s) => fetchQuote(s).catch(() => null)))).filter((q): q is NonNullable<typeof q> => !!q);
          if (quotes.length === 0) return null;
          const lines = quotes.map((q) => {
            const { percent } = changeOf(q);
            return `${q.name !== q.symbol ? `${q.name} ` : ''}${q.symbol} ${formatPrice(q.price, q.currency)} ${percent >= 0 ? '+' : ''}${percent.toFixed(1)}%`;
          });
          return { say: lines[0], lines: query ? lines.slice(1) : note(lines.slice(1)), keep: { ...(query ? {} : saved), symbols } };
        },
      };
    }

    case 'sports': {
      const named = longestMentioned(question, LEAGUES, (l) => l.name) ?? longestMentioned(question, LEAGUES, (l) => l.key);
      const league = named ?? LEAGUES.find((l) => l.key === saved.league);
      if (!league) return { needs: { say: 'Which league or team?', lines: ['Try “NBA scores” or “Premier League scores” - or add a Sports card.'] } };
      return {
        name: league.name,
        run: async () => {
          const picked = pickGames(await fetchScoreboard(league), 3);
          if (picked.length === 0) return null;
          const line = (g: (typeof picked)[number]) => `${g.away.short} ${g.state === 'pre' ? 'v' : `${g.away.score ?? '–'}–${g.home.score ?? '–'}`} ${g.home.short} · ${g.detail}`;
          return { say: line(picked[0]), lines: named ? picked.slice(1).map(line) : note(picked.slice(1).map(line)), keep: { ...(named ? {} : saved), league: league.key } };
        },
      };
    }

    case 'flight': {
      const code = flightCodeIn(question);
      const query = code ? parseQuery(code) : null;
      if (!code || !query) return { needs: { say: 'Which flight?', lines: ['Say a flight number - “where is QF72?” - or add a Flight card.'] } };
      return {
        name: code,
        run: async () => {
          const aircraft = await fetchAircraft(query);
          if (!aircraft) {
            return {
              say: `${code} isn’t in the air right now.`,
              lines: ['It isn’t on the tracker - it may be on the ground, or not have left yet.'],
              keep: { query: code, mode: 'track', departedAt: null, routeTried: false },
            };
          }
          const route = aircraft.callsign ? await fetchFlightRoute(aircraft.callsign).catch(() => null) : null;
          const data: Data = { query: code, mode: 'track', departedAt: null, routeTried: true, aircraft, route: route ?? undefined, checkedAt: Date.now() };
          const lines: string[] = [];
          if (isAirborne(aircraft)) lines.push(`${Math.round(aircraft.altitudeFt ?? 0).toLocaleString()} ft · ${Math.round(aircraft.groundSpeedKt ?? 0)} kt`);
          else lines.push('On the ground');
          const what = [aircraft.type, aircraft.registration].filter(Boolean).join(' · ');
          if (what) lines.push(what);
          if (route) lines.push(`${route.origin.city} → ${route.destination.city}`);
          return { say: WIDGETS.flight.summary(unsaved('flight', data)), lines, keep: data };
        },
      };
    }

    case 'gps': {
      return {
        name: 'where you are',
        run: async () => {
          const permission = await Location.getForegroundPermissionsAsync();
          if (!permission.granted) return { say: 'I need your location to tell you where you are.', lines: ['Allow location for Leaf - the GPS card has the button.'], keep: {} };
          const fix = await currentFix();
          if (!fix) return { say: 'I couldn’t find where you are.', lines: ['Is location switched on?'], keep: {} };
          const { lat: latitude, lon: longitude, accuracy, speed } = fix;
          let place: string | null = null;
          try {
            const [found] = await Location.reverseGeocodeAsync({ latitude, longitude });
            place = found?.street ? [found.street, found.district ?? found.city].filter(Boolean).join(', ') : (found?.district ?? found?.city ?? found?.name ?? null);
          } catch {
            // No geocoder: the coordinates will do.
          }
          const lines: string[] = [];
          if (typeof accuracy === 'number') lines.push(`Accurate to about ${Math.round(accuracy)} m${permission.android?.accuracy === 'coarse' ? ' - only approximate; the GPS card can ask for precise' : ''}`);
          if (typeof speed === 'number' && speed * 3.6 > 2.5) lines.push(`Moving at ${Math.round(speed * 3.6)} km/h`);
          return { say: place ? `You’re at ${place}` : `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`, lines, keep: {} };
        },
      };
    }

    case 'duckduckgo': {
      const query = explicitSearch(question) ?? definitionOf(question);
      if (!query) return { needs: { say: 'What should I look up?', lines: ['Say what - “who is Ada Lovelace?”, “capital of Peru” - or add a DuckDuckGo card.'] } };
      // A question (what/who/define, "capital of…") rather than "search for…": only those are Wikipedia's first.
      return webLookup(query, definitionOf(question) !== null);
    }

    case 'news': {
      // The news needs no one's settings: the default source will do.
      const url = (saved.feedUrl as string | undefined) ?? PRESET_FEEDS[0].url;
      return {
        name: 'the news',
        run: async () => {
          const feed = await fetchFeed(url);
          if (feed.items.length === 0) return null;
          return { say: feed.items[0].title, lines: feed.items.slice(1, 4).map((i) => i.title), keep: { ...saved, feedUrl: url, feed } };
        },
      };
    }

    default:
      return null;
  }
}

/**
 * YouTube, searched with the YouTube card's own key (Connections) - the same Data API search the card does. What comes
 * back is the videos' own titles and channels. Null when there's no key: the caller opens YouTube's search instead.
 */
export function youtubeLookup(query: string): Lookup | null {
  const key = serviceKey('youtube');
  if (!key) return null;
  return {
    name: `“${query}” on YouTube`,
    run: async () => {
      const videos = await searchYouTube(key, query, 5);
      if (videos.length === 0) return null;
      const line = (v: (typeof videos)[number]) => `${v.title} - ${v.channel}`;
      return {
        say: line(videos[0]),
        lines: videos.slice(1, 4).map(line),
        keep: null,
        opens: [{ label: 'Watch the first', url: videoUrl(videos[0].id) }, { label: 'See all on YouTube', url: youtubeSearchUrl(query) }],
      };
    },
  };
}

export { youtubeSearchUrl };

/** One dictionary hit as a line: "moto (noun) - fire; heat" - with how it's said when the language has another script. */
const hitLine = (hit: DictionaryHit) => `${hit.word}${hit.roman ? ` (${hit.roman})` : ''} · ${hit.pos} - ${hit.gloss}`;

/**
 * A word in a downloaded dictionary - fully offline, nothing goes online. Typing English finds the words in `language` that mean it, each
 * sense apart; `word: null` is the word of the day. `language` must be downloaded (the caller checks).
 */
export function dictionaryLookup(language: string, word: string | null): Lookup {
  const label = labelOf(language);
  return {
    name: word ? `“${word}” in ${label}` : `a ${label} word of the day`,
    run: async () => {
      if (word === null) {
        const day = Math.floor((Date.now() + 8 * 3600_000) / 86_400_000);
        const picked = await pickWord(language, day * 31, false);
        if (!picked) return null;
        return { say: `${picked.word}${picked.roman ? ` (${picked.roman})` : ''}`, lines: [picked.gloss, ...picked.more.slice(0, 2)], keep: { lang: language }, keepType: 'dictionary' };
      }
      const hits = await searchPack(language, word, 6);
      if (hits.length === 0) return null;
      // The words themselves lead the answer; every sense is on its own line.
      const [top, ...rest] = hits;
      return {
        say: `${top.word}${top.roman ? ` (${top.roman})` : ''}${top.ipa ? ` ${top.ipa}` : ''}`,
        lines: [`${top.pos} - ${top.gloss}`, ...rest.slice(0, 5).map(hitLine), 'From your offline dictionary - nothing went online'],
        keep: { lang: language, pending: word },
        keepType: 'dictionary',
      };
    },
  };
}
