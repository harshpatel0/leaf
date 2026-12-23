import type { WidgetType } from '@/data/rootStore';

/**
 * What each card is about, in the words people use for it. This is how the assistant reaches EVERY registered
 * card - "any good movies on?" is Popcorn, "is there traffic" is Traffic - whether or not the engine's fixed
 * phrases knew the question. It is a `Record` over every card type, so adding a card without listing it here
 * doesn't compile.
 *
 * Plain data and matching, no card imports (the answers themselves are read from the cards in `answer.ts`).
 */
export interface Topic {
  /** Single words (and the odd two-word phrase) that mean this card. Singular; plurals and small typos still match. */
  words: string[];
  /** Another way to say the card's own name, so "open my tasks" finds To do. */
  aliases?: string[];
}

export const TOPICS: Record<WidgetType, Topic> = {
  weather: { words: ['weather', 'forecast', 'rain', 'raining', 'umbrella', 'temperature', 'sunny', 'humid', 'windy', 'storm', 'hot', 'cold'], aliases: ['forecast'] },
  gps: { words: ['gps', 'location', 'speed', 'speedo', 'altitude', 'compass', 'where am i', 'how fast'], aliases: ['map', 'navigation', 'location'] },
  calendar: { words: ['calendar', 'event', 'meeting', 'appointment', 'schedule', 'agenda', 'date', 'what day', 'need to do', 'have on', 'on today', 'on tomorrow', 'coming up', 'whats next'], aliases: ['agenda'] },
  media: { words: ['song', 'music', 'playing', 'listening', 'spotify', 'podcast', 'artist', 'album'], aliases: ['music player', 'player'] },
  news: { words: ['news', 'headline', 'story', 'happening'], aliases: ['headlines'] },
  popcorn: { words: ['movie', 'film', 'series', 'anime', 'tv', 'streaming', 'netflix', 'watchlist', 'watching', 'watch', 'episode', 'cinema'], aliases: ['movies', 'films', 'tv shows', 'watchlist'] },
  no: { words: ['excuse', 'refuse', 'decline', 'naas', 'reason'], aliases: ['excuse'] },
  stocks: { words: ['stock', 'share', 'market', 'ticker', 'nasdaq', 'asx', 'bitcoin', 'crypto', 'invest', 'price'], aliases: ['shares', 'stock market'] },
  sports: { words: ['score', 'game', 'match', 'fixture', 'nba', 'afl', 'nfl', 'epl', 'soccer', 'football', 'basketball', 'league', 'team'], aliases: ['scores'] },
  notes: { words: ['note', 'memo', 'jotted'], aliases: ['notes'] },
  todo: { words: ['todo', 'to do', 'task', 'chore', 'shopping', 'grocery', 'groceries', 'reminder', 'remind', 'deadline', 'due'], aliases: ['tasks', 'to do', 'todo', 'reminders'] },
  countdown: { words: ['countdown', 'days until', 'how many days', 'birthday', 'holiday', 'days left'], aliases: ['countdowns'] },
  screentime: { words: ['screentime', 'screen', 'usage', 'phone time', 'addicted'], aliases: ['screen time', 'usage'] },
  timer: { words: ['timer', 'minutes left', 'time left'], aliases: ['timers'] },
  stopwatch: { words: ['stopwatch', 'lap', 'stopped watch'], aliases: ['stop watch'] },
  calculator: { words: ['calculator', 'calculate', 'maths', 'math', 'sum'], aliases: ['calc', 'maths'] },
  converter: { words: ['convert', 'conversion', 'exchange', 'currency', 'exchange rate'], aliases: ['converter', 'currency', 'unit converter'] },
  flight: { words: ['flight', 'plane', 'aircraft', 'airline', 'landing', 'takeoff', 'airport'], aliases: ['flights', 'plane tracker'] },
  commute: { words: ['commute', 'transtrack', 'train', 'bus', 'tram', 'ferry', 'station', 'platform', 'timetable', 'journey', 'transperth'], aliases: ['commute', 'transtrack', 'journey', 'trains', 'buses'] },
  // Transport words stay with commute: answer.ts hands them to TransTrack when its card is on Root.
  transtrack: { words: [], aliases: ['transtrack app'] },
  traffic: { words: ['traffic', 'jam', 'congestion', 'congested', 'roadwork', 'drive', 'driving', 'road', 'eta'], aliases: ['drive', 'road'] },
  worldtime: { words: ['timezone', 'time zone', 'clocks', 'world time'], aliases: ['world time', 'clocks', 'time zones'] },
  google: { words: ['google'], aliases: [] },
  youtube: { words: ['youtube', 'video'], aliases: ['videos'] },
  duckduckgo: { words: ['duckduckgo', 'ddg', 'instant answer'], aliases: ['duck duck go'] },
  websearch: { words: ['tavily', 'web search', 'search engine'], aliases: ['web search', 'search the web'] },
  wikipedia: { words: ['wikipedia', 'wiki', 'encyclopedia'], aliases: ['wiki'] },
  dictionary: { words: ['dictionary', 'define', 'definition', 'translate', 'vocabulary', 'swahili'], aliases: ['dict'] },
  android: { words: ['android widget'], aliases: ['widget'] },
  pocket: { words: ['pocket'], aliases: ['pocket'] },
  messagereminders: { words: ['queued message', 'reply later'], aliases: ['reply later'] },
};

