import { searchTitles, type TitleHit } from '@/root/widgets/popcorn/tmdb';

/** Sites whose links are, nearly always, a film or a show. */
const WATCH_HOSTS =
  /(^|\.)(imdb\.com|themoviedb\.org|netflix\.com|disneyplus\.com|primevideo\.com|max\.com|hbomax\.com|stan\.com\.au|tv\.apple\.com|rottentomatoes\.com|letterboxd\.com|binge\.com\.au|paramountplus\.com|crunchyroll\.com|trakt\.tv)$/i;

const URL_RE = /https?:\/\/[^\s]+/gi;

interface SharedText {
  /** The words with the links taken out. */
  words: string;
  links: string[];
  /** A link to a streaming or film-database site. */
  watchLink: boolean;
}

export function splitShared(text: string): SharedText {
  const links = text.match(URL_RE) ?? [];
  const watchLink = links.some((link) => {
    try {
      return WATCH_HOSTS.test(new URL(link).hostname);
    } catch {
      return false;
    }
  });
  return { words: text.replace(URL_RE, ' ').replace(/\s+/g, ' ').trim(), links, watchLink };
}

/** The title a share is probably naming: "Watch Severance on Netflix - IMDb" → "Severance". */
function candidateTitle(words: string): string {
  return words
    .replace(/[“”"]/g, '')
    .replace(/\s*[-|–—·]\s*(imdb|netflix|rotten tomatoes|letterboxd|prime video|disney\+?|max|stan|apple tv\+?|binge|trakt|tmdb|the movie database).*$/i, '')
    .replace(/^(watch|check out|have you seen|you should watch|look at)\s+/i, '')
    .replace(/\s+(on|at|in)\s+(imdb|netflix|prime video|disney\+?|max|stan|apple tv\+?|binge|letterboxd)\b.*$/i, '')
    .replace(/\s*\((\d{4})[^)]*\)\s*$/, ' $1')
    .replace(/\s+\d{4}$/, '')
    .replace(/[.!?]+$/, '')
    .trim();
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/**
 * Does this share look like a film or a show? One TMDB search, and only when it is worth it: a link to a watch site, or a
 * short line of words (a title is rarely longer). The top hit has to match the name properly, so "buy milk" never
 * becomes a film. Null when it is not, or on any trouble.
 */
export async function guessTitle(shared: SharedText, apiKey: string | null): Promise<TitleHit | null> {
  if (!apiKey) return null;
  const query = candidateTitle(shared.words);
  const wordCount = query.split(/\s+/).filter(Boolean).length;
  if (!query || query.length > 80) return null;
  if (!shared.watchLink && (wordCount > 6 || shared.links.length > 0)) return null;
  try {
    const hits = await searchTitles(apiKey, query);
    const want = norm(query);
    // Nothing left to compare (a name in another script): anything would match.
    if (!want) return null;
    // Exact name first; for a watch link the name may sit inside the words (a tagline or a sentence).
    const exact = hits.find((hit) => norm(hit.name) === want);
    if (exact) return exact;
    if (shared.watchLink) return hits.find((hit) => norm(hit.name).length > 3 && want.includes(norm(hit.name))) ?? null;
    return null;
  } catch {
    return null;
  }
}
