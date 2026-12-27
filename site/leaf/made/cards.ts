/** What's on Root, and in Tiles, when the phone is first switched on. */
import { useBackgroundStore } from '@/data/backgroundStore';
import { usePinnedStore } from '@/data/pinnedStore';
import { useRootStore, type RootCard, type WidgetType } from '@/data/rootStore';
import { useTilesStore, type Drawer } from '@/data/tilesStore';
import { useUiStore } from '@/data/uiStore';
import { useWellbeingStore } from '@/data/wellbeingStore';
import { useAssistantStore } from '@/assistant/store';

import { drawn, pkg } from './apps';
import { wiggle } from './web';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const now = Date.now();
/** Looked up later than now, so no card thinks it's time to ask again. */
export const FRESH = now + 30 * DAY;
const midnight = new Date().setHours(0, 0, 0, 0);
const seconds = (t: number) => Math.floor(t / 1000);
const dayKey = (days: number) => new Date(midnight + days * DAY + 12 * HOUR).toISOString().slice(0, 10);

const HOURS = Array.from({ length: 168 }, (_, i) => i);
const DAYS = [0, 1, 2, 3, 4, 5, 6];
const MAX = [31, 33, 29, 26, 25, 28, 30];
const MIN = [18, 19, 18, 16, 15, 16, 17];
const RAIN = [5, 0, 10, 70, 35, 5, 0];
const temp = (hour: number) => {
  // Coldest at five in the morning, warmest at three.
  const sinceCold = (hour + 19) % 24;
  const day = Math.min(6, Math.floor(hour / 24));
  const cold = MIN[sinceCold > 10 && hour % 24 >= 15 ? Math.min(6, day + 1) : day];
  const warm = MAX[hour % 24 < 5 ? Math.max(0, day - 1) : day];
  const up = sinceCold <= 10 ? (1 - Math.cos((sinceCold / 10) * Math.PI)) / 2 : (1 + Math.cos(((sinceCold - 10) / 14) * Math.PI)) / 2;
  return Math.round((cold + (warm - cold) * up) * 10) / 10;
};
const hourNow = new Date().getHours();
const isDay = hourNow >= 5 && hourNow < 19;

const quote = (symbol: string, name: string, previousClose: number, price: number, seed: number, currency = 'AUD') => {
  const points = wiggle(previousClose, price, 60, seed);
  return { symbol, name, currency, price, previousClose, points, time: seconds(now), open: points[0], dayHigh: Math.max(...points), dayLow: Math.min(...points), volume: 1_240_000, yearHigh: price * 1.14, yearLow: price * 0.78 };
};
const side = (name: string, score: string | null, home: boolean, winner = false) => ({ id: name, name, short: name, logo: null, score, home, winner });
export const picture = (sky: string, land: string, sun: string) =>
  drawn(`<svg xmlns="http://www.w3.org/2000/svg" width="480" height="270"><rect width="480" height="270" fill="${sky}"/><circle cx="350" cy="90" r="38" fill="${sun}"/><path d="M0 190q80-60 170-20t170-10 140-20v130H0z" fill="${land}"/><path d="M0 230q120-40 240-10t240-15v65H0z" fill="#0003"/></svg>`);
const story = (title: string, snippet: string, hoursAgo: number, image: string) => ({ title, link: `https://example.com/${encodeURIComponent(title)}`, date: now - hoursAgo * HOUR, snippet, author: null, image });

export const card = (type: WidgetType, minutesAgo: number, data: Record<string, unknown> = {}, collapsed = false): RootCard => ({ id: `card_${type}`, type, collapsed, updatedAt: now - minutesAgo * 60_000, data });

