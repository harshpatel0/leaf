/**
 * Pulling the thing a question is ABOUT out of its words - the place, the destination, the stock - when the
 * question names it ("traffic to Fremantle", "how is Apple doing"). With no card to say what you mean, that is all
 * Leaf Assistant has to go on. Plain text matching; it imports only a plain list of language names, so it can be tested alone.
 */

import { languageNamed } from '@/root/widgets/dictionary/languages';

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

/**
 * A bus route in a "where is it" question: "where is the 950", "where's bus 950", "where is route 40 now". The number on the sign
 * (digits, maybe a letter, or CAT1). Null when the question isn't asking where a bus is.
 */
export function busRouteIn(question: string): string | null {
  const q = clean(question);
  if (!/\bwhere(?:'s|s| is| are)\b/i.test(q)) return null;
  const m = /\b(?:bus|route|the)\s+(?:bus\s+|route\s+|number\s+)?(\d{1,3}[a-z]?|cat\s?\d)\b(?!\s*(?:am|pm|:))/i.exec(q);
  return m ? m[1].replace(/\s+/g, '').toUpperCase() : null;
}

/** "search the web for black holes", "look up Ada Lovelace", "ddg rust lifetimes" → what to look up; null unless it's an explicit request to search. */
export function explicitSearch(question: string): string | null {
  const q = clean(question);
  const m = /^(?:please\s+)?(?:search(?:\s+(?:the\s+)?(?:web|internet|online|duckduckgo|ddg))?(?:\s+for)?|web\s+search(?:\s+for)?|(?:duckduckgo|ddg)(?:\s+for)?|look\s*up|find out about)\s+(.+)$/i.exec(q);
  const query = m?.[1]?.replace(/\s+(?:on|with|using)\s+(?:duckduckgo|ddg)$/i, '').trim();
  return query && query.length >= 2 ? query : null;
}

/**
 * What a question is about, to look up exactly that: "what is the internet" → "internet", "tell me about black holes" → "black holes",
 * "how do vaccines work" → "vaccines". Null when nothing is left, or it's about you ("what is my name").
 */
export function subjectOf(question: string): string | null {
  const q = clean(question);
  const defined = definitionOf(q);
  if (defined) return defined;
  const stripped = q
    .replace(/^(?:please\s+)?(?:(?:can|could|would) you\s+)?(?:tell me|show me|give me|find|explain|teach me)\s+(?:about\s+|how\s+|what\s+|why\s+)?/i, '')
    .replace(/^(?:what|who|where|when|why|how|which)\s+(?:(?:is|are|was|were|do|does|did|can|could|will|would|should|to)\s+)?/i, '')
    .replace(/^(?:a|an|the)\s+/i, '')
    .replace(/\s+(?:work|works|happen|happens|mean|means)$/i, '')
    .trim();
  return stripped.length >= 2 && !/^(?:my|your|our|me|i)\b/i.test(stripped) ? stripped : null;
}

/** A question that's asking what something is, said as a definition: "who was Ada Lovelace", "define entropy". Null otherwise. */
export function definitionOf(question: string): string | null {
  const q = clean(question);
  // A bare fact question - "capital of Peru", "population of Australia", "who invented the telephone" - is the query as it stands.
  const fact = /^(?:what(?:'s| is| was)\s+)?(?:the\s+)?((?:capital|population|currency|president|prime minister|flag|anthem|official language|area|height|founder|inventor|author|director|leader|ceo|tallest|largest|biggest|smallest|longest|highest|oldest|richest)\b.+)$/i.exec(q) ?? /^(who (?:invented|discovered|wrote|founded|directed|painted|composed|built|created)\s+.+|when (?:was|did|is)\s+.+|how (?:tall|old|big|far|long|deep|wide|heavy)\s+(?:is|was|are|were)\s+.+)$/i.exec(q);
  if (fact) return fact[1].trim();
  const m =
    /^(?:who|what)\s+(?:is|was|are|were)\s+(?:a\s+|an\s+|the\s+)?(.+)$/i.exec(q) ??
    /^(?:define|definition of|meaning of|tell me about|explain)\s+(.+)$/i.exec(q) ??
    /^what does\s+(.+?)\s+mean$/i.exec(q);
  const query = m?.[1]?.trim();
  // About you or your things ("what is my name") isn't something to look up.
  return query && query.length >= 2 && !/^(?:my|your|our|this|that|it|on|in|at)\b/i.test(query) ? query : null;
}

/**
 * What to look for on YouTube: "videos about sourdough", "find a video on how to tie a tie", "play lofi beats on youtube",
 * "youtube cat videos", "show me tutorials on youtube". Null when YouTube or videos aren't in the question.
 */
export function videoQuery(question: string): string | null {
  const q = clean(question).replace(/^(?:hey |ok |okay )?leaf[,:]?\s+/i, '').replace(/^(?:can|could|would|will) you\s+(?:please\s+)?/i, '').replace(/^please\s+/i, '');
  let m: RegExpExecArray | null;
  const tidy = (s: string) => s.replace(/\s+(?:on|in|from|using|with)\s+(?:the\s+)?youtube(?:\s+card)?$/i, '').replace(/^(?:some|any|a|an|the)\s+/i, '').trim();
  if ((m = /^(?:play|watch|put on|find|search(?:\s+for)?|look\s*up|show me|get me|give me)\s+(.+?)\s+(?:on|in|from|using|with)\s+(?:the\s+)?youtube(?:\s+card)?$/i.exec(q))) return tidy(m[1]) || null;
  if ((m = /^(?:search|look\s*up|find|check)\s+(?:the\s+)?youtube\s+(?:for\s+)?(.+)$/i.exec(q))) return tidy(m[1]) || null;
  if ((m = /^youtube\s+(?:search\s+)?(?:for\s+)?(.+)$/i.exec(q))) return tidy(m[1]) || null;
  if ((m = /(?:videos?|clips?|tutorials?|trailers?)\s+(?:about|on|of|for|called|named)\s+(.+)$/i.exec(q)) && /^(?:find|show|search|look|get|give|any|are there|is there|watch|play|i want|i need|got|videos?|clips?|tutorials?|trailers?)/i.test(q)) return tidy(m[1]) || null;
  if ((m = /^(?:find|show me|search for|look up|watch|play)\s+(?:a\s+|an\s+|some\s+)?(?:videos?|clips?|tutorials?)\s+(.+)$/i.exec(q))) return tidy(m[1].replace(/^(?:about|on|of|for)\s+/i, '')) || null;
  return null;
}

/**
 * What to play: "play despacito on spotify", "play the song blinding lights", "play thriller by michael jackson", "play the album
 * abbey road", "play my discover weekly playlist". Plain "play" / "play music" (no song named) is the music controls', so it is null.
 * It needs a sign it's a song: "on spotify", a word like song / track / album / playlist, or "by an artist".
 */
export function songQuery(question: string): string | null {
  const q = clean(question).replace(/^(?:hey |ok |okay )?leaf[,:]?\s+/i, '').replace(/^(?:can|could|would|will) you\s+(?:please\s+)?/i, '').replace(/^please\s+/i, '');
  const m = /^(?:play|put on|queue(?: up)?|start playing|i want to (?:hear|listen to)|let me hear)\s+(.+)$/i.exec(q);
  if (!m) return null;
  let rest = m[1].trim();
  const onSpotify = /\s+(?:on|in|with|using|through|via)\s+spotify$/i.test(rest);
  rest = rest.replace(/\s+(?:on|in|with|using|through|via)\s+spotify$/i, '').trim();
  const kind = /^(?:the\s+|a\s+|some\s+|my\s+)?(?:song|track|tune|album|playlist|artist|band)\b\s*(?:called|named|by)?\s*/i;
  const trailing = /\s+(?:playlist|album|song|track)$/i.test(rest);
  const named = kind.test(rest) || trailing;
  rest = rest.replace(kind, '').replace(/^(?:the|my)\s+/i, '').replace(/\s+(?:playlist|album|song|track)$/i, '').trim();
  const byArtist = /\s+by\s+\S/i.test(rest);
  // Nothing to go on: "play", "play something", "play music", "play the music".
  if (!rest || /^(?:something|some music|music|the music|my music|anything|a song|songs|it|that|this|again|next|previous|the next one)$/i.test(rest)) return null;
  return onSpotify || named || byArtist ? rest : null;
}

/** The language a question names ("in Swahili", "Zulu for hello"), as kaikki's name for it. */
function languageIn(text: string): string | null {
  for (const word of text.toLowerCase().split(/[^a-z()]+/)) {
    const found = languageNamed(word);
    if (found) return found;
  }
  return /\bchinese\b/i.test(text) ? 'Mandarin' : null;
}

/**
 * A question for the Dictionary card: "what is hot in Swahili", "how do you say thank you in Zulu", "translate water to French",
 * "Swahili for friend", "what does moto mean in Swahili", "word of the day". A language must be named (that is what tells it
 * from "weather in Perth"). `word` is null for the word of the day.
 */
export function dictionaryAsk(question: string): { word: string | null; language: string | null; wotd: boolean } | null {
  const q = clean(question)
    .replace(/^(?:hey |ok |okay )?leaf[,:]?\s+/i, '')
    .replace(/^(?:can|could|would|will) you\s+(?:please\s+)?/i, '')
    .replace(/^please\s+/i, '');
  if (/\bword of the day\b/i.test(q)) return { word: null, language: languageIn(q), wotd: true };
  const unquote = (w: string) => w.replace(/^["'“‘]+|["'”’]+$/g, '').replace(/^(?:the word|the)\s+/i, '').trim();
  let m: RegExpExecArray | null;
  // "how do you say X in Y", "translate X to Y", "say X in Y".
  if ((m = /^(?:how (?:do|would|can|could) (?:you|i|we) say|translate|say)\s+(.+?)\s+(?:in|into|to|in to)\s+(.+)$/i.exec(q)) && languageNamed(m[2].replace(/\s+please$/i, ''))) {
    return { word: unquote(m[1]), language: languageNamed(m[2].replace(/\s+please$/i, '')), wotd: false };
  }
  // "Swahili for X", "Swahili word for X", "the Swahili for X".
  if ((m = /^(?:what(?:'s| is)\s+)?(?:the\s+)?([a-z() ]+?)\s+(?:word\s+)?(?:for|of)\s+(.+)$/i.exec(q)) && languageNamed(m[1])) {
    return { word: unquote(m[2]), language: languageNamed(m[1]), wotd: false };
  }
  // "what is X in Y", "what does X mean in Y", "meaning of X in Y", "X in Y".
  if ((m = /^(?:what(?:'s| is| does)\s+)?(?:the\s+)?(?:word\s+(?:for\s+)?|meaning\s+of\s+|translation\s+of\s+)?(.+?)\s+(?:mean\s+)?(?:in|into)\s+([a-z() ]+)$/i.exec(q)) && languageNamed(m[2])) {
    return { word: unquote(m[1]), language: languageNamed(m[2]), wotd: false };
  }
  return null;
}

/**
 * A sum said in words ("15 percent of 80", "what's 12 times 9", "20 percent off 150", "split 90 between 4") as the calculator's
 * own syntax (`80×15%`). Null when there are no numbers to work with or it needs more than the calculator does (roots, powers).
 */
export function mathFrom(question: string): string | null {
  let q = clean(question)
    .toLowerCase()
    .replace(/,/g, '')
    .replace(/\$/g, '')
    .replace(/\b(?:dollars?|bucks|aud|please|for me|equals?|come to|comes to)\b/g, ' ')
    .replace(/^(?:hey |ok |okay )?leaf[,:]?\s+/, '')
    .replace(/^(?:(?:can|could) you\s+)?(?:please\s+)?(?:what(?:'s| is| s| would)?|whats|how much (?:is|does)|calculate|work out|figure out|do the (?:maths|math|sum) on|do the sum|solve|compute|evaluate|tell me|give me|quick maths|quick sum|quick calculation)\s+/, '')
    .replace(/\b(?:the\s+)?(?:answer|result)\s+(?:to|of)\b/, ' ')
    .replace(/\bwhat\s+/, ' ')
    .replace(/[?!.]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (/\b(?:square root|root of|power|cubed|to the)\b/.test(q) || /\bsqrt\b/.test(q)) return null;
  const num = String.raw`(\d+(?:\.\d+)?)`;
  let m: RegExpExecArray | null;
  // "split 90 between 4" - each person's share.
  if ((m = new RegExp(String.raw`^split (?:the )?(?:bill |it )?${num}? ?(?:between|among|by)?\s*${num}\s*(?:ways|people)?$`).exec(q))) return m[1] && m[2] ? `${m[1]}÷${m[2]}` : null;
  if ((m = new RegExp(String.raw`^(?:a )?${num} ?(?:percent|%) tip on ${num}$`).exec(q))) return `${m[2]}×${m[1]}%`;
  if ((m = new RegExp(String.raw`^(?:a )?${num} ?(?:percent|%) tip$`).exec(q))) return null;
  if ((m = new RegExp(String.raw`^${num} ?(?:percent|%) off ${num}$`).exec(q))) return `${m[2]}−${m[1]}%`;
  if ((m = new RegExp(String.raw`^(?:${num} ?(?:percent|%) )?gst on ${num}$`).exec(q))) return `${m[2]}×${m[1] ?? '10'}%`;
  if ((m = new RegExp(String.raw`^add (?:${num} ?(?:percent|%) )?gst to ${num}$`).exec(q))) return `${m[2]}+${m[1] ?? '10'}%`;
  if ((m = new RegExp(String.raw`^${num} ?(?:percent|%) of ${num}$`).exec(q))) return `${m[2]}×${m[1]}%`;
  if ((m = new RegExp(String.raw`^half (?:of )?${num}$`).exec(q))) return `${m[1]}÷2`;
  if ((m = new RegExp(String.raw`^(?:double|twice) ${num}$`).exec(q))) return `${m[1]}×2`;
  if ((m = new RegExp(String.raw`^${num} squared$`).exec(q))) return `${m[1]}×${m[1]}`;
  q = q
    .replace(/\b(?:multiplied by|times|lots of)\b/g, '×')
    .replace(/\b(?:divided by|over)\b/g, '÷')
    .replace(/\bplus\b/g, '+')
    .replace(/\b(?:minus|take away|less)\b/g, '−')
    .replace(/\bx\b/g, '×')
    .replace(/\s+/g, '');
  return /^[\d.+\-−×÷%*/()]+$/.test(q) && /\d\s*[+\-−×÷*/%]\s*[\d(]|\d%/.test(q) ? q.replace(/\*/g, '×').replace(/\//g, '÷') : null;
}
