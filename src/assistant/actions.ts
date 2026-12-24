/**
 * Things you can ask Leaf Assistant to DO with a card, turned into the command line's own words ("set a timer for
 * 5 minutes" → `timer 5 minutes`), so the card does it exactly as if you'd typed the command into Root's search.
 * Plain text matching against fixed patterns - nothing is guessed or generated.
 *
 * `auto` actions only touch this phone (a timer, a note, a task, the music) and run as soon as they're asked for.
 * Everything else (a lookup, a flight, a stock, a weather place - anything that goes online once the card opens)
 * is offered as a button, so nothing leaves the phone unless you tap it.
 */
import { findSetting } from '@/assistant/rootSettings';
import { cardKindNamed } from '@/assistant/topics';
import type { WidgetType } from '@/data/rootStore';

export type Plan =
  | { kind: 'command'; command: string; auto: boolean }
  /** Add `text` to a to-do list; `listHint` is what the question called the list ("shopping list", "to do"). */
  | { kind: 'task'; text: string; listHint: string }
  /** Tick off, untick or remove a task (found by its words, on the list named or any list), or clear the ticked ones. */
  | { kind: 'task-op'; op: 'done' | 'undone' | 'remove' | 'clear-done'; text: string; listHint: string }
  /** A reminder that rings at `at` (epoch ms). */
  | { kind: 'reminder'; text: string; at: number }
  | { kind: 'timer-op'; op: 'pause' | 'resume' | 'reset' }
  | { kind: 'stopwatch-op'; op: 'stop' | 'lap' | 'reset' }
  /** Turn a card on or off (Leaf's Cards switches) or add one. `target` is how the question named it. */
  | { kind: 'power'; op: 'on' | 'off' | 'add'; target: string; /** Set when the name is a card's own ('add trains'). */ type?: WidgetType }
  | { kind: 'theme'; theme: 'light' | 'dark' | 'focus' | 'sun' }
  /** A switch under Settings → Root, named in the question's words ("compact cards", "the pinned strip"). */
  | { kind: 'setting'; on: boolean; target: string }
  /** Fold every card on Root shut, or open. */
  | { kind: 'fold'; collapsed: boolean }
  /** Pin a card to Tiles (or take it off). */
  | { kind: 'pin'; pin: boolean; target: string }
  /** Go to one of the home pages. */
  | { kind: 'page'; page: 'root' | 'tiles' | 'drawer' }
  /** A new, named list on the To do card. */
  | { kind: 'list-add'; name: string }
  | { kind: 'date' }
  /** A joke of a request - "will you marry me", "be my girlfriend", "are you single": answered in kind, with a way to get Tinder. */
  | { kind: 'flirt' }
  /**
   * Something to do in the Popcorn card: move an episode on or back, set the episode, mark a show watched, put one on the watchlist
   * or Watching, or take one off. `text` is the title as it was said.
   */
  | { kind: 'popcorn'; op: 'next' | 'back' | 'set' | 'watched' | 'watching' | 'watchlist' | 'remove'; text: string; season?: number; episode?: number };