/** Newest last, nearest your thumb. */
export const CARDS: RootCard[] = [
  card('no', 300, { reason: 'I’d love to, but my calendar has a flat tyre.' }, true),
  card('converter', 280, {}, true),
  card('countdown', 260, { events: [{ id: 'trip', name: 'Camping down south', date: dayKey(12) }, { id: 'gig', name: 'The Verandahs, live', date: dayKey(26) }] }),
  card('worldtime', 240, { zones: ['Australia/Perth', 'Europe/London', 'Asia/Tokyo'] }, true),
  card('sports', 96, { name: 'Local footy', league: 'afl', checkedAt: FRESH, games: [
    { id: 'a', date: new Date(now - 2 * DAY).toISOString(), state: 'post', detail: 'FT', home: side('Harbour', '84', true, true), away: side('Hills', '71', false) },
    { id: 'b', date: new Date(now + 2 * DAY).toISOString(), state: 'pre', detail: 'Sat 3:00 pm', home: side('Riverside', null, true), away: side('Harbour', null, false) },
  ] }, true),
  card('news', 42, { feedUrl: 'https://example.com/morning', sources: [{ title: 'The Morning', url: 'https://example.com/morning' }], feed: { url: 'https://example.com/morning', title: 'The Morning', fetchedAt: FRESH, items: [
    story('The beach pool is open again', 'After a winter of repairs, the first swimmers were in by six.', 1, picture('#f3c79a', '#2f6f7e', '#fff3d0')),
    story('A bakery with no phone number', 'You turn up, or you miss out. People turn up.', 3, picture('#b9d6c6', '#4b6b46', '#fff8dc')),
    story('Why the night train is back', 'Slower than flying, and that’s the point.', 6, picture('#2b2f55', '#12152b', '#f6e7b0')),
    story('The library that lends tools', 'Drills, ladders, and one very popular cake tin.', 9, picture('#e8a48b', '#7a3b2e', '#ffe9c4')),
  ] } }),
  card('stocks', 6, { symbols: ['GUM', 'REEF', 'WAVE'], checkedAt: FRESH, quotes: { GUM: quote('GUM', 'Gum Tree Paper', 41.2, 42.75, 1), REEF: quote('REEF', 'Reef Ferries', 18.9, 18.42, 4), WAVE: quote('WAVE', 'Wave Energy', 7.05, 7.31, 7) } }),
  card('screentime', 5),
  card('notes', 200, { pages: [{ id: 'p1', text: 'Camping\nTent pegs, ice, and the good chairs.\nCharge the speaker.' }, { id: 'p2', text: 'Gate code is on the fridge' }], page: 0 }, true),
  card('calendar', 30),
  card('todo', 18, { lists: [{ id: 'l1', name: '', items: [{ id: 'a', text: 'Book the ferry', done: false, at: midnight + DAY + 10 * HOUR }, { id: 'b', text: 'Water the plants', done: false }, { id: 'c', text: 'Post Nan’s parcel', done: true }] }], list: 0 }),
  card('media', 2, { autoLyrics: true }),
  card('weather', 12, {
    place: { name: 'Perth', admin: 'Western Australia', country: 'Australia', latitude: -31.95, longitude: 115.86, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone },
    forecast: {
      fetchedAt: FRESH, utcOffsetSeconds: -new Date().getTimezoneOffset() * 60, current: { temp: Math.round(temp(hourNow)), code: 1, isDay },
      hourly: { time: HOURS.map((h) => seconds(midnight + h * HOUR)), temp: HOURS.map(temp), rain: HOURS.map((h) => RAIN[Math.floor(h / 24)]), wind: HOURS.map((h) => 14 + Math.round(8 * Math.sin(h / 4))) },
      daily: { time: DAYS.map((d) => seconds(midnight + d * DAY)), max: MAX, min: MIN, code: [1, 0, 2, 61, 3, 1, 0], sunrise: DAYS.map((d) => seconds(midnight + d * DAY + 5.2 * HOUR)), sunset: DAYS.map((d) => seconds(midnight + d * DAY + 19.4 * HOUR)), uvMax: DAYS.map(() => 7), rainMax: RAIN },
    },
  }),
];

export const drawer = (id: string, name: string, iconKey: Drawer['iconKey'], apps: string[]): Drawer => ({ id, name, iconKey, packageNames: apps.map(pkg) });
export const DRAWERS: Drawer[] = [
  drawer('social', 'Social', 'social', ['Reddit', 'Gmail', 'Instagram']),
  drawer('watch', 'Watch & listen', 'entertainment', ['Spotify', 'YouTube', 'Netflix', 'Goodreads']),
  drawer('work', 'Work', 'briefcase', ['Files', 'Calendar', 'Recorder', 'Figma']),
  drawer('out', 'Out & about', 'favorites', ['Maps', 'TransTrack', 'Uber Eats']),
  drawer('money', 'Money & shops', 'finance', ['Bank', 'Wallet', 'Amazon']),
];

/** They need a map, a key, a camera or another app, none of which are here. */
const OFF: WidgetType[] = ['transtrack', 'traffic', 'gps', 'flight', 'websearch', 'duckduckgo', 'google', 'youtube', 'dictionary', 'popcorn', 'wikipedia', 'android', 'remote', 'app', 'messagereminders'];

export function switchOn(wall: string): void {
  useUiStore.setState({ onboarded: true, accent: '#e4ff3a', theme: 'dark', lastSeenVersion: '9999', settingsTourSeen: true, messageStrip: true, hidePinnedTiles: false });
  useBackgroundStore.setState({ source: 'photo', photoUri: wall });
  useRootStore.setState({ cards: CARDS, disabledWidgets: OFF });
  useTilesStore.setState({ drawers: DRAWERS });
  usePinnedStore.setState({ items: [{ id: 'pin_weather', kind: 'card', cardId: 'card_weather' }, ...['Phone', 'WhatsApp', 'Chrome', 'Spotify', 'Camera'].map((label) => ({ id: `pin_${label}`, kind: 'app' as const, packageName: pkg(label) }))] });
  useWellbeingStore.setState({ limits: { [pkg('Instagram')]: { mode: 'gentle', minutes: 30, waitSeconds: 5, windowMinutes: 2 } } });
  useAssistantStore.setState({ enabled: true });
}
