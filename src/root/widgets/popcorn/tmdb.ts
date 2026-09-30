/**
 * The Movie Database (TMDB), with your own key - movies, TV and anime (TMDB
 * files anime as animated TV / movies; it's spotted as Japanese animation).
 * This product uses the TMDB API but is not endorsed or certified by TMDB.
 */

const API = 'https://api.themoviedb.org/3';
const IMAGES = 'https://image.tmdb.org/t/p';
const TIMEOUT_MS = 15_000;
/** TMDB's genre id for Animation. */
const ANIMATION = 16;

/** TMDB's approved short logo (blue), for the attribution. */
export const TMDB_LOGO = 'https://www.themoviedb.org/assets/v4/logos/v2/blue_short-8e7b30f73a4020692ccca9c88bafe5dcb6f8a62a4c6bc55cd9ba82bb2cd95f6c.svg';
export const TMDB_URL = 'https://www.themoviedb.org';
export const TMDB_NOTICE = 'This product uses the TMDB API but is not endorsed or certified by TMDB.';

export type MediaType = 'movie' | 'tv';

/** A search hit. */
export interface TitleHit {
  key: string;
  type: MediaType;
  id: number;
  name: string;
  year: string;
  poster: string | null;
  rating: number;
  anime: boolean;
  overview: string;
}

/** Someone in the cast. */
export interface CastMember {
  name: string;
  character: string;
  photo: string | null;
}

/** One episode of a season. */
export interface EpisodeInfo {
  episode: number;
  name: string;
  overview: string;
  airDate: string;
  still: string | null;
  runtime: number | null;
  /** TMDB's rating out of 10; 0 when there are no votes yet. */
  rating?: number;
}

/** A season in full: its overview and every episode's name and overview. */
export interface SeasonInfo {
  season: number;
  name: string;
  overview: string;
  airDate: string;
  poster: string | null;
  episodes: EpisodeInfo[];
  fetchedAt: number;
}

/** Everything the card shows about a title. */
export interface TitleDetails extends TitleHit {
  backdrop: string | null;
  tagline: string;
  genres: string[];
  votes: number;
  /** Minutes (a movie, or a typical episode). */
  runtime: number | null;
  /** TV: episodes in each season, season 1 first (specials left out). */
  seasons: number[];
  /** "Returning Series", "Ended", "Released"… */
  status: string;
  /** TV: the next episode due, if TMDB knows one. */
  nextEpisode: { season: number; episode: number; airDate: string; name: string } | null;
  /** Where it streams in your region (subscription services). */
  providers: string[];
  /** The main cast, billing order. */
  cast: CastMember[];
}

/** How many of the cast to keep. */
const CAST_COUNT = 15;

export const titleKey = (type: MediaType, id: number) => `${type}:${id}`;

/** A poster / backdrop at a TMDB size ("w185", "w342", "w780"). */
export const imageUrl = (path: string | null, size: string) => (path ? `${IMAGES}/${size}${path}` : null);

/** Either kind of key works: the long read-access token as a Bearer, or the short v3 key as a parameter. */
async function tmdb<T>(apiKey: string, path: string, params: Record<string, string> = {}): Promise<T> {
  const bearer = apiKey.length > 40 && apiKey.includes('.');
  const query = new URLSearchParams({ ...params, ...(bearer ? {} : { api_key: apiKey }) });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(`${API}${path}?${query.toString()}`, {
      headers: { Accept: 'application/json', ...(bearer ? { Authorization: `Bearer ${apiKey}` } : {}) },
      signal: controller.signal,
    });
    const body = (await response.json().catch(() => ({}))) as T & { status_message?: string };
    if (!response.ok) throw new Error(response.status === 401 ? 'TMDB didn’t accept the key' : (body.status_message ?? `TMDB: HTTP ${response.status}`));
    return body;
  } finally {
    clearTimeout(timer);
  }
}

interface RawHit {
  id: number;
  media_type?: string;
  title?: string;
  name?: string;
  release_date?: string;
  first_air_date?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  vote_average?: number;
  vote_count?: number;
  genre_ids?: number[];
  genres?: { id: number; name: string }[];
  original_language?: string;
  overview?: string;
}

function toHit(raw: RawHit, type: MediaType): TitleHit {
  const genreIds = raw.genre_ids ?? raw.genres?.map((g) => g.id) ?? [];
  return {
    key: titleKey(type, raw.id),
    type,
    id: raw.id,
    name: raw.title ?? raw.name ?? 'Untitled',
    year: (raw.release_date ?? raw.first_air_date ?? '').slice(0, 4),
    poster: raw.poster_path ?? null,
    rating: Math.round((raw.vote_average ?? 0) * 10) / 10,
    anime: genreIds.includes(ANIMATION) && raw.original_language === 'ja',
    overview: raw.overview ?? '',
  };
}

