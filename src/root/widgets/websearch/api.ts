import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { mmkvStorage } from '@/data/storage';

/** One web page Tavily found: its address and the part of it that matches the question. */
export interface WebHit {
  title: string;
  url: string;
  snippet: string;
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
  const json = (await res.json()) as { results?: { title?: string; url?: string; content?: string }[] };
  return (json.results ?? []).flatMap((r) => (r.url && r.content ? [{ title: r.title?.trim() || r.url, url: r.url, snippet: r.content.trim() }] : []));
}

export const hostOf = (url: string) => url.replace(/^https?:\/\/(?:www\.)?/, '').split('/')[0];