const plainText = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[’‘`']/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** A word without its plural ("buses" → "bus", "stories" → "story"). */
function stem(w: string): string {
  if (w.length <= 3) return w;
  if (w.endsWith('ws')) return w; // news, not "new"
  if (w.endsWith('ies')) return `${w.slice(0, -3)}y`;
  if (w.endsWith('sses')) return w.slice(0, -2);
  if (w.endsWith('es') && w.length > 4 && /(ch|sh|x|s|z)es$/.test(w)) return w.slice(0, -2);
  if (w.endsWith('s') && !w.endsWith('ss') && !w.endsWith('us') && !w.endsWith('is')) return w.slice(0, -1);
  if (w.endsWith('ing') && w.length > 5) return w.slice(0, -3);
  return w;
}

/** One typo allowed in words of six letters or more ("trafic", "wether"); shorter words must be exact (so "story" is never "storm"). */
function near(a: string, b: string): boolean {
  if (a === b) return true;
  if (a.length < 6 || b.length < 6 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    if (++edits > 1) return false;
    if (a.length > b.length) i++;
    else if (b.length > a.length) j++;
    else {
      i++;
      j++;
    }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

const PREPARED = (Object.entries(TOPICS) as [WidgetType, Topic][]).map(([type, topic]) => ({
  type,
  singles: topic.words.filter((w) => !w.includes(' ')).map((w) => stem(plainText(w))),
  phrases: topic.words.filter((w) => w.includes(' ')).map(plainText),
}));

/**
 * Every card a question could be about, best first (each with the number of its words in the question). Unlike [topicFor],
 * a tie is not "too unclear": all of the tied cards fit, so all are returned and the caller shows them.
 */
export function topicsFor(question: string): { type: WidgetType; score: number }[] {
  const text = plainText(question);
  if (!text) return [];
  const words = text.split(' ').flatMap((w) => [stem(w), w.endsWith('s') ? w.slice(0, -1) : w]);
  const padded = ` ${text} `;
  const found: { type: WidgetType; score: number }[] = [];
  for (const { type, singles, phrases } of PREPARED) {
    let score = 0;
    for (const word of singles) if (words.some((w) => near(w, word))) score++;
    for (const phrase of phrases) if (padded.includes(` ${phrase} `)) score += 2;
    if (score > 0) found.push({ type, score });
  }
  return found.sort((a, b) => b.score - a.score);
}

/**
 * Which card a question is about, judged by the words in it - null when none stands out. A card wins by having
 * the most of its words in the question; a tie goes to nobody (the question is too unclear to guess).
 */
export function topicFor(question: string): WidgetType | null {
  const text = plainText(question);
  if (!text) return null;
  // Each word as the question wrote it, plainly de-pluralised, and with just its final s cut ("movies" → "movie").
  const words = text.split(' ').flatMap((w) => [stem(w), w.endsWith('s') ? w.slice(0, -1) : w]);
  const padded = ` ${text} `;
  let best: WidgetType | null = null;
  let bestScore = 0;
  let tied = false;
  for (const { type, singles, phrases } of PREPARED) {
    let score = 0;
    for (const word of singles) if (words.some((w) => near(w, word))) score++;
    for (const phrase of phrases) if (padded.includes(` ${phrase} `)) score += 2;
    if (score === 0) continue;
    if (score > bestScore) {
      best = type;
      bestScore = score;
      tied = false;
    } else if (score === bestScore) tied = true;
  }
  return tied ? null : best;
}

/** Other names people give a card, beyond its aliases: "add trains", "add maps". */
const CARD_NAMES: Record<string, WidgetType> = {
  transtrack: 'commute', train: 'commute', trains: 'commute', bus: 'commute', buses: 'commute', tram: 'commute', trams: 'commute',
  ferry: 'commute', transport: 'commute', 'public transport': 'commute', transit: 'commute', transperth: 'commute',
  map: 'gps', maps: 'gps', gps: 'gps', navigation: 'gps', navigator: 'gps', speedometer: 'gps', compass: 'gps',
  traffic: 'traffic', 'traffic map': 'traffic', todo: 'todo', 'to do': 'todo', 'to do list': 'todo', list: 'todo', lists: 'todo', task: 'todo', tasks: 'todo',
  reminder: 'todo', reminders: 'todo', note: 'notes', notes: 'notes', clock: 'worldtime', clocks: 'worldtime', 'time zones': 'worldtime', 'world clock': 'worldtime',
  music: 'media', player: 'media', song: 'media', film: 'popcorn', films: 'popcorn', movie: 'popcorn', movies: 'popcorn', tv: 'popcorn', 'tv shows': 'popcorn',
  share: 'stocks', shares: 'stocks', stock: 'stocks', stocks: 'stocks', score: 'sports', scores: 'sports', headlines: 'news', headline: 'news',
  plane: 'flight', flights: 'flight', 'screen time': 'screentime', usage: 'screentime', calc: 'calculator', currency: 'converter', 'unit converter': 'converter',
  wiki: 'wikipedia', yt: 'youtube', ddg: 'duckduckgo', 'duck duck go': 'duckduckgo', 'web search': 'websearch', tavily: 'websearch', agenda: 'calendar', schedule: 'calendar',
};

/**
 * The card a short name is, exactly - "TransTrack", "trains", "maps", "GPS", "the traffic card" - or null. Strict, unlike [topicFor]:
 * "add milk" must not be a card, so only a card's own names, aliases and the common other words for it count.
 */
export function cardKindNamed(text: string): WidgetType | null {
  const t = plainText(text).replace(/^(?:the|a|an|my)\s+/, '').replace(/\s+card$/, '').trim();
  if (!t) return null;
  const forms = [t, stem(t)];
  for (const form of forms) if (CARD_NAMES[form]) return CARD_NAMES[form];
  for (const type of Object.keys(TOPICS) as WidgetType[]) {
    if (type === 'no' || type === 'android') continue;
    const names = [type, ...(TOPICS[type].aliases ?? []).map(plainText)];
    if (names.some((n) => forms.includes(n) || forms.includes(stem(n)))) return type;
  }
  return null;
}
