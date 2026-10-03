import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { mmkvStorage } from '@/data/storage';

/** One web page Tavily found: its address and the part of it that matches the question. */
export interface WebHit {
  title: string;
  url: string;
  snippet: string;
  /** How well Tavily thinks the page matches (0 to 1). */
  score: number;
}

/** Tavily's free plan: this many searches a month, refilled monthly, no card. */
export const FREE_SEARCHES = 1000;

const monthOf = (at: number) => {
  const d = new Date(at);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

interface UsageState {
  month: string;
  count: number;
  bump: () => void;
}

/** Searches made from this phone this month - Tavily keeps the real count; this is so the card can say how many are used. */
export const useSearchUsage = create<UsageState>()(
  persist(
    (set, get) => ({
      month: monthOf(Date.now()),
      count: 0,
      bump: () => {
        const month = monthOf(Date.now());
        set(get().month === month ? { count: get().count + 1 } : { month, count: 1 });
      },
    }),
    { name: 'canopy.websearch.usage', storage: createJSONStorage(() => mmkvStorage) },
  ),
);

/** Searches used this month (0 once a new month has begun). */
export const usedThisMonth = (state: UsageState) => (state.month === monthOf(Date.now()) ? state.count : 0);

/**
 * A real web search (Tavily). Only the pages' own snippets are used - `include_answer` is left off, so nothing here is
 * written by a model. A search costs one credit.
 */
export async function searchWeb(query: string, key: string, limit = 5): Promise<WebHit[]> {
  const res = await fetch('https://api.tavily.com/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({ query, max_results: limit, search_depth: 'basic', include_answer: false }),
  });
  if (res.status === 401 || res.status === 403) throw new Error('Tavily didn’t accept that key');
  if (res.status === 429 || res.status === 432 || res.status === 433) throw new Error('This month’s free searches are used up');
  if (!res.ok) throw new Error('Tavily didn’t answer');
  useSearchUsage.getState().bump();
  const json = (await res.json()) as { results?: { title?: string; url?: string; content?: string; score?: number }[] };
  return (json.results ?? [])
    .flatMap((r) => (r.url && r.content ? [{ title: r.title?.trim() || r.url, url: r.url, snippet: r.content.trim(), score: r.score ?? 0 }] : []))
    .sort((a, b) => b.score - a.score);
}

/**
 * The part of one page that matches the question: Tavily's Extract reads the page and returns its best-matching passages
 * (`query` ranks them) - the page's own words, nothing written by a model. Costs 1 credit per 5 pages, so one page is a fifth
 * of a credit. Null when the page couldn't be read.
 */
export async function extractPage(url: string, query: string, key: string): Promise<string | null> {
  const res = await fetch('https://api.tavily.com/extract', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({ urls: [url], query, chunks_per_source: 3, extract_depth: 'basic', format: 'text', timeout: 12 }),
  });
  if (res.status === 401 || res.status === 403) throw new Error('Tavily didn’t accept that key');
  if (!res.ok) return null;
  const json = (await res.json()) as { results?: { raw_content?: string }[] };
  const text = json.results?.[0]?.raw_content?.trim();
  return text ? text : null;
}

const STOPWORDS = new Set(['the', 'a', 'an', 'of', 'in', 'on', 'at', 'to', 'for', 'is', 'are', 'was', 'were', 'what', 'who', 'when', 'where', 'how', 'why', 'does', 'did', 'do', 'and', 'or', 'with', 'about', 'me', 'my', 'it', 'this', 'that']);

/**
 * The sentences of `text` that share the most words with the question, best first - picked, never rewritten. Used to read
 * out the answer from a page: the first is what's said, the next ones are the detail.
 */
export function bestSentences(text: string, question: string, count = 3): string[] {
  const wanted = new Set(question.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !STOPWORDS.has(w)));
  const sentences = text
    .replace(/\[\.\.\.\]/g, '. ')
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?])\s+(?=[A-Z0-9"'“])/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 40 && s.length <= 400 && !/^(?:cookie|sign up|subscribe|share|menu|skip to)/i.test(s));
  const scored = sentences.map((s, i) => {
    const words = new Set(s.toLowerCase().split(/[^a-z0-9]+/));
    let hits = 0;
    for (const w of wanted) if (words.has(w)) hits++;
    // Earlier sentences of a passage lean towards being the point.
    return { s, score: hits - i * 0.01 };
  });
  return scored
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, count)
    .map((x) => x.s);
}

export const hostOf = (url: string) => url.replace(/^https?:\/\/(?:www\.)?/, '').split('/')[0];
