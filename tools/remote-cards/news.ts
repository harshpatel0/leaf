/**
 * Leaf's own News card, as a card from outside: sources as tabs, headlines that go on as you scroll, and an article reader.
 *
 *   PORT=18083 bun tools/remote-cards/news.ts
 *
 * Then add http://<this computer>:18083 in Leaf. Without HOST it answers this computer only. It asks a news site for its feed at
 * most once every 15 minutes, and only while someone is looking.
 *
 * This file is under the MIT licence, but Leaf's feed reader, which it uses, is under the GPL.
 */
import { lookup } from 'node:dns/promises';

import { a, card, Cards, choice, does, feed, found, image, item, moreItems, option, page, row, setting, storedItem, text, type Ask, type Element } from '../card-kits/leafcards';
import { fetchFeed, loadArticle, normaliseUrl, PRESET_FEEDS, type ArticleBlock, type Feed, type FeedItem } from '../../src/root/widgets/news/feed';

const KEEP_MS = 15 * 60_000;
const PAGE = 10;
/** What each feed is called, by its address. */
const titles = new Map(PRESET_FEEDS.map(({ title, url }) => [url, title]));
const titleOf = (url: string) => titles.get(url) ?? new URL(url).hostname.replace(/^www\./, '');

/**
 * Anyone who has the card can type a feed's address, and this server may see more than they can: only sites on the open internet
 * are asked, never something on this network. That goes for wherever a site sends it on to, and for the stories and pictures in a
 * feed, so every request made here is checked.
 */
const PRIVATE = /^(0|10|127|169\.254|192\.168|172\.(1[6-9]|2\d|3[01])|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])|22[4-9]|2[3-5]\d)\./;
async function isPublic(address: string): Promise<boolean> {
  if (!URL.canParse(address)) return false;
  const { protocol, hostname, port } = new URL(address);
  if (!/^https?:$/.test(protocol) || port || !hostname.includes('.')) return false;
  const found = await lookup(hostname, { all: true }).catch(() => []);
  return found.length > 0 && found.every(({ address: ip, family }) => (family === 4 ? !PRIVATE.test(ip) : /^[23]/.test(ip)));
}
const fetchAnything = globalThis.fetch;
const MOST_HOPS = 5;
globalThis.fetch = Object.assign(
  async (input: string | URL | Request, init?: RequestInit) => {
    let address = input instanceof Request ? input.url : String(input);
    for (let hop = 0; hop <= MOST_HOPS; hop++) {
      if (!(await isPublic(address))) throw new Error('Not on the open internet');
      const response = await fetchAnything(address, { ...init, redirect: 'manual' });
      const next = response.status >= 300 && response.status < 400 ? response.headers.get('location') : null;
      if (!next) return response;
      address = new URL(next, address).href;
    }
    throw new Error('Sent on too many times');
  },
  { preconnect: fetchAnything.preconnect },
);

const feeds = new Map<string, { at: number; feed: Promise<Feed> }>();
const stories = new Map<string, FeedItem & { source: string }>();
const articles = new Map<string, ReturnType<typeof loadArticle>>();
/** Only pictures from a feed or a story can be asked for, by a name of their own, so nobody can have this server fetch just anything. */
const pictures = new Map<string, string>();

const nameOf = (address: string) => Bun.hash(address).toString(36);
function picture(address: string | null | undefined): string | undefined {
  if (!address || !/^https:/.test(address)) return undefined;
  pictures.set(nameOf(address), address);
  return `/picture/${nameOf(address)}`;
}
/** The oldest go first. */
function trim(kept: Map<string, unknown>, most: number): void {
  for (const key of kept.keys()) if (kept.size > most) kept.delete(key);
}

async function readFeed(url: string): Promise<Feed> {
  const got = await fetchFeed(url);
  if (!titles.has(url)) titles.set(url, got.title.slice(0, 80));
  trim(titles, 500);
  return got;
}

