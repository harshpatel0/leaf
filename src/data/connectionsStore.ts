import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { useRootStore, type WidgetType } from '@/data/rootStore';
import { mmkvStorage } from '@/data/storage';

/**
 * Connections: keys for outside services, kept once and shared by every card
 * (and Background's Unsplash search) that uses them (Settings → Root →
 * Connections) - so two Traffic cards, or Traffic and Commute, don't each
 * need the Google Maps key typed in.
 */
export type ServiceId = 'google-maps' | 'openrouteservice' | 'tomtom' | 'tmdb' | 'unsplash' | 'youtube' | 'genius' | 'tavily';

/** Where a key is used: a Root card, or Settings → Background. */
export type ServiceUse = WidgetType | 'background';

export interface Service {
  id: ServiceId;
  name: string;
  /** What it adds, card by card. */
  uses: { card: ServiceUse; what: string }[];
  /** Where to get a key, and what to switch on. */
  howTo: string;
  url: string;
  placeholder: string;
}

export const SERVICES: Service[] = [
  {
    id: 'tomtom',
    name: 'TomTom',
    uses: [{ card: 'traffic', what: 'live traffic, the best time to leave, hold-ups near you and the traffic layer on the map' }],
    howTo: 'Free - make an account at developer.tomtom.com and copy the key it gives you. The free tier covers a day of use many times over.',
    url: 'https://developer.tomtom.com',
    placeholder: 'Free key',
  },
  {
    id: 'google-maps',
    name: 'Google Maps',
    uses: [
      { card: 'traffic', what: 'Google’s traffic on your drive and Google’s own place search' },
    ],
    howTo: 'A Google Maps Platform key (console.cloud.google.com) with the Routes API on, and Places API (New) for place search. Google bills each lookup past its free allowance.',
    url: 'https://console.cloud.google.com/google/maps-apis',
    placeholder: 'API key',
  },
  {
    id: 'openrouteservice',
    name: 'OpenRouteService',
    uses: [{ card: 'commute', what: 'real walking, cycling and driving routes to your stop for the leave alert (without it the time is estimated from distance)' }],
    howTo: 'Free - openrouteservice.org → sign up → Request a token (Free plan). About 2,000 routes a day, no credit card.',
    url: 'https://openrouteservice.org/dev/#/signup',
    placeholder: 'Free token',
  },
  {
    id: 'tmdb',
    name: 'TMDB',
    uses: [{ card: 'popcorn', what: 'movies, TV and anime: lookups, where to stream, cast and seasons' }],
    howTo: 'Free - themoviedb.org → Settings → API. The API read access token or the API key both work.',
    url: 'https://www.themoviedb.org/settings/api',
    placeholder: 'Read access token or API key',
  },
  {
    id: 'unsplash',
    name: 'Unsplash',
    uses: [{ card: 'background', what: 'search Unsplash for a background, or set one as the phone’s wallpaper' }],
    howTo: 'Free - unsplash.com/developers → New Application, then copy its Access Key (not the Secret key).',
    url: 'https://unsplash.com/oauth/applications',
    placeholder: 'Access Key',
  },
  {
    id: 'youtube',
    name: 'YouTube',
    uses: [{ card: 'youtube', what: 'search results right in the card - thumbnails, titles and channels' }],
    howTo: 'Free - console.cloud.google.com → a new project → turn on “YouTube Data API v3” → Credentials → Create credentials → API key. The free allowance covers about a hundred searches a day.',
    url: 'https://console.cloud.google.com/apis/library/youtube.googleapis.com',
    placeholder: 'API key',
  },
  {
    id: 'genius',
    name: 'Genius',
    uses: [{ card: 'media', what: 'a short overview of the song that’s playing, under its lyrics (the lyrics themselves need no key)' }],
    howTo: 'Free - genius.com/api-clients → New API Client (any name and URL) → Generate Access Token, and paste the Client Access Token.',
    url: 'https://genius.com/api-clients',
    placeholder: 'Client access token',
  },
  {
    id: 'tavily',
    name: 'Tavily',
    uses: [{ card: 'websearch', what: 'the Web Search card, and a real web search for Leaf Assistant when Wikipedia and DuckDuckGo have nothing (page snippets, never written by an AI)' }],
    howTo: 'Free - app.tavily.com → sign up (no card) → copy the API key. 1,000 searches a month, refilled monthly; Leaf spends one per question it can’t answer any other way.',
    url: 'https://app.tavily.com',
    placeholder: 'tvly-…',
  },
];

interface ConnectionsState {
  keys: Partial<Record<ServiceId, string>>;
  /** Keys once kept on each card have been moved here. */
  adopted: boolean;
  setKey: (id: ServiceId, key: string) => void;
  /** The key each service last accepted: a key that matches is good for good and is never tested again. */
  verified: Partial<Record<ServiceId, string>>;
  markVerified: (id: ServiceId, key: string) => void;
}

export const useConnectionsStore = create<ConnectionsState>()(
  persist(
    (set) => ({
      keys: {},
      adopted: false,
      verified: {},
      markVerified: (id, key) => set((state) => ({ verified: { ...state.verified, [id]: key.trim() } })),
      setKey: (id, key) => set((state) => ({ keys: { ...state.keys, [id]: key.trim() || undefined } })),
    }),
    {
      name: 'canopy.connections',
      storage: createJSONStorage(() => mmkvStorage),
    },
  ),
);

/** A service's key, or null - for code outside React. */
export function serviceKey(id: ServiceId): string | null {
  return useConnectionsStore.getState().keys[id] || null;
}

/** A service's key, or null. */
export function useServiceKey(id: ServiceId): string | null {
  return useConnectionsStore((state) => state.keys[id] || null);
}

/**
 * Once: keys typed into cards before Connections existed move here (the
 * first one found for each service), and come off the cards.
 */
export function adoptCardKeys(): void {
  const connections = useConnectionsStore.getState();
  if (connections.adopted) return;
  const found: Partial<Record<ServiceId, string>> = {};
  const take = (id: ServiceId, value: unknown) => {
    if (typeof value === 'string' && value.trim() && !found[id]) found[id] = value.trim();
  };
  for (const card of useRootStore.getState().cards) {
    const data = card.data as Record<string, unknown>;
    if (card.type === 'commute') take('google-maps', data.mapsKey);
    if (card.type === 'traffic') {
      take('tomtom', data.tomtomKey);
      take('google-maps', data.googleKey);
    }
    if (card.type === 'popcorn') take('tmdb', data.apiKey);
  }
  useConnectionsStore.setState((state) => ({ keys: { ...found, ...state.keys }, adopted: true }));
  // Off the cards, without touching their "updated" stamps.
  const drop = (type: WidgetType) => ['mapsKey', 'tomtomKey', 'googleKey', ...(type === 'popcorn' ? ['apiKey'] : [])];
  useRootStore.setState((state) => ({
    cards: state.cards.map((card) => {
      const data = { ...card.data };
      const had = drop(card.type).filter((k) => k in data);
      had.forEach((k) => delete data[k]);
      return had.length ? { ...card, data } : card;
    }),
  }));
}
