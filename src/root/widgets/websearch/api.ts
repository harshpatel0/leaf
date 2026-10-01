/** Which service answers a web search. Each needs its own key (Settings → Connections). */
export type Provider = 'serper' | 'tavily';

export const PROVIDERS: { id: Provider; name: string; note: string }[] = [
  { id: 'tavily', name: 'Tavily', note: '1,000 free searches a month' },
  { id: 'serper', name: 'Serper', note: 'Google’s results - 2,500 free searches, once' },
];

/** One web result. */
export interface WebResult {
  title: string;
  url: string;
  /** The site it's on, without "www.". */
  host: string;
  snippet: string;
}

export const searchUrl = (query: string) => `https://duckduckgo.com/?q=${encodeURIComponent(query)}`;

function hostOf(url: string): string {
  const match = /^https?:\/\/([^/?#]+)/i.exec(url);
  return (match?.[1] ?? url).replace(/^www\./i, '');
}

const clean = (text: string | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();

/** Turns a failed response into something worth showing. */
function failure(provider: string, status: number): Error {
  if (status === 401 || status === 403) return new Error(`${provider} didn’t accept that key`);
  if (status === 429 || status === 432 || status === 433) return new Error(`${provider}’s search allowance is used up`);
  if (status === 400) return new Error(`${provider} says it has no credits left`);
  return new Error(`${provider} didn’t answer`);
}

async function searchSerper(key: string, query: string, count: number): Promise<WebResult[]> {
  const res = await fetch('https://google.serper.dev/search', {
    method: 'POST',
    headers: { 'X-API-KEY': key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ q: query, num: count }),
  });
  if (!res.ok) throw failure('Serper', res.status);
  const json = (await res.json()) as { organic?: { title?: string; link?: string; snippet?: string }[] };
  return (json.organic ?? []).flatMap((item) =>
    item.link && item.title ? [{ title: clean(item.title), url: item.link, host: hostOf(item.link), snippet: clean(item.snippet) }] : [],
  );
}

async function searchTavily(key: string, query: string, count: number): Promise<WebResult[]> {
  const res = await fetch('https://api.tavily.com/search', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, max_results: count, search_depth: 'basic' }),
  });
  if (!res.ok) throw failure('Tavily', res.status);
  const json = (await res.json()) as { results?: { title?: string; url?: string; content?: string }[] };
  return (json.results ?? []).flatMap((item) =>
    item.url && item.title
      ? [{ title: clean(item.title), url: item.url, host: hostOf(item.url), snippet: clean(item.content).slice(0, 220) }]
      : [],
  );
}

/** Web results for `query` from the chosen provider. */
export function searchWeb(provider: Provider, key: string, query: string, count = 8): Promise<WebResult[]> {
  return provider === 'tavily' ? searchTavily(key, query, count) : searchSerper(key, query, count);
}
