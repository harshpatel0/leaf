/**
 * Minimal RSS 2.0 / Atom reader — enough for headlines: title, link, date,
 * a text snippet. Fetched straight from the publisher; no aggregator involved.
 */

export interface FeedItem {
  title: string;
  link: string;
  /** Epoch ms, when the feed gives a date. */
  date: number | null;
  snippet: string;
  author: string | null;
}

export interface Feed {
  url: string;
  title: string;
  items: FeedItem[];
  fetchedAt: number;
}

export const PRESET_FEEDS: { title: string; url: string }[] = [
  { title: 'The Verge', url: 'https://www.theverge.com/rss/index.xml' },
  { title: 'BBC News', url: 'https://feeds.bbci.co.uk/news/rss.xml' },
  { title: 'ABC News', url: 'https://www.abc.net.au/news/feed/51120/rss.xml' },
  { title: 'Ars Technica', url: 'https://feeds.arstechnica.com/arstechnica/index' },
  { title: 'Hacker News', url: 'https://hnrss.org/frontpage' },
];

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };

function decode(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n: string) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&([a-z#0-9]+);/gi, (m, name: string) => ENTITIES[name.toLowerCase()] ?? m);
}

/** Tags stripped, whitespace collapsed. */
function plain(html: string): string {
  return decode(decode(html).replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function tag(block: string, name: string): string | null {
  const match = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i').exec(block);
  return match ? match[1] : null;
}

function attr(block: string, name: string, attribute: string): string | null {
  const match = new RegExp(`<${name}[^>]*\\s${attribute}="([^"]+)"`, 'i').exec(block);
  return match ? decode(match[1]) : null;
}

export function parseFeed(xml: string, url: string): Feed {
  const isAtom = /<feed[\s>]/i.test(xml) && !/<rss[\s>]/i.test(xml);
  const blocks = xml.match(isAtom ? /<entry[\s>][\s\S]*?<\/entry>/gi : /<item[\s>][\s\S]*?<\/item>/gi) ?? [];
  const head = xml.slice(0, xml.search(isAtom ? /<entry[\s>]/i : /<item[\s>]/i) >>> 0 || xml.length);
  const title = plain(tag(head, 'title') ?? '') || new URL(url).hostname;

  const items = blocks.slice(0, 30).map((block): FeedItem => {
    const link = isAtom
      ? (attr(block, 'link', 'href') ?? '')
      : plain(tag(block, 'link') ?? '') || (attr(block, 'link', 'href') ?? '');
    const rawDate = tag(block, 'pubDate') ?? tag(block, 'published') ?? tag(block, 'updated') ?? tag(block, 'dc:date');
    const parsed = rawDate ? Date.parse(plain(rawDate)) : NaN;
    const body = tag(block, 'description') ?? tag(block, 'summary') ?? tag(block, 'content') ?? '';
    const author = tag(block, 'dc:creator') ?? tag(tag(block, 'author') ?? '', 'name') ?? tag(block, 'author');
    return {
      title: plain(tag(block, 'title') ?? '(untitled)'),
      link,
      date: Number.isFinite(parsed) ? parsed : null,
      snippet: plain(body).slice(0, 280),
      author: author ? plain(author) : null,
    };
  });

  return { url, title, items, fetchedAt: Date.now() };
}

export async function fetchFeed(url: string): Promise<Feed> {
  const res = await fetch(url, { headers: { Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml' } });
  if (!res.ok) throw new Error(`Feed failed (${res.status})`);
  return parseFeed(await res.text(), url);
}
