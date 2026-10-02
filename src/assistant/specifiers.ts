/**
 * Pulling the thing a question is ABOUT out of its words - the place, the destination, the stock - when the
 * question names it ("traffic to Fremantle", "how is Apple doing"). With no card to say what you mean, that is all
 * Leaf Assistant has to go on. Plain text matching; no imports so it can be tested alone.
 */

const clean = (s: string) =>
  s
    .trim()
    .replace(/[’‘`]/g, "'")
    .replace(/\s+/g, ' ')
    .replace(/[.!?]+$/, '')
    .trim();

/** Places that mean something only to you - "work", "home" - so they can't be found without your own card. */
const PERSONAL_PLACES = /^(?:work|home|school|uni|university|college|the office|office|there|here|me|my work|my home|mums|dads|town|city|the city)$/i;

/** "traffic to Fremantle" → "Fremantle"; null when no place is named (or only "work" / "home"). */
export function destinationIn(question: string): string | null {
  // The LAST "to" ("how long to drive to Perth Airport" is about Perth Airport).
  const m = /^.*\b(?:to|towards|toward|for|into)\s+(?:the\s+)?(.+?)\s*$/i.exec(clean(question));
  const place = m?.[1]?.replace(/\s+(?:right now|now|today|at the moment|please)$/i, '').trim();
  if (!place || place.length < 3 || PERSONAL_PLACES.test(place)) return null;
  return place;
}

const STOCK_FILLER = new Set([
  'how', 'is', 'are', 'the', 'my', 'what', 'whats', 'stock', 'stocks', 'share', 'shares', 'price', 'prices', 'of', 'for', 'doing', 'today', 'market', 'markets', 'at', 'a', 'an', 'on', 'ticker', 'trading', 'worth',
  'tell', 'me', 'about', 'check', 'current', 'value', 'going', 'up', 'down', 'do', 'does', 'did', 'it', 'now', 'right', 'any', 'news', 'quote', 'and', 'to', 'with', 'in', 'been',
]);

/** "how is Apple doing" → "apple"; "AAPL price" → "AAPL"; null when no company or ticker is named. */
export function stockQuery(question: string): string | null {
  const q = clean(question);
  const ticker = /\b([A-Z]{2,5}(?:[-.][A-Z]{1,4})?)\b/.exec(q);
  if (ticker && !['IS', 'THE', 'HOW', 'AM', 'PM', 'TV', 'AI', 'OK', 'MY', 'ASX', 'NYSE', 'USA', 'AUD', 'USD'].includes(ticker[1])) return ticker[1];
  const rest = q
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, ' ')
    .split(' ')
    .filter((w) => w && !STOCK_FILLER.has(w))
    .join(' ');
  return rest.length >= 2 ? rest : null;
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/**
 * Which of `names` the question mentions - the longest one whole, as words ("Perth Underground" beats "Perth").
 * Used for train stations and sports leagues.
 */
export function longestMentioned<T>(question: string, items: T[], nameOf: (item: T) => string): T | null {
  const text = ` ${norm(question)} `;
  let best: { item: T; length: number } | null = null;
  for (const item of items) {
    const name = norm(nameOf(item));
    if (name.length < 3) continue;
    if (text.includes(` ${name} `) && (!best || name.length > best.length)) best = { item, length: name.length };
  }
  return best?.item ?? null;
}

/**
 * A flight in the question: "flight QF72", "where is QF72", "is BA 15 late", or a registration (VH-ABC). Null when none is named.
 * Letters-then-digits alone count only in capitals (or after the word "flight"), so "in 20 minutes" isn't a flight.
 */
export function flightCodeIn(question: string): string | null {
  const q = clean(question);
  const named = /\bflight\s+([a-z0-9]{2,3}\s?\d{1,4}[a-z]?)\b/i.exec(q);
  if (named) return named[1].replace(/\s+/g, '').toUpperCase();
  const caps = /\b([A-Z]{2,3})\s?(\d{1,4}[A-Z]?)\b/.exec(q);
  if (caps) return caps[1] + caps[2];
  const reg = /\b([A-Z]{1,2}-[A-Z0-9]{3,5})\b/.exec(q);
  return reg?.[1] ?? null;
}