function headlines(source: string): Promise<Feed> {
  const known = feeds.get(source);
  if (known && Date.now() - known.at < KEEP_MS) return known.feed;
  const next = readFeed(source).then((got) => {
    for (const story of got.items) stories.set(nameOf(story.link), { ...story, source: titleOf(source) });
    trim(stories, 1_000);
    return got;
  });
  feeds.set(source, { at: Date.now(), feed: next });
  // Nothing came: tried again next time.
  next.catch(() => feeds.delete(source));
  return next;
}

const ago = (at: number | null) => {
  const minutes = at === null ? null : Math.max(0, Math.round((Date.now() - at) / 60_000));
  return minutes === null ? null : minutes < 60 ? `${minutes} min ago` : minutes < 48 * 60 ? `${Math.round(minutes / 60)} h ago` : `${Math.round(minutes / 1440)} days ago`;
};
const byline = (story: FeedItem, source?: string) => {
  // Some sites give their own name as the author.
  const author = story.author && story.author !== source ? story.author.slice(0, 50) : null;
  return [source?.slice(0, 40), author, ago(story.date)].filter(Boolean).join(', ');
};
/** `source`: said only where the tabs don't show it. */
const headline = (story: FeedItem, snippet: boolean, source?: string) =>
  item(story.title.slice(0, 300), { trailing: byline(story, source) || undefined, detail: snippet ? story.snippet || undefined : undefined, image: picture(story.image), open: `story/${nameOf(story.link)}`, fullscreen: true });

const chosen = (ask: Ask) => {
  const { source } = (ask.state ?? {}) as { source?: string };
  const mine = ask.settings.sources as string[];
  const wanted = ask.action === 'source' ? String(ask.value) : source;
  return mine.find((url) => url === wanted) ?? mine[0];
};

function block(part: ArticleBlock): Element | null {
  if (part.type === 'image') {
    const src = picture(part.src);
    return src ? image(src, part.caption?.slice(0, 300) ?? '', { caption: part.caption?.slice(0, 300) }) : null;
  }
  const words = part.text.slice(0, 2_000);
  return part.type === 'heading' ? text(words, { style: 'title' }) : part.type === 'quote' ? text(words, { style: 'quote' }) : text(part.type === 'item' ? `•  ${words}` : words);
}

async function story(id: string): Promise<Element | null> {
  const found = stories.get(id);
  if (!found) return null;
  const loading = articles.get(id) ?? loadArticle(found.link);
  articles.set(id, loading);
  trim(articles, 100);
  const article = await loading.catch(() => {
    articles.delete(id);
    return null;
  });
  const top = picture(found.image ?? article?.image);
  const site = new URL(found.link).hostname.replace(/^www\./, '');
  // At most what Leaf takes on one page.
  const blocks = (article?.blocks ?? []).slice(0, 150);
  let images = 0;
  return page(
    { title: found.source },
    top && image(top, ''),
    text(found.title, { style: 'big' }),
    text(byline(found) || site, { style: 'small', tone: 'muted' }),
    blocks.length > 0 ? blocks.map((part) => (part.type === 'image' && ++images > 30 ? null : block(part))) : text(found.snippet || 'This story can only be read on its own site.'),
    /^https:/.test(found.link) && text(['From ', a(site, { url: found.link })], { style: 'small', tone: 'muted' }),
    row({}, does('Share', { share: `${found.title}\n${found.link}` }, { icon: 'share' }), does('Copy link', { copy: found.link }, { icon: 'copy' })),
  );
}

export const cards = new Cards('News', { image: '/picture/news', picture: async (src) => (await loadPicture(src))?.bytes ?? null });

