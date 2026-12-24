/**
 * Minimal RSS 2.0 / Atom reader - enough for headlines: title, link, date,
 * a text snippet. Fetched straight from the publisher; no aggregator involved.
 */

export interface FeedItem {
  title: string;
  link: string;
  /** Epoch ms, when the feed gives a date. */
  date: number | null;
  snippet: string;
  author: string | null;
  /** Lead picture, when the feed names one (media:content, enclosure, or the first image). */
  image?: string | null;
}

export interface FeedSource {
  title: string;
  url: string;
}

export interface Feed {
  url: string;
  title: string;
  items: FeedItem[];
  fetchedAt: number;
}

export const PRESET_FEEDS: FeedSource[] = [
  { title: 'The Verge', url: 'https://www.theverge.com/rss/index.xml' },
  { title: 'BBC News', url: 'https://feeds.bbci.co.uk/news/rss.xml' },
  { title: 'ABC News', url: 'https://www.abc.net.au/news/feed/51120/rss.xml' },
  { title: 'Ars Technica', url: 'https://feeds.arstechnica.com/arstechnica/index' },
  { title: 'Hacker News', url: 'https://hnrss.org/frontpage' },
];

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'",
  lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', ndash: '–', mdash: '—', hellip: '…', bull: '•', middot: '·', pound: '£', euro: '€', copy: '©', reg: '®', trade: '™' };

/** A numbered character ("&#8217;", "&#128512;"); nothing for a number that isn't one. */
const char = (n: number) => (n <= 0x10ffff ? String.fromCodePoint(n) : '');