/** Movies and shows matching `query`, most popular first (people left out). */
export async function searchTitles(apiKey: string, query: string): Promise<TitleHit[]> {
  const body = await tmdb<{ results?: RawHit[] }>(apiKey, '/search/multi', { query, include_adult: 'false' });
  return (body.results ?? [])
    .filter((r) => r.media_type === 'movie' || r.media_type === 'tv')
    .map((r) => toHit(r, r.media_type as MediaType));
}

interface RawDetails extends RawHit {
  tagline?: string;
  runtime?: number | null;
  episode_run_time?: number[];
  status?: string;
  seasons?: { season_number: number; episode_count: number }[];
  next_episode_to_air?: { season_number: number; episode_number: number; air_date: string; name: string } | null;
  'watch/providers'?: { results?: Record<string, { flatrate?: { provider_name: string }[] }> };
  credits?: { cast?: { name: string; character?: string; profile_path?: string | null; order?: number }[] };
  /** TV: everyone across all seasons, with their roles. */
  aggregate_credits?: { cast?: { name: string; roles?: { character?: string; episode_count?: number }[]; profile_path?: string | null; order?: number }[] };
}

/** A title in full, with where it streams in `region` (two-letter code). */
export async function fetchDetails(apiKey: string, type: MediaType, id: number, region: string): Promise<TitleDetails> {
  const credits = type === 'tv' ? 'aggregate_credits' : 'credits';
  const raw = await tmdb<RawDetails>(apiKey, `/${type}/${id}`, { append_to_response: `watch/providers,${credits}` });
  const next = raw.next_episode_to_air;
  const cast: CastMember[] =
    type === 'tv'
      ? (raw.aggregate_credits?.cast ?? []).slice(0, CAST_COUNT).map((c) => ({
          name: c.name,
          // Their biggest role in it.
          character: [...(c.roles ?? [])].sort((a, b) => (b.episode_count ?? 0) - (a.episode_count ?? 0))[0]?.character ?? '',
          photo: c.profile_path ?? null,
        }))
      : (raw.credits?.cast ?? []).slice(0, CAST_COUNT).map((c) => ({ name: c.name, character: c.character ?? '', photo: c.profile_path ?? null }));
  return {
    ...toHit(raw, type),
    backdrop: raw.backdrop_path ?? null,
    tagline: raw.tagline ?? '',
    genres: (raw.genres ?? []).map((g) => g.name),
    votes: raw.vote_count ?? 0,
    runtime: raw.runtime ?? raw.episode_run_time?.[0] ?? null,
    seasons: (raw.seasons ?? [])
      .filter((s) => s.season_number > 0)
      .sort((a, b) => a.season_number - b.season_number)
      .map((s) => s.episode_count),
    status: raw.status ?? '',
    nextEpisode: next ? { season: next.season_number, episode: next.episode_number, airDate: next.air_date, name: next.name } : null,
    providers: (raw['watch/providers']?.results?.[region.toUpperCase()]?.flatrate ?? []).map((p) => p.provider_name),
    cast,
  };
}

interface RawSeason {
  season_number?: number;
  name?: string;
  overview?: string;
  air_date?: string | null;
  poster_path?: string | null;
  episodes?: {
    episode_number: number;
    name?: string;
    overview?: string;
    air_date?: string | null;
    still_path?: string | null;
    runtime?: number | null;
    vote_average?: number;
  }[];
}

/** A TV season: its overview, and each episode's name and overview. */
export async function fetchSeason(apiKey: string, id: number, season: number): Promise<SeasonInfo> {
  const raw = await tmdb<RawSeason>(apiKey, `/tv/${id}/season/${season}`);
  return {
    season: raw.season_number ?? season,
    name: raw.name ?? `Season ${season}`,
    overview: raw.overview ?? '',
    airDate: raw.air_date ?? '',
    poster: raw.poster_path ?? null,
    episodes: (raw.episodes ?? []).map((e) => ({
      episode: e.episode_number,
      name: e.name ?? `Episode ${e.episode_number}`,
      overview: e.overview ?? '',
      airDate: e.air_date ?? '',
      still: e.still_path ?? null,
      runtime: e.runtime ?? null,
      rating: Math.round((e.vote_average ?? 0) * 10) / 10,
    })),
    fetchedAt: Date.now(),
  };
}
