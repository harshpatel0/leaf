const HEADERS = {
  // Wikimedia asks every client to say who it is.
  'Api-User-Agent': 'Leaf-launcher/1.1 (personal Android launcher)',
  Accept: 'application/json',
};

/** A page in the search results. */
export interface WikiPage {
  /** The page's title, which is also what the other calls take. */
  title: string;
  description: string | null;
  thumb: string | null;
}

/** A page's summary: the lead picture, a line describing it, and its opening paragraph. */
export interface WikiSummary extends WikiPage {
  extract: string;
  image: string | null;
  url: string;
}

/** A piece of a full article, in reading order. */
export type WikiBlock =
  | { type: 'heading'; text: string }
  | { type: 'subheading'; text: string }
  | { type: 'paragraph'; text: string };

const host = (lang: string) => `https://${/^[a-z-]{2,12}$/i.test(lang) ? lang.toLowerCase() : 'en'}.wikipedia.org`;
const https = (url: string | undefined | null) => (url ? (url.startsWith('//') ? `https:${url}` : url) : null);
const slug = (title: string) => encodeURIComponent(title.replace(/ /g, '_'));

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { headers: HEADERS });
  if (!res.ok) throw new Error(res.status === 404 ? 'Wikipedia has no page for that' : 'Wikipedia didn’t answer');
  return (await res.json()) as T;
}

export const pageUrl = (lang: string, title: string) => `${host(lang)}/wiki/${slug(title)}`;

/** Pages matching `query`, best first. */
export async function searchWikipedia(lang: string, query: string, limit = 8): Promise<WikiPage[]> {
  const json = await getJson<{ pages?: { title?: string; description?: string | null; thumbnail?: { url?: string } | null }[] }>(
    `${host(lang)}/w/rest.php/v1/search/page?q=${encodeURIComponent(query)}&limit=${limit}`,
  );
  return (json.pages ?? []).flatMap((page) =>
    page.title ? [{ title: page.title, description: page.description ?? null, thumb: https(page.thumbnail?.url) }] : [],
  );
}

interface SummaryResponse {
  title?: string;
  description?: string;
  extract?: string;
  thumbnail?: { source?: string };
  originalimage?: { source?: string };
  content_urls?: { desktop?: { page?: string } };
}

function toSummary(lang: string, json: SummaryResponse): WikiSummary {
  const title = json.title ?? '';
  return {
    title,
    description: json.description ?? null,
    thumb: https(json.thumbnail?.source),
    extract: json.extract ?? '',
    image: https(json.originalimage?.source ?? json.thumbnail?.source),
    url: json.content_urls?.desktop?.page ?? pageUrl(lang, title),
  };
}

export async function fetchSummary(lang: string, title: string): Promise<WikiSummary> {
  return toSummary(lang, await getJson<SummaryResponse>(`${host(lang)}/api/rest_v1/page/summary/${slug(title)}`));
}

/** A random article's summary. */
export async function fetchRandom(lang: string): Promise<WikiSummary> {
  return toSummary(lang, await getJson<SummaryResponse>(`${host(lang)}/api/rest_v1/page/random/summary`));
}

/** Sections that are lists of links and citations, not something to read. */
const SKIP_SECTIONS =
  /^(see also|references|notes|footnotes|external links|further reading|sources|bibliography|citations|works cited|explanatory notes|literature)$/i;

/**
 * The whole article as plain text, split into headings and paragraphs. Wikipedia's text extract
 * marks sections with `== Heading ==` (and `=== Sub ===`) lines.
 */
export async function fetchArticle(lang: string, title: string): Promise<WikiBlock[]> {
  const json = await getJson<{ query?: { pages?: Record<string, { extract?: string }> } }>(
    `${host(lang)}/w/api.php?action=query&prop=extracts&explaintext=1&exsectionformat=wiki&redirects=1&format=json&titles=${encodeURIComponent(title)}`,
  );
  const text = Object.values(json.query?.pages ?? {})[0]?.extract ?? '';
  const blocks: WikiBlock[] = [];
  let skipping = false;
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const heading = /^(={2,6})\s*(.+?)\s*\1$/.exec(line);
    if (heading) {
      const level = heading[1].length;
      if (level === 2) skipping = SKIP_SECTIONS.test(heading[2]);
      if (!skipping) blocks.push({ type: level === 2 ? 'heading' : 'subheading', text: heading[2] });
      continue;
    }
    if (!skipping) blocks.push({ type: 'paragraph', text: line });
  }
  return blocks;
}

/** One "on this day" event: what happened, which year, and the article about it (if it links one). */
export interface TodayEvent {
  year: number;
  text: string;
  page: WikiPage | null;
}

/** Wikipedia's day: the featured article and what happened on this date in history. */
export interface Today {
  /** The local date it was fetched for, "YYYY-MM-DD" - a new day fetches a new one. */
  day: string;
  featured: WikiSummary | null;
  events: TodayEvent[];
}

type FeedPage = SummaryResponse & { titles?: { normalized?: string } };

/** Today's featured article and the day's events, from Wikipedia's daily feed (one call, roughly 400 KB). */
export async function fetchToday(lang: string, date: Date): Promise<Today> {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const json = await getJson<{
    tfa?: FeedPage;
    onthisday?: { year?: number; text?: string; pages?: FeedPage[] }[];
  }>(`${host(lang)}/api/rest_v1/feed/featured/${y}/${m}/${d}`);

  const named = (page: FeedPage): SummaryResponse => ({ ...page, title: page.titles?.normalized ?? page.title });
  const events: TodayEvent[] = (json.onthisday ?? []).flatMap((event) => {
    if (!event.text || typeof event.year !== 'number') return [];
    const first = event.pages?.[0];
    const summary = first ? toSummary(lang, named(first)) : null;
    const page = summary?.title ? { title: summary.title, description: summary.description, thumb: summary.thumb } : null;
    return [{ year: event.year, text: event.text, page }];
  });
  return {
    day: `${y}-${m}-${d}`,
    featured: json.tfa ? toSummary(lang, named(json.tfa)) : null,
    events: events.slice(0, 12),
  };
}