function decode(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#(\d+);/g, (_, n: string) => char(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n: string) => char(parseInt(n, 16)))
    .replace(/&([a-z#0-9]+);/gi, (m, name: string) => ENTITIES[name.toLowerCase()] ?? m);
}

/** Tags stripped, whitespace collapsed. */
function plain(html: string): string {
  return decode(decode(html).replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Full article HTML from the last fetch of each feed, by link - kept in memory
 * only (it can be large), so the reader can show a story without a refetch.
 */
const articleContent = new Map<string, string>();

export function cachedArticleHtml(link: string): string | null {
  return articleContent.get(link) ?? null;
}

function tag(block: string, name: string): string | null {
  const match = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i').exec(block);
  return match ? match[1] : null;
}

function attr(block: string, name: string, attribute: string): string | null {
  const match = new RegExp(`<${name}[^>]*\\s${attribute}=(?:"([^"]+)"|'([^']+)')`, 'i').exec(block);
  return match ? decode(match[1] ?? match[2]) : null;
}

/** An Atom entry's page: its "alternate" link (Blogger lists the comments and edit links first). */
function atomLink(block: string): string {
  const links = block.match(/<link\s[^>]*>/gi) ?? [];
  const page = links.find((l) => (attr(l, 'link', 'rel') ?? 'alternate') === 'alternate') ?? links[0];
  return (page && attr(page, 'link', 'href')) ?? '';
}

export function parseFeed(xml: string, url: string): Feed {
  const isAtom = /<feed[\s>]/i.test(xml) && !/<rss[\s>]/i.test(xml);
  const blocks = xml.match(isAtom ? /<entry[\s>][\s\S]*?<\/entry>/gi : /<item[\s>][\s\S]*?<\/item>/gi) ?? [];
  const head = xml.slice(0, xml.search(isAtom ? /<entry[\s>]/i : /<item[\s>]/i) >>> 0 || xml.length);
  const title = plain(tag(head, 'title') ?? '') || new URL(url).hostname;

  const items = blocks.slice(0, 30).map((block): FeedItem => {
    const link = isAtom
      ? atomLink(block)
      : plain(tag(block, 'link') ?? '') || (attr(block, 'link', 'href') ?? '');
    const rawDate = tag(block, 'pubDate') ?? tag(block, 'published') ?? tag(block, 'updated') ?? tag(block, 'dc:date');
    const parsed = rawDate ? Date.parse(plain(rawDate)) : NaN;
    const body = tag(block, 'description') ?? tag(block, 'summary') ?? tag(block, 'content') ?? '';
    const author = tag(block, 'dc:creator') ?? tag(tag(block, 'author') ?? '', 'name') ?? tag(block, 'author');
    // The whole story, when the feed carries it (most blogs and many news sites do).
    const full = tag(block, 'content:encoded') ?? (isAtom ? tag(block, 'content') : null);
    if (link && full) articleContent.set(link, decode(full));
    const image =
      attr(block, 'media:content', 'url') ??
      attr(block, 'media:thumbnail', 'url') ??
      (/<enclosure[^>]*type="image/i.test(block) ? attr(block, 'enclosure', 'url') : null) ??
      firstImage(decode(full ?? body));
    return {
      title: plain(tag(block, 'title') ?? '(untitled)'),
      link,
      date: Number.isFinite(parsed) ? parsed : null,
      snippet: plain(body).slice(0, 280),
      author: author ? plain(author) : null,
      image,
    };
  });

  return { url, title, items, fetchedAt: Date.now() };
}

function firstImage(html: string): string | null {
  const match = /<img[^>]+src="([^"]+)"/i.exec(html);
  return match ? decode(match[1]) : null;
}

const isFeedXml = (text: string) => /<(rss|feed|rdf:RDF)[\s>]/i.test(text.slice(0, 2000));

/** "theverge.com" → "https://theverge.com". */
export function normaliseUrl(input: string): string {
  const t = input.trim();
  return /^https?:\/\//i.test(t) ? t : `https://${t}`;
}

/**
 * Fetches and parses a feed. Given a web page instead (a site's home page),
 * finds the feed it advertises (<link rel="alternate" type="application/rss+xml">)
 * and reads that.
 */
export async function fetchFeed(url: string): Promise<Feed> {
  const res = await fetch(url, { headers: { Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, text/html' } });
  if (!res.ok) throw new Error(`Feed failed (${res.status})`);
  const text = await res.text();
  if (isFeedXml(text)) return parseFeed(text, url);
  const base = res.url || url;
  // The feed the page advertises…
  const alternate = /<link[^>]+type=["']application\/(?:rss|atom)\+xml["'][^>]*>/i.exec(text)?.[0];
  const href = alternate ? /href=["']([^"']+)["']/i.exec(alternate)?.[1] : null;
  // …else the usual places sites keep one.
  const candidates = [
    ...(href ? [new URL(decode(href), base).toString()] : []),
    ...['/feed', '/rss', '/feed.xml', '/rss.xml', '/atom.xml', '/index.xml', '/feeds/posts/default'].map((path) => new URL(path, base).toString()),
  ];
  for (const candidate of candidates) {
    try {
      const feedRes = await fetch(candidate);
      if (!feedRes.ok) continue;
      const body = await feedRes.text();
      if (isFeedXml(body)) return parseFeed(body, feedRes.url || candidate);
    } catch {
      // Try the next place.
    }
  }
  throw new Error('No feed found on that page');
}

// --- Reading a story ---

export type ArticleBlock =
  | { type: 'heading'; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'quote'; text: string }
  | { type: 'item'; text: string }
  | { type: 'image'; src: string; caption?: string };

/**
 * Article HTML → readable blocks, in order: headings, paragraphs, quotes, list
 * items and pictures. Scripts, styles, forms and navigation are dropped.
 */
export function htmlToBlocks(html: string, baseUrl: string): ArticleBlock[] {
  const clean = html
    .replace(/<(script|style|noscript|form|nav|footer|aside|svg|button|iframe)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ');
  const blocks: ArticleBlock[] = [];
  const token = /<(h[1-6]|p|li|blockquote|figcaption)(?:\s[^>]*)?>([\s\S]*?)<\/\1>|<img\b[^>]*>/gi;
  let match: RegExpExecArray | null;
  const resolve = (src: string) => {
    try {
      return new URL(decode(src), baseUrl).toString();
    } catch {
      return null;
    }
  };
  while ((match = token.exec(clean))) {
    if (match[0].toLowerCase().startsWith('<img')) {
      const src = /\s(?:data-src|src)="([^"]+)"/i.exec(match[0])?.[1];
      const url = src ? resolve(src) : null;
      // Skip tracking pixels and icons.
      if (url && !/\.(gif|svg)(\?|$)/i.test(url) && !/[?&](w|width)=\d{1,2}(&|$)/.test(url)) blocks.push({ type: 'image', src: url });
      continue;
    }
    const kind = match[1].toLowerCase();
    const text = plain(match[2]);
    if (!text) {
      // A paragraph that is only a picture: look inside it.
      token.lastIndex = match.index + match[0].indexOf('>') + 1;
      continue;
    }
    if (kind === 'figcaption') {
      const last = blocks[blocks.length - 1];
      if (last?.type === 'image' && !last.caption) last.caption = text;
      continue;
    }
    const block: ArticleBlock =
      kind.startsWith('h') ? { type: 'heading', text } : kind === 'li' ? { type: 'item', text } : kind === 'blockquote' ? { type: 'quote', text } : { type: 'paragraph', text };
    const prev = blocks[blocks.length - 1];
    if (prev && 'text' in prev && prev.text === text) continue;
    blocks.push(block);
  }
  return blocks;
}

/**
 * The story at `link`, readable: the feed's own full text when it carried it,
 * else the page itself with the article pulled out (its <article>, else <main>,
 * else the page's paragraphs). Short scraps (bylines, share buttons) are dropped.
 */
export async function loadArticle(link: string): Promise<{ blocks: ArticleBlock[]; image: string | null }> {
  const cached = cachedArticleHtml(link);
  const fromFeed = cached ? htmlToBlocks(cached, link) : [];
  // The feed's own copy, when it's the whole story - not a teaser ("Read the full story at…").
  if (textLength(fromFeed) >= 1500 && !/read the full story|continue reading|read more/i.test(lastText(fromFeed))) {
    return { blocks: fromFeed, image: null };
  }
  const res = await fetch(link, { headers: { Accept: 'text/html' } });
  if (!res.ok) throw new Error(`Page failed (${res.status})`);
  const html = await res.text();
  const ogImage = /<meta[^>]+property="og:image"[^>]+content="([^"]+)"/i.exec(html)?.[1] ?? null;
  const articles = html.match(/<article[\s>][\s\S]*?<\/article>/gi) ?? [];
  const main = /<main[\s>][\s\S]*?<\/main>/i.exec(html)?.[0];
  const body = articles.sort((a, b) => b.length - a.length)[0] ?? main ?? html;
  const blocks = htmlToBlocks(body, res.url || link).filter((b) => b.type !== 'paragraph' || b.text.length > 40 || /[.!?]$/.test(b.text));
  // Whichever copy has more of the story (a page behind a wall may have less than the feed).
  if (textLength(fromFeed) > textLength(blocks)) return { blocks: fromFeed, image: ogImage ? decode(ogImage) : null };
  return { blocks, image: ogImage ? decode(ogImage) : null };
}

function textLength(blocks: ArticleBlock[]): number {
  return blocks.reduce((sum, b) => sum + ('text' in b ? b.text.length : 0), 0);
}

function lastText(blocks: ArticleBlock[]): string {
  for (let i = blocks.length - 1; i >= 0; i--) {
    const b = blocks[i];
    if ('text' in b) return b.text;
  }
  return '';
}