/** The request without politeness ("can you please…", "hey leaf,") or a closing full stop. */
export function tidy(question: string): string {
  return question
    .trim()
    .replace(/[’‘`]/g, "'")
    .replace(/\s+/g, ' ')
    .replace(/^(?:hey |hi |ok |okay )?leaf[,:]?\s+/i, '')
    .replace(/^(?:(?:can|could|would|will) you\s+)?(?:please\s+)?/i, '')
    .replace(/[.!?]+$/, '')
    .replace(/\s+(?:please|for me|thanks|thank you)$/i, '')
    .replace(/[.!?]+$/, '')
    .trim();
}

const SPOKEN_OPERATORS: [RegExp, string][] = [
  [/\bplus\b|\band\b/g, '+'],
  [/\bminus\b|\btake away\b|\bless\b/g, '-'],
  [/\bmultiplied by\b|\btimes\b|\blots of\b/g, '*'],
  [/\bdivided by\b|\bover\b/g, '/'],
];

/** "5 times 6" → "5*6"; null when it isn't plain arithmetic. */
function spokenMaths(text: string): string | null {
  // "15% of 80", "20 percent of 150" → 80*15/100
  const percent = /^\s*(\d+(?:\.\d+)?)\s*(?:%|percent|per cent)\s+of\s+(\d+(?:\.\d+)?)\s*$/i.exec(text);
  if (percent) return `${percent[2]}*${percent[1]}/100`;
  let s = ` ${text.toLowerCase()} `;
  for (const [pattern, symbol] of SPOKEN_OPERATORS) s = s.replace(pattern, ` ${symbol} `);
  s = s.replace(/\s+/g, '').replace(/x(?=\d)|(?<=\d)x/g, '*');
  if (!/^[\d.+\-*/()%]+$/.test(s) || !/\d[+\-*/%]\(?\d/.test(s)) return null;
  return s;
}

const NOTE_WORDS = /^(?:notes?|my notes?|the notes?|a note)$/i;
const MEDIA_VERB: Record<string, string> = {
  pause: 'pause', stop: 'pause', resume: 'play', unpause: 'play', play: 'play', skip: 'next', next: 'next', previous: 'previous', prev: 'previous', back: 'previous',
};

const DAY_NAMES = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const SPOKEN_COUNT: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, fifteen: 15, twenty: 20, thirty: 30, 'half a': 0.5, 'half an': 0.5 };

/** "5pm", "5:30 pm", "17:00", "5" with am/pm → hours and minutes; null when it isn't a time. `vague`: it could be morning or afternoon ("5", "5:30"). */
function clockWords(hourText: string, minuteText: string | undefined, meridiem: string | undefined): { h: number; min: number; vague: boolean } | null {
  let h = Number(hourText);
  const min = minuteText ? Number(minuteText) : 0;
  if (!Number.isFinite(h) || min > 59) return null;
  const ampm = meridiem?.toLowerCase();
  if (ampm === 'pm' && h < 12) h += 12;
  if (ampm === 'am' && h === 12) h = 0;
  if (h > 23 || (!ampm && !minuteText && h > 12 && h < 24 && false)) return null;
  return { h, min, vague: !ampm && h >= 1 && h <= 12 && !hourText.startsWith('0') };
}

const MONTH = '(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*';
/** Days this doesn't read ("on 25 December", "on the 5th", "in 2 days"): better to ask again than to ring on the wrong one. */
const UNREAD_DAY = new RegExp(
  `(?:^|\\son|\\sfor)\\s+(?:the\\s+)?(?:\\d{1,2}(?:st|nd|rd|th)\\b|\\d{1,2}\\s+(?:of\\s+)?${MONTH}\\b|${MONTH}\\s+(?:the\\s+)?\\d)|\\s(?:in|after)\\s+(?:\\d+|an?|one|two|three|four|five|six|seven|a few|a couple of)\\s+(?:days?|weeks?|fortnights?|months?|years?)\\b`,
  'i',
);
const DAY_PART_HOUR: Record<string, number> = { morning: 9, afternoon: 15, evening: 18, night: 20 };

/**
 * Finds when a reminder is for in free words - "in 20 minutes", "at 5pm", "tomorrow at 9", "tonight", "on friday at 3pm" -
 * and returns that time with the words left over. Null when the text names no time. `now` is passed in so it's testable.
 */
function parseWhen(text: string, now: number): { at: number; rest: string } | null {
  let rest = ` ${text} `.replace(/\b([ap])\.\s?m\b\.?/gi, '$1m');
  const take = (pattern: RegExp): RegExpExecArray | null => {
    const found = pattern.exec(rest);
    if (found) rest = rest.replace(found[0], ' ');
    return found;
  };

  // Relative: "in 20 minutes", "in an hour", "in half an hour", "in an hour and a half", "in 1 hour 30 minutes".
  const rel = take(
    /\s(?:in|after)\s+(\d+(?:\.\d+)?|half an?|an?|one|two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty|thirty)(\s+and\s+a\s+half)?\s*(hours?|hrs?|h|minutes?|mins?|m)(?![a-z])(?:(\s+and\s+a\s+half)\b|,?\s*(?:and\s+)?(\d+)\s*(?:minutes?|mins?|m)(?![a-z]))?/i,
  );
  if (rel) {
    const n = (/^\d/.test(rel[1]) ? Number(rel[1]) : (SPOKEN_COUNT[rel[1].toLowerCase()] ?? 1)) + (rel[2] || rel[4] ? 0.5 : 0);
    const unit = rel[3].toLowerCase().startsWith('h') ? 3_600_000 : 60_000;
    return { at: now + n * unit + Number(rel[5] ?? 0) * 60_000, rest: rest.replace(/\s+/g, ' ').trim() };
  }
  if (UNREAD_DAY.test(rest)) return null;

  const base = new Date(now);
  let day = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  let explicitDay = false;
  let dayPart: string | null = null;
  let defaultHour: number | null = null;
  const part = take(/\s((?:the\s+)?day after tomorrow|tomorrow|tonight|today|this (?:morning|afternoon|evening))(?:\s+(morning|afternoon|evening|night))?\b(?!')/i);
  if (part) {
    const word = part[1].toLowerCase();
    explicitDay = true;
    dayPart = part[2]?.toLowerCase() ?? (word === 'tonight' ? 'night' : (/^this (\w+)$/.exec(word)?.[1] ?? null));
    if (word.endsWith('tomorrow')) {
      day = new Date(day.getFullYear(), day.getMonth(), day.getDate() + (word === 'tomorrow' ? 1 : 2));
      defaultHour = 9;
    } else if (word === 'tonight' || word === 'this evening') defaultHour = word === 'tonight' ? 20 : 18;
    else if (word === 'this morning') defaultHour = 9;
    else if (word === 'this afternoon') defaultHour = 15;
  }
  const weekday = take(/\s(?:on\s+|next\s+|this\s+)?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)(?:\s+(morning|afternoon|evening|night))?\b(?!')/i);
  if (weekday) {
    const target = DAY_NAMES.indexOf(weekday[1].toLowerCase());
    const ahead = (target - day.getDay() + 7) % 7 || 7;
    day = new Date(day.getFullYear(), day.getMonth(), day.getDate() + ahead);
    explicitDay = true;
    defaultHour = 9;
    dayPart = weekday[2]?.toLowerCase() ?? dayPart;
  }
  if (dayPart) defaultHour = DAY_PART_HOUR[dayPart] ?? defaultHour;

  let clock: { h: number; min: number; vague: boolean } | null = null;
  const named = take(/\sat\s+(noon|midday|midnight)\b/i);
  const withAt = named ? null : take(/\sat\s+(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?\b/i);
  if (named) clock = { h: named[1].toLowerCase() === 'midnight' ? 24 : 12, min: 0, vague: false };
  else if (withAt) clock = clockWords(withAt[1], withAt[2], withAt[3]);
  else {
    const bare = take(/\s(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)\b/i) ?? take(/\s([01]?\d|2[0-3]):([0-5]\d)\b()/);
    if (bare) clock = clockWords(bare[1], bare[2], bare[3] || undefined);
  }
  if (!clock && defaultHour === null && !explicitDay) return null;
  let h = clock?.h ?? defaultHour ?? 9;
  const min = clock?.min ?? 0;
  const timeOn = (hour: number, daysOn = 0) => new Date(day.getFullYear(), day.getMonth(), day.getDate() + daysOn, hour, min, 0).getTime();
  if (clock?.vague) {
    // "tonight at 8" is 8 pm (and at 12, midnight); a bare "at 5" already gone this morning is this afternoon's.
    if (dayPart && dayPart !== 'morning') h += h < 12 ? 12 : dayPart === 'night' ? 12 : 0;
    else if (!dayPart && h < 12 && timeOn(h) <= now && timeOn(h + 12) > now) h += 12;
  }
  let at = timeOn(h);
  // "at 5pm" said after 5pm means tomorrow's; "tonight" or "today" with no time, said too late in it, is an hour from now.
  if (at <= now) at = clock ? timeOn(h, 1) : now + 3_600_000;
  return { at, rest: rest.replace(/\s+/g, ' ').trim() };
}

/**
 * A question put into the command line's own words, when it fits one: "what's the weather in Kenya" → `weather Kenya`,
 * "what is 100 usd in eur" → `convert 100 usd to eur`, "news from bbc" → `news bbc`. Candidates, best first, for the caller
 * to try against the real command parsers - the first one a parser accepts is used, so a candidate that doesn't fit is harmless.
 * Plain pattern matching, no guessing: a question that names nothing the command line does gives none.
 */
export function fitToCommand(question: string): string[] {
  const t = tidy(question);
  if (!t) return [];
  // The question frame ("what's the", "show me", "tell me about") dropped: what's left is what is being asked about.
  const core = t
    .replace(/^(?:what(?:'s| is| are| were)|how(?:'s| is| are)|tell me(?: about)?|show me|give me|find me|get me|i (?:want|need|would like) to (?:see|know|check)|i'd like to (?:see|know|check)|can i (?:see|get)|check|look at)\s+/i, '')
    .replace(/^(?:the|a|an|my)\s+/i, '')
    .trim();
  const out: string[] = [];
  const add = (s: string) => {
    const c = s.trim().replace(/\s+/g, ' ');
    if (c && !out.includes(c)) out.push(c);
  };
  // A place or topic without the time words said after it ("Sydney tomorrow", "Perth Airport now").
  const clip = (s: string) => s.replace(/\s+(?:today|tomorrow|tonight|now|right now|at the moment|this (?:week|weekend|morning|afternoon|evening)|please)$/i, '');
  let m: RegExpExecArray | null;

  // Weather somewhere.
  if ((m = /\b(?:weather|forecast|temperature)\b.*?\b(?:in|for|at)\s+(.+)$/i.exec(core))) add(`weather ${clip(m[1])}`);
  else if ((m = /\b(?:is it|will it|going to)\s+(?:be\s+)?(?:raining|rain|snow|snowing|sunny|hot|cold|warm|windy)\b.*?\b(?:in|at)\s+(.+)$/i.exec(core))) add(`weather ${clip(m[1])}`);

  // Conversions: "100 usd in eur", "5 km as miles".
  if ((m = /(-?\d+(?:\.\d+)?)\s*([a-z°$€£¥/]+(?:\s[a-z]+)?)\s+(?:to|in|into|as)\s+([a-z°$€£¥/]+)\s*$/i.exec(core))) add(`convert ${m[1]} ${m[2]} to ${m[3]}`);

  // "How many cm in 5 inches", "how many km is 10 miles", "how much is 3 cups in ml".
  if ((m = /\bhow (?:many|much)\s+([a-z°/²]+(?:\s[a-z]+)?)\s+(?:are\s+|is\s+|in\s+|there\s+in\s+|do\s+i\s+get\s+in\s+|make\s+up\s+)+(?:in\s+)?(-?\d+(?:\.\d+)?)\s*([a-z°/²]+(?:\s[a-z]+)?)\s*$/i.exec(core))) add(`convert ${m[2]} ${m[3]} to ${m[1]}`);
  // "20 c in f" without the question frame is covered above; "convert 5 km" alone is asking for the unit.

  // News from a source, scores for a league or team.
  if ((m = /\b(?:news|headlines?)\b.*?\b(?:from|on|by)\s+(.+)$/i.exec(core))) add(`news ${m[1]}`);
  if ((m = /^(?:scores?|results?|fixtures?)\s+(?:for|of|from)\s+(.+)$/i.exec(core))) add(`scores ${m[1]}`);
  if (/^(.+?)\s+(?:scores?|results?|fixtures?|game|match)$/i.test(core)) add(core);

  // Films and shows.
  if ((m = /\b(?:movie|film|series|anime|tv show|show)\s+(?:called\s+|named\s+)?(.+)$/i.exec(core)) && !/^(?:to|for|on|about|tonight|today|that|i|we)\b/i.test(m[1])) add(`movie ${m[1]}`);
  if ((m = /^where (?:can|do|could) (?:i|we) (?:watch|stream|see)\s+(.+?)(?:\s+(?:online|for free))?$/i.exec(core))) add(`watch ${m[1]}`);

  // Naming a service: Wikipedia, DuckDuckGo, Google, YouTube, a web search (DuckDuckGo). These open a card or a browser, so they're taps.
  if ((m = /\bwiki(?:pedia)?\s+(?:for\s+|about\s+|on\s+)?(.+)$/i.exec(core))) add(`wiki ${m[1]}`);
  if ((m = /^(?:look up|read about|search)\s+(.+?)\s+(?:on|in)\s+wikipedia$/i.exec(core))) add(`wiki ${m[1]}`);
  if ((m = /\b(?:duckduckgo|duck duck go|ddg)\s*(?:for|about)?\s*(.+)$/i.exec(core))) add(`ddg ${m[1]}`);
  if ((m = /\byoutube\s*(?:for|search(?:\s+for)?)?\s*(.+)$/i.exec(core)) ?? (m = /^(?:search|look up|find)\s+(.+?)\s+on\s+youtube$/i.exec(core))) add(`youtube ${m[1]}`);
  if ((m = /\bgoogle\s*(?:for|search(?:\s+for)?)?\s*(.+)$/i.exec(core)) ?? (m = /^(?:search|look up|find)\s+(.+?)\s+on\s+google$/i.exec(core))) add(`google ${m[1]}`);

  // A share price: only for something that looks like a ticker (AAPL, BTC-USD), not a company's name.
  if ((m = /\b(?:stock|share|shares|ticker)\s+(?:price\s+)?(?:of|for)?\s*\$?([A-Za-z][A-Za-z0-9.^=-]{0,11})$/i.exec(core)) && (/[A-Z]/.test(m[1]) || m[1].length <= 4) && !/^(?:market|markets|price|prices|today|now)$/i.test(m[1])) add(`stock ${m[1].toUpperCase()}`);

  // Driving: the traffic command takes "traffic to X" and "drive to X".
  if ((m = /\b(?:traffic|drive|driving|commute)\b.*?\b(?:to|towards)\s+(.+)$/i.exec(core))) {
    add(`traffic to ${clip(m[1])}`);
    add(`drive to ${clip(m[1])}`);
  }

  // The words as they are, minus the frame ("what's the stopwatch" → "stopwatch").
  if (core && core !== t) add(core);
  return out;
}

/** "how many days until christmas" → "christmas"; null when it isn't asking for a day count. */
export function untilTarget(question: string): string | null {
  const m = /^(?:how (?:many )?(?:days?|long|much time)(?: is it| are there| do i have| left)?|days?|when is)\s+(?:until|till|to|before|left until|left till)?\s*(?:the\s+|my\s+)?(.+?)\s*$/i.exec(tidy(question));
  const target = m?.[1]?.replace(/\s+(?:left|to go)$/i, '').trim();
  return target && target.length >= 3 ? target : null;
}

const capitalise = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** Asking the assistant out, to marry, or if it's single - each a joke, never a command. (The question is already stripped of "will you", "can you".) */
const FLIRT = [
  /^(?:ever\s+)?(?:marry|date|kiss|hug|go out with|go on a date with|be with|love|like|fancy|elope with)\s+me\b/i,
  /\b(?:be|become)\s+my\s+(?:girlfriend|boyfriend|partner|wife|husband|valentine|date|lover|bae|bff|soulmate)\b/i,
  /^(?:i|we)\s+(?:love|like|fancy|adore)\s+you\b/i,
  /^i\s+(?:have|got)\s+a\s+crush\s+on\s+you\b/i,
  /^do you (?:love|like|fancy|want)\s+me\b/i,
  /^are you (?:single|taken|seeing anyone|available|free tonight)\b/i,
  /^(?:do you have|have you got)\s+a\s+(?:girlfriend|boyfriend|partner|crush|date)\b/i,
  /^(?:wanna|want to|shall we|let'?s)\s+(?:go out|date|go on a date|get married|get hitched|hook up|elope)\b/i,
  /^(?:marry|date)\s+(?:me|us)\b/i,
];

const WATCHLIST = /(?:watch\s?list|to[- ]watch(?:\s+list)?|watch\s+later)/.source;
const WATCHING = /(?:currently\s+watching|watching(?:\s+list)?|watching\s+now)/.source;
const POPCORN_LISTS = /(?:watch\s?list|to[- ]watch(?:\s+list)?|watch\s+later|currently\s+watching|watching(?:\s+list)?|watched(?:\s+list)?|popcorn(?:\s+card)?|movies|tv shows|shows|library)/.source;

/** Movies, shows and anime in the Popcorn card: "next episode of Severance", "add Dune to my watchlist", "mark Arcane as watched". */
function popcornPlan(t: string): Plan | null {
  let m: RegExpExecArray | null;
  const show = (op: Extract<Plan, { kind: 'popcorn' }>['op'], text: string, rest: { season?: number; episode?: number } = {}): Plan => ({ kind: 'popcorn', op, text: text.trim(), ...rest });

  // The episode you're on, moved on or back.
  if ((m = /^(?:i\s+)?(?:just\s+)?(?:watched|finished|saw|completed)\s+(?:the\s+)?(?:next\s+|another\s+|an?\s+|one\s+more\s+)?episode\s+(?:of|from)\s+(.+)$/i.exec(t))) return show('next', m[1]);
  if ((m = /^(?:go\s+to\s+|move\s+to\s+|skip\s+to\s+|advance\s+to\s+)?(?:the\s+)?next\s+episode\s+(?:of|for|on|in)\s+(.+)$/i.exec(t))) return show('next', m[1]);
  if ((m = /^(?:increment|advance|bump)\s+(?:the\s+)?(?:episode\s+(?:of|for|on)\s+)?(.+)$/i.exec(t))) return show('next', m[1]);
  if ((m = /^(?:go\s+back|back\s+up|undo)\s+(?:an?\s+|one\s+)?episode\s+(?:of|on|for|in)\s+(.+)$/i.exec(t)) ?? (m = /^(?:previous|last)\s+episode\s+(?:of|for|on|in)\s+(.+)$/i.exec(t))) return show('back', m[1]);
  // "I'm on season 2 episode 5 of Severance", "set Severance to S2 E5".
  if ((m = /^i(?:'m| am)\s+(?:up to|on|at)\s+(?:s|season\s*)(\d+)[\s,]*(?:e|ep|episode\s*)(\d+)\s+(?:of|on|in)\s+(.+)$/i.exec(t))) return show('set', m[3], { season: Number(m[1]), episode: Number(m[2]) });
  if ((m = /^(?:set|put|move)\s+(.+?)\s+(?:to|at|on)\s+(?:s|season\s*)(\d+)[\s,]*(?:e|ep|episode\s*)(\d+)$/i.exec(t))) return show('set', m[1], { season: Number(m[2]), episode: Number(m[3]) });

  // Done with a show or film.
  if ((m = /^(?:mark|set)\s+(.+?)\s+as\s+(?:watched|seen|finished|completed?)$/i.exec(t)) ?? (m = /^i(?:'ve| have)?\s*(?:just\s+)?(?:finished\s+watching|watched\s+all\s+of|seen\s+all\s+of)\s+(.+)$/i.exec(t)) ?? (m = /^i(?:'ve| have)\s+watched\s+(.+)$/i.exec(t))) return show('watched', m[1]);

  // Wanting to watch it, or watching it now.
  if ((m = new RegExp(`^(?:add|put|save|stick)\\s+(.+?)\\s+(?:to|on|onto|in|into)\\s+(?:my|the|our)?\\s*${WATCHLIST}$`, 'i').exec(t))) return show('watchlist', m[1]);
  if ((m = new RegExp(`^${WATCHLIST}\\s+(.+)$`, 'i').exec(t))) return show('watchlist', m[1]);
  if ((m = /^(?:i\s+)?(?:want|wanna)\s+to\s+watch\s+(.+)$/i.exec(t))) return show('watchlist', m[1]);
  if ((m = /^(?:start|begin)\s+watching\s+(.+)$/i.exec(t)) ?? (m = /^i(?:'m| am)\s+(?:now\s+)?watching\s+(.+)$/i.exec(t)) ?? (m = new RegExp(`^(?:add|put)\\s+(.+?)\\s+(?:to|on|in)\\s+(?:my|the)?\\s*${WATCHING}$`, 'i').exec(t))) return show('watching', m[1]);

  // Off the lists.
  if ((m = new RegExp(`^(?:remove|delete|take|drop|get rid of)\\s+(.+?)\\s+(?:from|off|out of)\\s+(?:my|the|our)?\\s*${POPCORN_LISTS}$`, 'i').exec(t))) return show('remove', m[1]);
  return null;
}

export function planAction(question: string, now = Date.now()): Plan | null {
  const t = tidy(question);
  if (!t) return null;
  let m: RegExpExecArray | null;

  // Jokes about dating the assistant ("marry me", "be my girlfriend", "are you single").
  if (FLIRT.some((pattern) => pattern.test(t))) return { kind: 'flirt' };

  // Popcorn: before the task patterns, which would take "add X to my watchlist" for a to-do.
  const popcorn = popcornPlan(t);
  if (popcorn) return popcorn;

  // The running timer and stopwatch.
  if (/^(?:pause|hold|freeze)\s+(?:the|my)?\s*timer$/i.test(t)) return { kind: 'timer-op', op: 'pause' };
  if (/^(?:resume|continue|unpause|restart)\s+(?:the|my)?\s*timer$/i.test(t)) return { kind: 'timer-op', op: 'resume' };
  if (/^(?:stop|cancel|reset|clear|end|dismiss|turn off)\s+(?:the|my)?\s*timer$/i.test(t)) return { kind: 'timer-op', op: 'reset' };
  if (/^(?:stop|pause)\s+(?:the|my)?\s*stop\s?watch$/i.test(t)) return { kind: 'stopwatch-op', op: 'stop' };
  if (/^(?:reset|clear)\s+(?:the|my)?\s*stop\s?watch$/i.test(t)) return { kind: 'stopwatch-op', op: 'reset' };
  if (/^(?:lap|(?:take|mark|record|add)\s+a\s+lap)(?:\s+(?:on\s+)?(?:the|my)\s*stop\s?watch)?$/i.test(t)) return { kind: 'stopwatch-op', op: 'lap' };

  // Reminders - "remind me to call mum at 5pm", "remind me in 20 minutes to ring the bank", "set a reminder for tomorrow at 9: dentist".
  if ((m = /^remind me\s+(.+)$/i.exec(t)) ?? (m = /^(?:set|add|create|make|new)\s+(?:a\s+|an\s+)?reminder(?:\s+(?:to|for|about|that))?\s+(.+)$/i.exec(t))) {
    const when = parseWhen(m[1], now);
    const text = when ? capitalise(when.rest.replace(/^(?:to|about|that|for|:)\s+/i, '').replace(/\s+(?:at|on|for|in|by)$/i, '').trim()) : '';
    if (when && text) return { kind: 'reminder', text, at: when.at };
  }

  // Tasks already on a list. "Put eggs back on the list" is an untick, not a new task called "eggs back".
  if ((m = /^put\s+(.+?)\s+back(?:\s+(?:on|onto|to|in)\s+(?:my|the|our)?\s*(.+))?$/i.exec(t))) return { kind: 'task-op', op: 'undone', text: m[1], listHint: m[2] ?? '' };
  const listAfter = '(?:\\s+(?:on|in|from|off|of)\\s+(?:my|the|our)?\\s*(.+))?';
  if ((m = new RegExp(`^(?:tick|check|cross)\\s+off\\s+(.+?)${listAfter}$`, 'i').exec(t))) return { kind: 'task-op', op: 'done', text: m[1], listHint: m[2] ?? '' };
  // "tick fruit off the shopping list", "check milk off of my list" - the task first, then off.
  if ((m = /^(?:tick|check|cross)\s+(.+?)\s+off(?:\s+(?:(?:of|on|from|in)\s+)?(?:(?:my|the|our)\s+)?(.+))?$/i.exec(t))) return { kind: 'task-op', op: 'done', text: m[1], listHint: m[2] ?? '' };
  if ((m = new RegExp(`^(?:mark|set)\\s+(.+?)\\s+(?:as\\s+)?(?:done|complete|completed|finished)${listAfter}$`, 'i').exec(t))) return { kind: 'task-op', op: 'done', text: m[1], listHint: m[2] ?? '' };
  if ((m = new RegExp(`^(?:untick|uncheck|un-?mark)\\s+(.+?)${listAfter}$`, 'i').exec(t)) ?? (m = new RegExp(`^(?:mark|set)\\s+(.+?)\\s+(?:as\\s+)?(?:not done|incomplete|not finished|to do)${listAfter}$`, 'i').exec(t))) return { kind: 'task-op', op: 'undone', text: m[1], listHint: m[2] ?? '' };
  if ((m = /^(?:clear|remove|delete)\s+(?:all\s+)?(?:the\s+)?(?:completed|done|finished|ticked(?:[- ]off)?)(?:\s+(?:tasks?|items?|to-?dos?))?(?:\s+(?:from|on|in|of)\s+(?:my|the|our)?\s*(.+))?$/i.exec(t))) return { kind: 'task-op', op: 'clear-done', text: '', listHint: m[1] ?? '' };
  if ((m = /^(?:remove|delete|take|cross)\s+(.+?)\s+(?:off|from|out of)\s+(?:my|the|our)?\s*(.+)$/i.exec(t))) return { kind: 'task-op', op: 'remove', text: m[1], listHint: m[2] };
  if ((m = /^(?:remove|delete)\s+(?:the\s+)?task\s+(.+)$/i.exec(t))) return { kind: 'task-op', op: 'remove', text: m[1], listHint: '' };

  // The look of the app.
  if ((m = /^(?:switch|change|set|go|turn|use)\s+(?:over\s+)?(?:to|on)?\s*(?:the\s+)?(light|dark|focus|sun)(?:\s+(?:theme|mode))?$/i.exec(t)) ?? (m = /^(light|dark|focus|sun)\s+(?:theme|mode)$/i.exec(t)) ?? (m = /^make it\s+(light|dark)$/i.exec(t))) {
    return { kind: 'theme', theme: m[1].toLowerCase() as 'light' | 'dark' | 'focus' | 'sun' };
  }

  // Settings → Root: "show the pinned strip", "hide pinned widgets", "make cards compact", "compact cards off".
  if ((m = /^(show|hide|enable|disable|use|stop using|start using)\s+(?:the\s+|my\s+)?(.+)$/i.exec(t))) {
    const verb = m[1].toLowerCase();
    if (findSetting(m[2])) return { kind: 'setting', on: !['hide', 'disable', 'stop using'].includes(verb), target: m[2] };
  }
  if ((m = /^(?:make|keep|set)\s+(?:my\s+|the\s+)?(?:root\s+)?cards\s+(compact|smaller|small|dense|tight|bigger|larger|normal|roomy|spacious|full size)$/i.exec(t))) {
    return { kind: 'setting', on: /^(?:compact|smaller|small|dense|tight)$/i.test(m[1]), target: 'compact cards' };
  }
  if ((m = /^(.+?)\s+(on|off)$/i.exec(t)) && findSetting(m[1])) return { kind: 'setting', on: m[2].toLowerCase() === 'on', target: m[1] };
  if (/^(?:collapse|fold|shrink|close|minimi[sz]e)\s+(?:all\s+)?(?:of\s+)?(?:my\s+|the\s+)?(?:root\s+)?cards$/i.test(t) || /^collapse all$/i.test(t)) return { kind: 'fold', collapsed: true };
  if (/^(?:expand|unfold|open|unfurl|maximi[sz]e)\s+(?:all\s+)?(?:of\s+)?(?:my\s+|the\s+)?(?:root\s+)?cards$/i.test(t) || /^expand all$/i.test(t)) return { kind: 'fold', collapsed: false };
  if ((m = /^(pin|unpin)\s+(?:the\s+|my\s+)?(.+?)(?:\s+card)?(?:\s+(?:to|on)\s+(?:tiles|home|the home screen))?$/i.exec(t))) return { kind: 'pin', pin: m[1].toLowerCase() === 'pin', target: m[2] };
  if ((m = /^(?:go|jump|switch|swipe|take me|navigate)\s+(?:back\s+)?(?:to|onto)\s+(?:the\s+)?(root|tiles|home(?:\s*screen)?|drawer|app drawer|all apps|apps)(?:\s+page)?$/i.exec(t))) {
    const where = m[1].toLowerCase();
    return { kind: 'page', page: where === 'root' ? 'root' : /^(?:drawer|app drawer|all apps|apps)$/.test(where) ? 'drawer' : 'tiles' };
  }
  if ((m = /^(?:make|create|start|add|new)\s+(?:me\s+)?(?:a\s+|another\s+)?(?:new\s+)?(?:to[- ]?do\s+|task\s+)?list\s+(?:called|named|for|about|:)?\s*(.+)$/i.exec(t))) return { kind: 'list-add', name: capitalise(m[1].replace(/\s+list$/i, '').trim()) };

  // Cards on and off - "turn off TransTrack", "switch on the weather card", "add a stocks card".
  if ((m = /^(?:turn|switch)\s+(on|off)\s+(?:the\s+|my\s+)?(.+?)(?:\s+card)?$/i.exec(t))) return { kind: 'power', op: m[1].toLowerCase() as 'on' | 'off', target: m[2] };
  if ((m = /^(enable|disable)\s+(?:the\s+|my\s+)?(.+?)(?:\s+card)?$/i.exec(t))) return { kind: 'power', op: m[1].toLowerCase() === 'enable' ? 'on' : 'off', target: m[2] };
  if ((m = /^(?:add|create|new|make)\s+(?:me\s+)?(?:a|an|the)?\s*(.+?)\s+card$/i.exec(t))) return { kind: 'power', op: 'add', target: m[1] };
  // "Add TransTrack", "add trains", "add GPS", "add maps": a card's own name, said bare. Anything else ("add milk") is for the patterns below.
  if ((m = /^(?:add|create|new|make)\s+(?:me\s+)?(?:a\s+|an\s+|the\s+|my\s+)?(.+)$/i.exec(t))) {
    const named = cardKindNamed(m[1]);
    if (named) return { kind: 'power', op: 'add', target: m[1], type: named };
  }

  // Today.
  if (/^(?:what(?:'s| is)?\s+)?(?:the\s+)?(?:date|day)(?:\s+(?:today|is it|it is|is it today))?$/i.test(t) || /^what day is (?:it|today)$/i.test(t) || /^(?:today's|todays)\s+date$/i.test(t)) return { kind: 'date' };

  // Timers - "set a timer for 5 minutes", "start a 10 minute timer", "timer 5m".
  if ((m = /^(?:set|start|create|make|put on|begin)\s+(?:me\s+)?(?:a|an|the)?\s*(timer|alarm)\s+(?:(?:for|of|to)\s+)?(.+)$/i.exec(t)) && !(/^alarm$/i.test(m[1]) && /^\d+$/.test(m[2]))) return { kind: 'command', command: `timer ${m[2]}`, auto: true };
  if ((m = /^(?:set|start|create|make|put on|begin)\s+(?:me\s+)?(?:(?:a|an|the)\s+)?((?:half(?: an?)?|one|two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty|thirty)\b.*?|\d.*?)[\s-]*(?:timer|alarm)$/i.exec(t))) return { kind: 'command', command: `timer ${m[1]}`, auto: true };
  if ((m = /^timer\s+(?:for\s+)?((?:\d|(?:half an?|an?|one|two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty|thirty)\s).*)$/i.exec(t))) return { kind: 'command', command: `timer ${m[1]}`, auto: true };
  if (/^(?:start|begin|run)\s+(?:the|a|my)?\s*stop\s?watch$/i.test(t)) return { kind: 'command', command: 'stopwatch', auto: true };

  // Notes - "take a note that…", "note down…", "add a note: …".
  if ((m = /^(?:take|make|write|jot|save)\s+(?:a\s+)?note(?:\s+(?:that|to|saying|of))?[:,]?\s+(.+)$/i.exec(t))) return { kind: 'command', command: `note ${m[1]}`, auto: true };
  if ((m = /^(?:note|write|jot)\s+down(?:\s+that)?[:,]?\s+(.+)$/i.exec(t))) return { kind: 'command', command: `note ${m[1]}`, auto: true };
  if ((m = /^(?:add|create|new)\s+(?:a\s+)?note[:,]?\s+(.+)$/i.exec(t))) return { kind: 'command', command: `note ${m[1]}`, auto: true };

  // Tasks - "add milk to my shopping list", "add a task: call mum".
  if ((m = /^(?:add|new|create)\s+(?:a\s+)?(?:task|todo|to do)[:,]?\s+(.+)$/i.exec(t))) return { kind: 'task', text: m[1], listHint: '' };
  // The last "to my…" is the list: "add go to the shops to my shopping list".
  if (
    (m = /^(?:add|put)\s+(.+)\s+(?:to|on|onto|into|in)\s+(?:my|the|our)\s+((?:to[- ]?do\b\s*)?(?:(?!(?:to|on|onto|into|in)\s)\S+(?:\s+|$))*)$/i.exec(t)) ??
    (m = /^(?:add|put)\s+(.+?)\s+(?:to|on|onto|into|in)\s+(?:my|the|our)?\s*(.+)$/i.exec(t))
  ) {
    const target = m[2].trim();
    if (NOTE_WORDS.test(target)) return { kind: 'command', command: `note ${m[1]}`, auto: true };
    return { kind: 'task', text: m[1], listHint: target };
  }

  // The music - "pause the music", "skip this song", "play".
  if ((m = /^(pause|stop|resume|unpause|play|skip|next|previous|prev|back)(?:\s+(?:the|this|my|that|some|a))?(?:\s+(?:music|song|songs|track|tune|playing|playback|audio|podcast|video))?$/i.exec(t))) {
    const verb = m[1].toLowerCase();
    const hasNoun = /\s(?:music|song|songs|track|tune|playing|playback|audio|podcast|video)$/i.test(t);
    // Bare "stop", "back" and "next" mean other things; the safe ones can stand alone.
    if (hasNoun || ['pause', 'resume', 'unpause', 'skip', 'play'].includes(verb)) return { kind: 'command', command: MEDIA_VERB[verb], auto: true };
  }
  if ((m = /^(?:go|jump)\s+back(?:\s+(?:a|one|1))?\s+(?:song|track)$/i.exec(t))) return { kind: 'command', command: 'previous', auto: true };

  // Answers that are the card's own sum - shown, with a button to open the card.
  if ((m = /^(?:what(?:'s| is)|whats|calculate|calc|work out|how much is|compute)\s+(.+)$/i.exec(t))) {
    const sum = spokenMaths(m[1]);
    if (sum) return { kind: 'command', command: `calc ${sum}`, auto: false };
  }
  const bare = spokenMaths(t);
  if (bare) return { kind: 'command', command: `calc ${bare}`, auto: false };
  if ((m = /^how (?:many|much)\s+([a-z°]+)\s+(?:is|are|in)\s+(-?\d+(?:\.\d+)?|an?(?=\s))\s*([a-z°]+(?:\s[a-z]+)?)$/i.exec(t))) return { kind: 'command', command: `${/^a/i.test(m[2]) ? 1 : m[2]} ${m[3]} to ${m[1]}`, auto: false };
  if ((m = /^(?:convert\s+)?(-?\d+(?:\.\d+)?\s*[a-z°$€£¥/]+(?:\s[a-z]+)?\s+(?:to|in|into)\s+[a-z°$€£¥/]+)$/i.exec(t))) return { kind: 'command', command: `convert ${m[1]}`, auto: false };

  // Lookups that go online once the card opens - a button, never automatic.
  if ((m = /^(?:track|follow)\s+(?:my\s+)?(?:flight\s+)?([a-z]{2}\s?\d{1,4}[a-z]?)$/i.exec(t))) return { kind: 'command', command: `flight ${m[1]}`, auto: false };
  if ((m = /^check\s*-?\s*in\s+(?:to\s+|for\s+)?(?:flight\s+)?(.+)$/i.exec(t))) return { kind: 'command', command: `check in ${m[1]}`, auto: false };
  if ((m = /^(?:look\s*up|find|search(?:\s+for)?|tell me about|what(?:'s| is))\s+(?:the\s+)?(?:movie|film|show|series|tv show|anime)\s+(.+)$/i.exec(t))) return { kind: 'command', command: `movie ${m[1]}`, auto: false };
  if ((m = /^(?:follow|add|track|watch)\s+(?:the\s+)?(?:stock|ticker|shares?)\s+(?:of\s+)?([a-z0-9.^=-]{1,12})$/i.exec(t))) return { kind: 'command', command: `stock ${m[1]}`, auto: false };
  return null;
}

/** "time in kenya", "what's the time in São Paulo" → the place; null when no place is asked about. */
export function timePlace(question: string): string | null {
  const m = /\b(?:time|clock|hour)\b.*?\b(?:in|at|for)\s+(?:the\s+)?(.+?)\s*[?.!]*$/i.exec(tidy(question).replace(/\bis it\b/i, ''));
  const place = m?.[1]
    ?.replace(/^(?:now|right now|currently|there)\s+(?:in\s+)?/i, '')
    .replace(/\s+(?:right now|now|today|currently|at the moment)$/i, '')
    .trim();
  return place && place.length >= 2 ? place : null;
}

const WEEKDAY = '(?:mon|tues|wednes|thurs|fri|satur|sun)day';
/** When, said after a place ("Perth tomorrow", "Perth on Friday"). */
const WEATHER_WHEN = new RegExp(
  `(?:^|\\s+)(?:(?:in|on|for|at|this|next)\\s+(?:the\\s+)?)?(?:right now|now|today|tomorrow|tonight|moment|later|week|weekend|(?:(?:tomorrow|${WEEKDAY})\\s+)?(?:morning|afternoon|evening|night)|${WEEKDAY})$`,
  'i',
);
/** A time, not a place: "in the morning", "for the weekend", "at 5pm", "in the next hour". */
const NOT_A_PLACE = /^(?:(?:the|near me|me|here|outside|moment|week|weekend|rest|evenings?|mornings?|afternoons?|noon|midday|midnight|lunch(?:time)?|dinner(?:time)?|general)$|\d|(?:next|coming|an?|rest of|\w+ (?:minutes?|hours?|days?))\b)/i;

/** A place without the day or time said after it; "" when that's all there is. */
export function placeOnly(text: string): string {
  let place = text.trim();
  for (let last = ''; last !== place; ) {
    last = place;
    place = place.replace(WEATHER_WHEN, '').trim();
  }
  return NOT_A_PLACE.test(place) ? '' : place;
}

/** "weather in perth" → "perth". */
export function weatherPlace(question: string): string | null {
  const t = tidy(question);
  const m =
    /\b(?:in|for|at|near)\s+(?:the\s+)?([^?.!]+?)\s*(?:today|tomorrow|tonight|now|right now|this (?:week|weekend|morning|afternoon|evening))?\s*[?.!]*$/i.exec(t) ??
    /^weather\s+(?!(?:like|doing|forecast|update|report|warnings?|radar|card|app|looking|going|is|was|will|later|outside|please)\b)([^?.!]+)$/i.exec(t);
  const place = m ? placeOnly(m[1]) : '';
  if (!place || /^(?:my|me|us|the|this|that|it|here|outside|town|city|area)\b/i.test(place) || place.length < 2) return null;
  return place;
}
