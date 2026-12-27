/** The cards the phone in the page leaves out, as they need a key, a map or a search. Here there's something made up in each. */
import { useConnectionsStore } from '@/data/connectionsStore';
import { PageId } from '@/consts/pages';
import { useRootStore, type RootCard, type WidgetType } from '@/data/rootStore';
import { useUiStore } from '@/data/uiStore';
import { useLocationStore } from '@/location/locationStore';

import { foundYou } from './answers';
import { card, CARDS, FRESH, picture } from './cards';

const HOUR = 3_600_000;
const now = Date.now();

const title = (id: number, type: 'tv' | 'movie', name: string, year: string, rating: number, genres: string[], overview: string, list: string, more: Record<string, unknown> = {}) => ({
  key: `${type}:${id}`, id, type, name, year, rating, genres, overview, list, poster: null, backdrop: null, anime: false, tagline: '', votes: 900, runtime: 48, seasons: type === 'tv' ? [8, 8] : [],
  status: '', nextEpisode: null, providers: [], cast: [], addedAt: now, touchedAt: now - id, fetchedAt: FRESH, ...more,
});
const page = (name: string, description: string) => ({ key: name, title: name, description, thumb: null, thumbnail: null });
const road = { label: 'On the way', at: [-31.95, 115.86], now: { temp: 24, code: 1, isDay: true }, hours: Array.from({ length: 12 }, (_, i) => ({ time: now + i * HOUR, code: 1, rain: 0, visibility: 20_000, gust: 20, temp: 24 })) };

const REST: RootCard[] = [
  card('popcorn', 9, { titles: [
    title(1, 'tv', 'The Long Paddock', '2025', 8.4, ['Drama', 'Mystery'], 'A shearer, a missing ute, and a town that saw nothing.', 'watching', {
      progress: { season: 1, episode: 4 }, seasonInfo: { 1: { season: 1, name: 'Season 1', overview: '', airDate: '', poster: null, fetchedAt: FRESH, episodes: Array.from({ length: 8 }, (_, i) => ({ episode: i + 1, name: ['Dust', 'The Gate', 'Dry Creek', 'Headlights', 'What Nan Saw', 'Rain', 'The Ute', 'Home'][i], overview: 'Someone left the headlights on, and it wasn’t Kev.', airDate: '', still: null, runtime: 48 })) } },
    }),
    title(2, 'movie', 'Low Tide', '2024', 7.6, ['Comedy'], '', 'watchlist'), title(3, 'movie', 'Nine Lamingtons', '2023', 7.9, ['Family'], '', 'watched'),
  ] }, true),
  card('gps', 0),
  card('flight', 1, { query: 'LEAF1', showMap: false }),
  card('traffic', 3, {
    name: 'Work', from: { name: 'Home', lat: -31.98, lon: 115.78 }, to: { name: 'Work', lat: -31.95, lon: 115.86 }, mapMode: 'off',
    drives: [{ wayId: 'direct', fetchedAt: FRESH, source: 'tomtom', via: 'Beach Road', seconds: 1380, freeSeconds: 1080, meters: 14_200, runs: [], jams: [{ kind: 'roadworks', delaySeconds: 180, speedKmh: 35 }] }],
    outlook: { wayId: 'direct', fetchedAt: FRESH, points: Array.from({ length: 13 }, (_, i) => ({ at: now + i * 20 * 60_000, seconds: 1380 + Math.round(420 * Math.sin(i / 2.4)), freeSeconds: 1080 })) },
    weather: { fetchedAt: FRESH, spots: [road] },
  }),
  card('timer', 1, { durationMs: 25 * 60_000, endsAt: now + 18.4 * 60_000 }),
  card('stopwatch', 1, { startedAt: now - 83_000, accumulatedMs: 0, laps: [41_200], half: true }),
  card('calculator', 7, { expr: '84×1.1÷4' }),
  card('pocket', 25, { items: [{ id: 'a', text: 'Wi-Fi at the shack: ask Jo', at: now - HOUR }, { id: 'b', text: 'Banana bread: 3 bananas, 180°, 50 min', at: now - 5 * HOUR }] }),
  card('google', 60, { recent: ['how long to boil an egg', 'tide times', 'is it bin night'].map((q, i) => ({ q, at: now - (i + 1) * HOUR })) }),
  card('youtube', 50, { recent: [{ q: 'sharpen a knife', at: now - HOUR }], results: { q: 'sharpen a knife', at: now, items: [
    { key: 'a', title: 'Sharpen any knife in five minutes', sub: 'Shed Skills', thumb: picture('#8fa9b8', '#33424c', '#e8eef2'), url: 'https://example.com/a' },
    { key: 'b', title: 'You’re holding it wrong', sub: 'Kitchen Basics', thumb: picture('#d9b48f', '#6b4128', '#fff1dc'), url: 'https://example.com/b' },
  ] } }),
  card('duckduckgo', 33, { result: { q: 'quokka', at: now, answer: { answer: null, heading: 'Quokka', abstract: 'A small wallaby about the size of a cat. It lives mostly on islands off Western Australia, and doesn’t mind a photo.', source: 'Made-up Encyclopaedia', sourceUrl: 'https://example.com', image: null, related: [] } } }),
  card('wikipedia', 45, { today: { day: '', date: '', featured: null, events: [] }, page: page('Boab', 'Tree of the Kimberley'), summary: { ...page('Boab', 'Tree of the Kimberley'), image: picture('#eab676', '#8a4b2a', '#fff0c9'), extract: 'The boab is a tree with a swollen trunk that holds water through the dry. Some are thought to be more than a thousand years old.' } }),
  card('dictionary', 70, { lang: 'Italian' }),
  card('websearch', 15, { result: { q: 'best time to plant tomatoes', at: now, hits: [
    { title: 'When to plant tomatoes', url: 'https://example.com/tomatoes', text: 'Once the nights stay above ten degrees.', snippet: 'Once the nights stay above ten degrees.', content: 'Once the nights stay above ten degrees.', score: 0.9 },
  ] } }),
];

/** Opened out here, though the phone has them folded. */
const OPEN: WidgetType[] = ['converter', 'sports', 'notes'];
const HALF: WidgetType[] = ['timer', 'stopwatch'];

export function layOut(): void {
  foundYou();
  useLocationStore.setState({ fix: { lat: -31.95, lon: 115.86, speed: 14.6, heading: 20, accuracy: 4, altitude: 18, at: now }, place: 'Harbour Street' });
  // Only so the cards know they have one. Nothing here can use it (web.ts).
  useConnectionsStore.setState({ keys: { tmdb: 'made-up', tomtom: 'made-up', youtube: 'made-up', tavily: 'made-up' } });
  useRootStore.setState({
    disabledWidgets: [],
    cards: [...CARDS, ...REST].map((one) => ({ ...one, collapsed: OPEN.includes(one.type) ? false : one.collapsed, data: { ...one.data, half: HALF.includes(one.type) } })),
  });
  useUiStore.setState({ currentPage: PageId.Root, nearPage: PageId.Root, settledPage: PageId.Root });
}