cards.card(
  'news',
  {
    title: 'News',
    icon: 'newspaper',
    about: 'Headlines from a few news sites, to read right here.',
    settings: [
      setting.list('sources', 'Sources', Object.fromEntries(titles), [...titles.keys()], { search: true, max: 12, placeholder: 'A site or feed, like theverge.com' }),
      setting.toggle('snippets', 'Show the start of each story', true),
    ],
    options: {
      sources: async (_ask, typed) => {
        const address = normaliseUrl(typed);
        // Still being typed.
        if (!/\.[a-z]{2,}/i.test(address)) return found([], 'Type a site’s address, like theverge.com.');
        const got = await fetchFeed(address).catch(() => null);
        if (!got) return found([], 'There’s no feed there.');
        titles.set(got.url, got.title.slice(0, 80));
        return found([option(got.url, got.title.slice(0, 80), { detail: `${got.items.length} stories, from ${new URL(got.url).hostname}`, icon: 'newspaper' })]);
      },
    },
    stored: ({ clear }) => {
      if (clear.includes('stories')) for (const kept of [feeds, stories, articles, pictures]) kept.clear();
      return [stories.size > 0 && storedItem('stories', 'Stories', `${stories.size} headlines, until this server stops`)];
    },
    pages: { story: (_ask, id) => story(id) },
    more: {
      headlines: async (ask, from) => {
        const start = Number(from) || 0;
        const { items } = await headlines(chosen(ask));
        return moreItems(items.slice(start, start + PAGE).map((one) => headline(one, ask.settings.snippets)), start + PAGE < items.length ? start + PAGE : null);
      },
    },
  },
  async (ask) => {
    const mine = ask.settings.sources as string[];
    if (mine.length === 0) return card({ status: 'needs_setup', message: 'Add a source to read.' });
    const source = chosen(ask);
    const tabs = choice('source', Object.fromEntries(mine.map((url) => [url, titleOf(url)])), source, { scroll: true });
    const got = await headlines(source).catch(() => null);
    // The other sources can still be read.
    if (!got) return card({ state: { source }, summary: titleOf(source), refreshAfter: 300 }, tabs, text(`${titleOf(source)} can’t be read right now.`, { tone: 'muted' }));
    const { items } = got;
    return card({
      summary: items[0]?.title.slice(0, 200),
      state: { source },
      refreshAfter: 20 * 60,
      collapsed: feed('top', { look: 'stories' }, ...items.slice(0, 1).map((one) => headline(one, false, titleOf(source)))),
      expanded: [tabs, feed('headlines', { look: 'stories' }, ...items.slice(0, 3).map((one) => headline(one, ask.settings.snippets)))],
      fullscreen: [tabs, feed('headlines', { look: 'stories', more: items.length > PAGE ? PAGE : null }, ...items.slice(0, PAGE).map((one) => headline(one, ask.settings.snippets)))],
    });
  },
);

/** The most Leaf takes. */
const MOST_BYTES = 2 * 1024 * 1024;

async function download(address: string): Promise<{ bytes: Uint8Array; type: string } | 'big' | null> {
  const response = await fetch(address, { signal: AbortSignal.timeout(8_000) }).catch(() => null);
  const type = response?.headers.get('content-type') ?? '';
  if (!response?.ok || !type.startsWith('image/')) return null;
  if (Number(response.headers.get('content-length') ?? 0) > MOST_BYTES) return 'big';
  const bytes = new Uint8Array(await response.arrayBuffer());
  return bytes.length > MOST_BYTES ? 'big' : { bytes, type };
}

export async function loadPicture(src: string): Promise<{ bytes: Uint8Array; type: string } | null> {
  if (src === '/picture/news') return { bytes: await Bun.file(`${import.meta.dir}/news.png`).bytes(), type: 'image/png' };
  const address = pictures.get(src.replace(/^\/picture\//, ''));
  if (!address) return null;
  let found = await download(address);
  if (found === 'big') {
    // Many news sites (those on WordPress) make a smaller one when asked.
    const smaller = new URL(address);
    smaller.searchParams.set('w', '1080');
    found = await download(smaller.href);
  }
  return found === 'big' ? null : found;
}

if (import.meta.main) {
  const server = Bun.serve({
    port: Number(process.env.PORT ?? 18083),
    hostname: process.env.HOST ?? '127.0.0.1',
    // Reading a whole article can take a few seconds.
    idleTimeout: 30,
    async fetch(request) {
      const { pathname } = new URL(request.url);
      if (request.method !== 'GET' || !pathname.startsWith('/picture/')) return cards.fetch(request);
      const found = await loadPicture(pathname);
      return found ? new Response(new Uint8Array(found.bytes), { headers: { 'Content-Type': found.type } }) : new Response(null, { status: 404 });
    },
  });
  console.log(`News on http://${server.hostname}:${server.port}`);
}
