import * as Linking from 'expo-linking';
import { Sparkles, type LucideIcon } from 'lucide-react-native';

import { ask } from '@/assistant/answer';
import { placeOnly, planAction } from '@/assistant/actions';
import { popcornLookup, type Lookup } from '@/assistant/lookups';
import { cardSearchQuery, searchCards } from '@/assistant/search';
import { cardKindNamed } from '@/assistant/topics';
import { useAssistantSheet, useAssistantStore } from '@/assistant/store';
import { serviceKey } from '@/data/connectionsStore';
import { useLiveStore } from '@/data/liveStore';
import { useRootStore, type RootCard, type WidgetType } from '@/data/rootStore';
import { mediaCommand } from '@/native/notifications';
import { cardName, cardTitle, isWidgetEnabled, WIDGET_ORDER, WIDGETS } from '@/root/registry';
import { resetFor } from '@/root/widgets/FlightWidget';
import { dictionaryAsk } from '@/assistant/specifiers';
import { labelOf } from '@/root/widgets/dictionary/languages';
import { refreshPacks, usePackStore } from '@/root/widgets/dictionary/packs';
import { searchPack } from '@/native/dictionary';
import { fetchNo } from '@/root/widgets/NoWidget';
import { withNewPage } from '@/root/widgets/NotesWidget';
import { sendReminder, withPocketItem } from '@/root/widgets/pocket/model';
import { whenLabel, withNewTask } from '@/root/widgets/TodoWidget';
import { trafficCommand } from '@/root/widgets/traffic/command';
import { parseQuery } from '@/root/widgets/flight/api';
import { CURRENCIES } from '@/root/widgets/converter/currencies';
import { convertUnits, UNITS, unitLabel, type ConverterCategory } from '@/root/widgets/converter/units';
import { PRESET_FEEDS, type FeedSource } from '@/root/widgets/news/feed';
import { searchTitles } from '@/root/widgets/popcorn/tmdb';
import { fetchTeams, LEAGUES } from '@/root/widgets/sports/api';
import { searchPlaces } from '@/root/widgets/weather/api';
import { CITIES, cityFor, DEFAULT_ZONES, partsIn } from '@/root/widgets/WorldTimeWidget';
import { toast } from '@/ui/toast';
import { evaluate, formatNumber } from '@/utils/calc';
import { mediaLine } from '@/utils/mediaArtist';
import { cancelTimerAlarm, scheduleTimerAlarm } from '@/utils/timerAlarm';
import { pad } from '@/utils/formatTime';
import { GAP } from '@/utils/gap';
import { CommandFailed, online } from '@/utils/offline';

/**
 * Root's command line: type into Root's search and it acts - 
 *   weather perth · flight QF72 · check in QF9 · timer 5m · stopwatch
 *   2*2 (or calc 2*2) · convert 5m to cm · 100 usd to eur
 *   time nairobi perth · note … · todo … · stock AAPL · google … · youtube …
 *   traffic · drive to work · when to leave for the airport (see traffic/command.ts)
 *   play · pause · next · previous · now playing · no · news bbc · movie dune
 *   scores nba · arsenal score · a card's name ("weather", "work") → its live summary
 * Each returns a preview (often the answer itself) and what running it does.
 */
export interface Command {
  key: string;
  /** The widget it opens (for its icon). */
  type: WidgetType;
  /** The answer or what will happen: "2 × 2 = 4", "Weather in Perth". */
  title: string;
  sub: string;
  /** Throws [CommandFailed] when it comes to nothing, saying why. */
  run: () => void | Promise<void>;
  /** The answer itself, for Leaf Assistant to say rather than only opening the card. */
  look?: Lookup;
  /** Leaf Assistant's answer: its own icon, and shown even when the card it came from is switched off. */
  assistant?: { icon: LucideIcon };
}

// Regexes are built once here, not on every keystroke (none is global except RE_DURATION_PART, which matchAll copies).
const RE_DURATION_PLAIN = /^\d+(\.\d+)?$/;
const RE_DURATION_PART = /(\d+(?:\.\d+)?)\s*(hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)(?![a-z])/g;
const RE_SPOKEN_COUNT = /\b(half(?:\s+an?)?|an?|one|two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty|thirty)(\s+and\s+a\s+half)?[\s-]+(?=(?:hours?|minutes?|mins?|seconds?)\b)/g;
const SPOKEN_COUNT: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, fifteen: 15, twenty: 20, thirty: 30 };
const RE_WEATHER = /^(?:weather|w)\s+(?:(?:in|for|at)\s+)?(.+)$/i;
const RE_FLIGHT = /^(flight|track|check\s*-?\s*in|checkin)\s+(?:(?:to|for|on|my|the)\s+)*(?:flight\s+)?(.+)$/i;
const RE_CHECK = /check/i;
const RE_TIMER = /^(?:timer|t)\s+(.+)$/i;
const RE_STOPWATCH = /^(stopwatch|sw)$/i;
const RE_DICT_PLAIN = /^(?:dict|dictionary|define|translate|meaning of)\s+(.+)$/i;
const RE_WIKI = /^(?:wiki|wikipedia)\s+(.+)$/i;
const RE_WEBSEARCH = /^(?:tavily|websearch|web search|search the web(?: for)?)\s+(.+)$/i;
const RE_DDG = /^(?:ddg|duck|duckduckgo|ask|web|find)\s+(.+)$/i;
const RE_SCREENTIME = /^(screen ?time|usage)$/i;
const RE_CALC_PREFIX = /^(?:calc|calculator|=)\s*(.+)$/i;
const RE_MATHS_ONLY = /^[\d\s.+\-*/x×÷%()]+$/i;
const RE_MATHS_OP = /[\d)]\s*[+\-*/x×÷%]\s*[\d(]/i;
const RE_CONVERT = /^(?:convert\s+)?(-?\d+(?:\.\d+)?)\s*([a-z°$€£¥/²]+[23]?(?:\s[a-z]+)?)\s+(?:to|in|into|->|→)\s+([a-z°$€£¥/²]+[23]?(?:\s[a-z]+)?)$/i;
const RE_TIME_START = /^(what\s+)?time\b/i;
const RE_TIME_PREFIX = /^(what\s+)?time(\s+is\s+it)?/i;
/** "what time is my next train", "what time should I leave": about a time, not the time in a place. */
const RE_TIME_NOT_PLACE = /^\s*(?:is|are|am|do|does|did|should|will|would|can|could|was|were|has|have|left|remaining|until|till|to|my|the|for)\b/i;
const RE_TIME_SPLIT = /\s*(?:,|&|\band\b|\btime\b|\bin\b)\s*/i;
const RE_NOTE = /^note\s+(.+)$/i;
const RE_POCKET = /^pocket\s+(.+)$/i;
// "to do list" is the card, not a task called "list".
const RE_TODO = /^(?:todo|to do|task|remind me to)\s+(?!lists?$)(.+)$/i;
const RE_STOCK = /^(?:(?:stock|stocks|ticker)\s+|\$\s*(?=[a-z^]))([a-z0-9.^=-]{1,12})$/i;
const RE_WEB = /^(google|g|youtube|yt)\s+(.+)$/i;
const RE_NO = /^(?:no|nope|say no|give me a no|how (?:do i|to|can i) say no|an? excuse)[?.!]*$/i;
const RE_NEWS = /^(?:news|headlines)(?:\s+(?:from\s+|on\s+)?(.+))?$/i;
// "show me the weather", "show my notes" are for the cards, not titles.
const RE_POPCORN = /^(?:movie|film|show(?!\s+(?:me|my)\b)|tv|series|anime|popcorn|watch|look up)\s+(.+)$/i;
const RE_SPORTS = /^(?:scores?|sports?|results?|fixtures?)(?:\s+(?:for\s+)?(.+))?$|^(.+?)\s+(?:scores?|results?|fixtures?|game|match)$/i;
const RE_ADD_CARD = /^(?:add|new)\s+(?:a\s+|an\s+|the\s+|my\s+)?(.+?)$/i;
const RE_ASSISTANT_SHORT = /^(help|hi|hello|hey|thanks)$/i;

// --- helpers ---------------------------------------------------------------

/** Open an existing card that fits (`pick`), updated with `patch`; or add one. Then bring it into view. */
function openCard(type: WidgetType, patch: Record<string, unknown>, pick?: (card: RootCard) => boolean): string {
  const store = useRootStore.getState();
  const existing = store.cards.find((card) => card.type === type && (!pick || pick(card)));
  const id = existing ? existing.id : store.addCard(type, patch);
  if (existing && Object.keys(patch).length > 0) store.updateCardData(id, patch);
  store.setCollapsed(id, false);
  store.setFocusCard(id);
  return id;
}

/** The card of a kind, or a new one. Added empty: a new card can bring back what a deleted one kept, so read it before adding to it. */
function cardOf(type: WidgetType): RootCard | undefined {
  const find = () => useRootStore.getState().cards.find((c) => c.type === type);
  if (!find()) useRootStore.getState().addCard(type);
  return find();
}

/** "5m", "1h30m", "90s", "1.5 h", "10 min", "5" (minutes) → ms. */
function parseDuration(text: string): number | null {
  const t = text
    .trim()
    .toLowerCase()
    // "an hour and a half", "ten minutes", "half an hour", "1h30" said in figures.
    .replace(/\b(hours?|minutes?)\s+and\s+a\s+half\b/g, (_all, unit: string) => `${unit} ${unit.startsWith('h') ? '30 min' : '30 s'}`)
    .replace(/(\d)\s+and\s+a\s+half\b/g, '$1.5')
    .replace(RE_SPOKEN_COUNT, (_all, count: string, half?: string) => `${(count.startsWith('half') ? 0.5 : SPOKEN_COUNT[count]) + (half ? 0.5 : 0)} `)
    .replace(/(\d\s*(?:h|hr|hrs|hours?))\s*(\d{1,2})$/, '$1 $2 min');
  if (RE_DURATION_PLAIN.test(t)) return parseFloat(t) * 60_000;
  let total = 0;
  let found = false;
  for (const m of t.matchAll(RE_DURATION_PART)) {
    const n = parseFloat(m[1]);
    const unit = m[2][0];
    total += unit === 'h' ? n * 3_600_000 : unit === 'm' ? n * 60_000 : n * 1000;
    found = true;
  }
  return found && total > 0 ? total : null;
}

function formatDuration(ms: number): string {
  const s = Math.round(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return [h ? `${h} h` : '', m ? `${m} min` : '', sec ? `${sec} s` : ''].filter(Boolean).join(' ') || '0 s';
}

/** A result as the calculator reads one back. */
function plainNumber(value: number): string {
  return Number(value.toPrecision(10)).toLocaleString('en-US', { useGrouping: false, maximumFractionDigits: 20 }).replace(/-/g, '−');
}

/** Typed maths → the calculator's symbols. */
function toCalc(expr: string): string {
  return expr.replace(/\*/g, '×').replace(/[xX]/g, '×').replace(/\//g, '÷').replace(/-/g, '−').replace(/\s+/g, '');
}

const UNIT_ALIASES: Record<string, string> = {
  metre: 'm', metres: 'm', meter: 'm', meters: 'm', centimetre: 'cm', centimetres: 'cm', centimeter: 'cm', centimeters: 'cm',
  millimetre: 'mm', millimetres: 'mm', millimeter: 'mm', millimeters: 'mm', kilometre: 'km', kilometres: 'km', kilometer: 'km',
  kilometers: 'km', inch: 'in', inches: 'in', foot: 'ft', feet: 'ft', mile: 'mi', miles: 'mi', kilo: 'kg', kilos: 'kg',
  kilogram: 'kg', kilograms: 'kg', gram: 'g', grams: 'g', pound: 'lb', pounds: 'lb', lbs: 'lb', ounce: 'oz', ounces: 'oz',
  celsius: 'c', '°c': 'c', fahrenheit: 'f', '°f': 'f', kelvin: 'k', litre: 'l', litres: 'l', liter: 'l', liters: 'l',
  micrometre: 'um', micrometres: 'um', micron: 'um', microns: 'um', milligram: 'mg', milligrams: 'mg', carat: 'ct', carats: 'ct', tons: 'ton',
  centilitre: 'cl', centilitres: 'cl', centiliter: 'cl', centiliters: 'cl', decilitre: 'dl', decilitres: 'dl', pint: 'pt', pints: 'pt', ukpint: 'imppt', ukpints: 'imppt', 'uk pint': 'imppt', 'uk pints': 'imppt', imperialpint: 'imppt', schooners: 'schooner', middy: 'middy', middies: 'middy', quart: 'qt', quarts: 'qt',
  cups: 'cup', gallon: 'gal', gallons: 'gal', 'fluid ounce': 'floz', 'fluid ounces': 'floz',
  'ft/s': 'fts', fps: 'fts', sqm: 'm2', 'm²': 'm2', 'km²': 'km2', 'cm²': 'cm2', 'ft²': 'ft2', sqft: 'ft2', acre: 'ac', acres: 'ac', hectare: 'ha', hectares: 'ha',
  b: 'byte', kilobyte: 'kb', kilobytes: 'kb', megabyte: 'mb', megabytes: 'mb', gigabyte: 'gb', gigabytes: 'gb', terabyte: 'tb', terabytes: 'tb', petabyte: 'pb', petabytes: 'pb',
  sec: 's', secs: 's', second: 's', millisecond: 'msec', milliseconds: 'msec', minute: 'min', mins: 'min', hour: 'h', hr: 'h', hrs: 'h',
  day: 'd', days: 'd', week: 'wk', weeks: 'wk', month: 'mo', months: 'mo', year: 'yr', years: 'yr',
  pascal: 'pa', pascals: 'pa', mbar: 'hpa', millibar: 'hpa', millibars: 'hpa', atmosphere: 'atm', atmospheres: 'atm', torr: 'mmhg',
  joule: 'j', joules: 'j', calorie: 'cal', calories: 'cal', kilocalorie: 'kcal', kilocalories: 'kcal', kilojoule: 'kj', kilojoules: 'kj',
  watt: 'w', watts: 'w', kilowatt: 'kw', kilowatts: 'kw', megawatt: 'mw', megawatts: 'mw', horsepower: 'hp',
  degree: 'deg', degrees: 'deg', radian: 'rad', radians: 'rad', gradian: 'grad', gradians: 'grad',
  millilitre: 'ml', millilitres: 'ml', milliliter: 'ml', milliliters: 'ml', 'km/h': 'kmh', kph: 'kmh',
};

/** A unit word → its category and id, if the converter knows it. */
function findUnit(word: string): { category: Exclude<ConverterCategory, 'currency'>; id: string } | null {
  const w = word.toLowerCase();
  const id = UNIT_ALIASES[w] ?? w;
  for (const [category, units] of Object.entries(UNITS) as [Exclude<ConverterCategory, 'currency'>, (typeof UNITS)['length']][]) {
    const unit = units.find((u) => u.id.toLowerCase() === id || u.label.toLowerCase() === w || u.label.toLowerCase() === `${w}s`);
    if (unit) return { category, id: unit.id };
  }
  return null;
}

const CURRENCY_ALIASES: Record<string, string> = { $: 'USD', '€': 'EUR', '£': 'GBP', '¥': 'JPY', dollars: 'USD', euro: 'EUR', euros: 'EUR', pounds: 'GBP', yen: 'JPY' };

function findCurrency(word: string): string | null {
  if (CURRENCY_ALIASES[word.toLowerCase()]) return CURRENCY_ALIASES[word.toLowerCase()];
  const code = word.toUpperCase();
  return CURRENCIES[code] ? code : null;
}

/** City names → IANA zones from the built-in list ("new york" works; "ny" doesn't). */
function findZone(name: string): string | null {
  const n = name.trim().toLowerCase();
  if (n.length < 3) return null;
  const exact = CITIES.find((c) => c.city.toLowerCase() === n);
  return (exact ?? CITIES.find((c) => c.city.toLowerCase().startsWith(n)))?.zone ?? null;
}


/** Places typed one after another ("nairobi perth", "new york tokyo"), when every word belongs to a city in the list; else the name as it is. */
function splitCities(name: string): string[] {
  if (findZone(name)) return [name];
  const words = name.split(/\s+/);
  const out: string[] = [];
  for (let i = 0; i < words.length; ) {
    let len = Math.min(4, words.length - i);
    while (len > 0 && !findZone(words.slice(i, i + len).join(' '))) len--;
    if (len === 0) return [name];
    out.push(words.slice(i, i + len).join(' '));
    i += len;
  }
  return out;
}

// --- the commands ------------------------------------------------------------

type Parser = (input: string) => Command | null;

const weather: Parser = (input) => {
  const m = RE_WEATHER.exec(input);
  if (!m) return null;
  const place = placeOnly(m[1]);
  // "weather today", "weather tomorrow": no place named, so the card you have.
  if (!place) return card('weather');
  return {
    key: `weather:${place}`,
    type: 'weather',
    title: `Weather in ${place}`,
    sub: 'Opens a Weather card for it',
    run: async () => {
      const found = (await online(searchPlaces(place)))[0];
      if (!found) throw new CommandFailed(`Couldn’t find ${place}`);
      openCard('weather', { place: found, forecast: undefined }, (card) => {
        const current = (card.data as { place?: { name: string } }).place;
        return !current || current.name === found.name;
      });
    },
  };
};

const flight: Parser = (input) => {
  const m = RE_FLIGHT.exec(input);
  if (!m || !parseQuery(m[2])) return null;
  // Several words with no number ("flight to sydney", "track my parcel") aren't a flight.
  if (!/[\d-]/.test(m[2]) && /\s/.test(input.slice(m[1].length).trim())) return null;
  const code = m[2].trim().toUpperCase();
  const checkin = RE_CHECK.test(m[1]);
  return {
    key: `flight:${code}:${checkin}`,
    type: 'flight',
    title: checkin ? `Check in to ${code}` : `Track ${code}`,
    sub: checkin ? 'Waits for take-off, then tracks it' : 'Opens a Flight card for it',
    run: () => {
      openCard('flight', resetFor(code, checkin ? 'checkin' : 'track'), (card) => {
        const q = (card.data as { query?: string }).query;
        return !q || q === code;
      });
    },
  };
};

const timer: Parser = (input) => {
  const m = RE_TIMER.exec(input);
  const ms = m ? parseDuration(m[1]) : null;
  if (!ms) return null;
  return {
    key: `timer:${ms}`,
    type: 'timer',
    title: `Timer${GAP}${formatDuration(ms)}`,
    sub: 'Starts now',
    run: async () => {
      const endsAt = Date.now() + ms;
      const id = openCard('timer', { durationMs: ms, endsAt, remainingMs: null, alarmId: null }, (card) => {
        return typeof (card.data as { endsAt?: number | null }).endsAt !== 'number';
      });
      const alarmId = await scheduleTimerAlarm(endsAt, 'Timer');
      // Paused, reset or deleted while it was being scheduled: it must not ring.
      const current = useRootStore.getState().cards.find((c) => c.id === id)?.data as { endsAt?: number | null } | undefined;
      if (current?.endsAt !== endsAt) return void cancelTimerAlarm(alarmId);
      useRootStore.getState().updateCardData(id, { alarmId });
    },
  };
};

const stopwatch: Parser = (input) => {
  if (!RE_STOPWATCH.test(input)) return null;
  return {
    key: 'stopwatch',
    type: 'stopwatch',
    title: 'Start the stopwatch',
    sub: 'From zero',
    run: () => {
      openCard('stopwatch', { startedAt: Date.now(), accumulatedMs: 0, laps: [], lapNames: [] });
    },
  };
};

/**
 * Dictionary: `dict hot` (or `define`, `translate`) looks the word up in the language the card is on; `hot in swahili`, `swahili for hot`
 * and `how do you say hot in zulu` name the language; `word of the day` opens the card on its word. Offline - the preview is the answer
 * itself when the pack is loaded.
 */
const dictionary: Parser = (input) => {
  const asked = dictionaryAsk(input);
  const plain = RE_DICT_PLAIN.exec(input);
  if (!asked && !plain) return null;
  const packs = usePackStore.getState().packs.map((p) => p.language);
  if (packs.length === 0) void refreshPacks();
  const card = useRootStore.getState().cards.find((c) => c.type === 'dictionary');
  const cardLang = (card?.data as { lang?: string } | undefined)?.lang;
  const language = asked?.language ?? (cardLang && packs.includes(cardLang) ? cardLang : packs[0]) ?? null;
  const word = asked ? asked.word : (plain?.[1].trim() ?? null);
  const wotd = asked?.wotd === true;
  if (!wotd && !word) return null;
  const preview = language && word ? `Look up “${word}” in ${labelOf(language)}` : wotd ? 'Today’s word' : 'Dictionary';
  return {
    key: `dict:${language}:${word ?? 'wotd'}`,
    type: 'dictionary',
    title: language && packs.includes(language) ? preview : language ? `${labelOf(language)} isn’t downloaded yet` : 'Download a language first',
    sub: language && packs.includes(language) ? 'Dictionary, offline' : 'Opens the Dictionary card, where it can be downloaded',
    run: () => {
      openCard('dictionary', { ...(language ? { lang: language } : {}), pending: wotd ? '' : word });
      // The card does the looking up; this just warms the pack so the answer is there as it opens.
      if (language && word && packs.includes(language)) void searchPack(language, word, 1);
    },
  };
};

const wikipedia: Parser = (input) => {
  const m = RE_WIKI.exec(input);
  if (!m) return null;
  const q = m[1].trim();
  return {
    key: `wiki:${q}`,
    type: 'wikipedia',
    title: `Read about ${q}`,
    sub: 'Wikipedia',
    run: () => {
      openCard('wikipedia', { pending: q });
    },
  };
};

const webSearch: Parser = (input) => {
  const m = RE_WEBSEARCH.exec(input);
  if (!m) return null;
  const q = m[1].trim();
  return {
    key: `websearch:${q}`,
    type: 'websearch',
    title: `Search the web: ${q}`,
    sub: 'Web Search - results in the card',
    run: () => {
      openCard('websearch', { pending: q });
    },
  };
};

const duckDuckGo: Parser = (input) => {
  const m = RE_DDG.exec(input);
  if (!m) return null;
  const q = m[1].trim();
  return {
    key: `ddg:${q}`,
    type: 'duckduckgo',
    title: `Ask DuckDuckGo: ${q}`,
    sub: 'An instant answer in the card',
    run: () => {
      openCard('duckduckgo', { pending: q });
    },
  };
};


const screenTime: Parser = (input) => {
  if (!RE_SCREENTIME.test(input)) return null;
  return {
    key: 'screentime',
    type: 'screentime',
    title: `${WIDGETS.screentime.summary({} as RootCard)}`,
    sub: 'Screen time - opens the card',
    run: () => {
      openCard('screentime', {});
    },
  };
};

const calc: Parser = (input) => {
  const m = RE_CALC_PREFIX.exec(input);
  const raw = m ? m[1] : input;
  // Bare maths only when it's clearly maths: digits with an operator, nothing else.
  if (!m && !RE_MATHS_ONLY.test(raw)) return null;
  if (!m && !RE_MATHS_OP.test(raw)) return null;
  const expr = toCalc(raw);
  const value = evaluate(expr);
  if (value === null) return null;
  const answer = formatNumber(value);
  return {
    key: `calc:${expr}`,
    type: 'calculator',
    title: `${expr} = ${answer}`,
    sub: 'Opens it in the Calculator',
    run: () => {
      // The calculator's own minus, and no exponent: what it can go on working with.
      openCard('calculator', { expr: plainNumber(value), last: `${expr} = ${answer}` });
    },
  };
};

const convert: Parser = (input) => {
  const m = RE_CONVERT.exec(input);
  if (!m) return null;
  const amount = parseFloat(m[1]);
  const fromUnit = findUnit(m[2]);
  const toUnit = findUnit(m[3]);
  if (fromUnit && toUnit && fromUnit.category === toUnit.category) {
    const { category } = fromUnit;
    const result = convertUnits(category, amount, fromUnit.id, toUnit.id);
    return {
      key: `convert:${amount}:${fromUnit.id}:${toUnit.id}`,
      type: 'converter',
      title: `${formatNumber(amount)} ${unitLabel(category, fromUnit.id)} = ${formatNumber(result)} ${unitLabel(category, toUnit.id)}`,
      sub: 'Opens it in the Converter',
      run: () => {
        const card = useRootStore.getState().cards.find((c) => c.type === 'converter');
        const units = { ...((card?.data as { units?: Record<string, unknown> })?.units ?? {}), [category]: [fromUnit.id, toUnit.id] };
        openCard('converter', { category, units, amount: String(amount) });
      },
    };
  }
  const from = findCurrency(m[2]);
  const to = findCurrency(m[3]);
  // "100 pounds to euros": pounds are money beside a currency, though they're a weight too.
  const unitOnly = (unit: unknown, word: string) => !!unit && !CURRENCY_ALIASES[word.toLowerCase()];
  if (!from || !to || unitOnly(fromUnit, m[2]) || unitOnly(toUnit, m[3])) return null;
  return {
    key: `currency:${amount}:${from}:${to}`,
    type: 'converter',
    title: `${formatNumber(amount)} ${from} → ${to}`,
    sub: 'Converts it with today’s rates',
    run: () => {
      const card = useRootStore.getState().cards.find((c) => c.type === 'converter');
      const units = { ...((card?.data as { units?: Record<string, unknown> })?.units ?? {}), currency: [from, to] };
      openCard('converter', { category: 'currency', units, amount: String(amount) });
    },
  };
};

const time: Parser = (input) => {
  if (!RE_TIME_START.test(input)) return null;
  const asked = input.replace(RE_TIME_PREFIX, '').replace(/[?!.]+$/, '');
  if (RE_TIME_NOT_PLACE.test(asked)) return null;
  const names = asked
    .split(RE_TIME_SPLIT)
    .map((s) => s.trim())
    .filter(Boolean)
    .flatMap(splitCities);
  if (names.length === 0) return null;
  const known = names.map((name) => ({ name, zone: findZone(name) }));
  const now = Date.now();
  const preview = known
    .map(({ name, zone }) => {
      if (!zone) return `${name} …`;
      const { hour, minute } = partsIn(zone, now);
      return `${cityFor(zone)} ${pad(hour)}:${pad(minute)}`;
    })
    .join(GAP);
  return {
    key: `time:${names.join('|')}`,
    type: 'worldtime',
    title: preview,
    sub: 'Adds them to World time',
    run: async () => {
      // Places not in the built-in list: their time zone from the geocoder.
      const zones = await online(Promise.all(known.map(async ({ name, zone }) => zone ?? (await searchPlaces(name))[0]?.timezone ?? null))).catch((e: Error) => {
        // Offline, the ones in the list still go on.
        if (!known.some(({ zone }) => zone)) throw e;
        toast(e.message);
        return known.map(({ zone }) => zone);
      });
      const typed = zones.filter((z): z is string => !!z);
      if (typed.length === 0) throw new CommandFailed(`Couldn’t find ${names.join(' or ')}`);
      const card = cardOf('worldtime');
      const existing = (card?.data as { zones?: string[] })?.zones ?? DEFAULT_ZONES;
      openCard('worldtime', { zones: [...typed, ...existing.filter((z) => !typed.includes(z))] });
    },
  };
};

const pocket: Parser = (input) => {
  const m = RE_POCKET.exec(input);
  if (!m) return null;
  const text = m[1].trim();
  return {
    key: `pocket:${text}`,
    type: 'pocket',
    title: `Pocket: ${text}`,
    sub: 'Save it to your Pocket',
    run: () => {
      const card = cardOf('pocket');
      openCard('pocket', withPocketItem((card?.data ?? {}) as Parameters<typeof withPocketItem>[0], text));
    },
  };
};

const note: Parser = (input) => {
  const m = RE_NOTE.exec(input);
  if (!m) return null;
  const text = m[1].trim();
  return {
    key: `note:${text}`,
    type: 'notes',
    title: `Note: ${text}`,
    sub: 'A new page in Notes',
    run: () => {
      // A new page on the notes card (or a new card with it as page 1).
      const card = cardOf('notes');
      openCard('notes', withNewPage((card?.data ?? {}) as Parameters<typeof withNewPage>[0], text));
    },
  };
};

const todo: Parser = (input) => {
  // "Remind me to call mum at 5pm" has a time in it, so it rings then rather than sitting on the list as words.
  const plan = /^remind me/i.test(input.trim()) ? planAction(input) : null;
  if (plan?.kind === 'reminder') {
    return {
      key: `reminder:${plan.at}:${plan.text}`,
      type: 'todo',
      title: `Remind me: ${plan.text}`,
      sub: whenLabel(plan.at, Date.now()),
      run: () => {
        void sendReminder(plan.text, plan.at).then((rings) => {
          if (rings) toast(`Reminder set for ${whenLabel(plan.at, Date.now())}`);
          else toast('It’s on your To do card, but it won’t ring: notifications are off for Leaf', true);
        });
      },
    };
  }
  const m = RE_TODO.exec(input);
  if (!m) return null;
  const text = m[1].trim();
  return {
    key: `todo:${text}`,
    type: 'todo',
    title: `To do: ${text}`,
    sub: 'Added to your list',
    run: () => {
      const card = cardOf('todo');
      openCard('todo', withNewTask((card?.data ?? {}) as Parameters<typeof withNewTask>[0], text));
    },
  };
};

const stock: Parser = (input) => {
  // "stocks" alone is the card (see `card`), not a ticker called S.
  const m = RE_STOCK.exec(input);
  if (!m) return null;
  // "stock market", "stocks today" are the card too.
  if (/^(?:markets?|prices?|today|now)$/i.test(m[1])) return card('stocks');
  const symbol = m[1].toUpperCase();
  return {
    key: `stock:${symbol}`,
    type: 'stocks',
    title: `Follow ${symbol}`,
    sub: 'Adds it to Stocks',
    run: () => {
      const card = cardOf('stocks');
      const symbols = (card?.data as { symbols?: string[] })?.symbols ?? ['^GSPC', 'AAPL', 'BTC-USD'];
      openCard('stocks', { symbols: symbols.includes(symbol) ? symbols : [symbol, ...symbols], checkedAt: undefined });
    },
  };
};

const web: Parser = (input) => {
  const m = RE_WEB.exec(input);
  if (!m) return null;
  const yt = /^y/i.test(m[1]);
  const q = m[2].trim();
  return {
    key: `web:${yt}:${q}`,
    type: yt ? 'youtube' : 'google',
    title: `${yt ? 'YouTube' : 'Google'}: ${q}`,
    sub: 'Opens the search',
    run: () =>
      void Linking.openURL(
        yt ? `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}` : `https://www.google.com/search?q=${encodeURIComponent(q)}`,
      ),
  };
};

/** What's playing (or paused) that the Media card would show. */
function currentMedia() {
  return useLiveStore.getState().media.find((m) => m.state !== 'stopped' && m.state !== 'none') ?? null;
}

const MEDIA_WORDS: Record<string, 'play' | 'pause' | 'next' | 'previous' | 'show'> = {
  play: 'play', resume: 'play', unpause: 'play', pause: 'pause', stop: 'pause',
  next: 'next', skip: 'next', 'next song': 'next', 'next track': 'next', 'skip song': 'next',
  previous: 'previous', prev: 'previous', back: 'previous', 'previous song': 'previous', 'last song': 'previous',
  'now playing': 'show', 'whats playing': 'show', "what's playing": 'show', 'what is playing': 'show', 'what song is this': 'show', song: 'show', music: 'show',
};

const media: Parser = (input) => {
  const action = MEDIA_WORDS[input.toLowerCase().replace(/’/g, "'").replace(/[?.!]+$/, '')];
  if (!action) return null;
  const session = currentMedia();
  if (!session) {
    if (action !== 'show') return null;
    return { key: 'media:none', type: 'media', title: 'Nothing playing', sub: 'Opens the Media card', run: () => void openCard('media', {}) };
  }
  const verb = { play: 'Play', pause: 'Pause', next: 'Skip', previous: 'Back one', show: 'Playing' }[action];
  return {
    key: `media:${action}:${session.key}`,
    type: 'media',
    title: `${verb}${GAP}${mediaLine(session.title, session.artist)}`,
    sub: action === 'show' ? `In ${session.appLabel}, opens the Media card` : `In ${session.appLabel}`,
    run: () => {
      if (action === 'show') openCard('media', {});
      else void mediaCommand(session.key, action);
    },
  };
};

const no: Parser = (input) => {
  if (!RE_NO.test(input)) return null;
  return {
    key: 'no',
    type: 'no',
    title: 'A fresh way to say no',
    sub: 'Opens No with a new one',
    run: async () => {
      const reason = await fetchNo().catch(() => null);
      openCard('no', reason ? { reason } : {});
    },
  };
};

const news: Parser = (input) => {
  const m = RE_NEWS.exec(input);
  if (!m) return null;
  const card = useRootStore.getState().cards.find((c) => c.type === 'news');
  const sources = (card?.data as { sources?: FeedSource[] } | undefined)?.sources ?? PRESET_FEEDS;
  const want = m[1]?.trim().toLowerCase();
  const source = want ? [...sources, ...PRESET_FEEDS].find((s) => s.title.toLowerCase().includes(want)) : null;
  if (want && !source) return null;
  return {
    key: `news:${source?.url ?? ''}`,
    type: 'news',
    title: source ? `News from ${source.title}` : card ? `News${GAP}${WIDGETS.news.summary(card)}` : 'The news',
    sub: 'Opens the News card',
    run: () => void openCard('news', source ? { feedUrl: source.url, reading: undefined } : {}),
  };
};

const popcorn: Parser = (input) => {
  const m = RE_POPCORN.exec(input);
  if (!m) return null;
  const q = m[1].trim();
  const apiKey = serviceKey('tmdb');
  return {
    key: `popcorn:${q}`,
    type: 'popcorn',
    title: `Look up “${q}”`,
    sub: apiKey ? 'In Popcorn: where it streams, cast, seasons' : 'Popcorn needs a TMDB key (Settings → Connections)',
    run: async () => {
      if (!apiKey) return void openCard('popcorn', {});
      const hit = (await online(searchTitles(apiKey, q)))[0];
      if (!hit) throw new CommandFailed(`Couldn’t find “${q}”`);
      openCard('popcorn', { viewing: hit });
    },
    look: popcornLookup(q, (hit) => void openCard('popcorn', { viewing: hit })),
  };
};

const sports: Parser = (input) => {
  const m = RE_SPORTS.exec(input);
  if (!m) return null;
  const typed = (m[1] ?? m[2] ?? '').trim();
  const q = typed.toLowerCase();
  const league = q ? LEAGUES.find((l) => l.key === q.replace(/\s+/g, '') || l.name.toLowerCase() === q) : null;
  if (!q || league) {
    return {
      key: `sports:${league?.key ?? ''}`,
      type: 'sports',
      title: league ? `${league.name} scores` : 'Scores',
      sub: 'Opens the Sports card',
      run: () => void openCard('sports', league ? { league: league.key, team: null, games: undefined, checkedAt: undefined } : {}),
    };
  }
  return {
    key: `sports:team:${q}`,
    type: 'sports',
    title: `Follow ${typed}`,
    sub: 'Its results and what’s next, in Sports',
    run: async () => {
      // Whichever league has a team by that name, the card's own league first.
      const card = useRootStore.getState().cards.find((c) => c.type === 'sports');
      const current = (card?.data as { league?: string } | undefined)?.league;
      const order = [...LEAGUES].sort((a, b) => Number(b.key === current) - Number(a.key === current));
      let failed: unknown = null;
      for (const league of order) {
        const teams = await fetchTeams(league).catch((e: unknown) => {
          failed ??= e;
          return [];
        });
        const team = teams.find((t) => t.name.toLowerCase().includes(q) || t.short.toLowerCase() === q);
        if (team) return void openCard('sports', { league: league.key, team, games: undefined, checkedAt: undefined });
      }
      if (failed) await online(Promise.reject(failed));
      throw new CommandFailed(`Couldn’t find a team called ${typed}`);
    },
  };
};

/** A card's name or kind on its own ("weather", "work", "stocks") → its live summary; runs to open it. */
const card: Parser = (input) => {
  const q = input.toLowerCase();
  const cards = useRootStore.getState().cards;
  const found =
    cards.find((c) => cardName(c).toLowerCase() === q) ??
    cards.find((c) => cardTitle(c).toLowerCase() === q) ??
    cards.find((c) => WIDGETS[c.type].name.toLowerCase() === q);
  if (found) {
    return {
      key: `card:${found.id}`,
      type: found.type,
      title: `${cardTitle(found)}${GAP}${WIDGETS[found.type].summary(found)}`,
      sub: 'Opens it',
      run: () => void openCard(found.type, {}, (c) => c.id === found.id),
    };
  }
  const type = WIDGET_ORDER.find((t) => WIDGETS[t].name.toLowerCase() === q && isWidgetEnabled(t));
  if (!type) return null;
  return { key: `card:add:${type}`, type, title: `Add ${WIDGETS[type].name}`, sub: 'A new card on Root', run: () => void openCard(type, {}) };
};

/** "add trains", "add TransTrack", "add GPS": a new card of that kind on Root (switching the kind on if it was off). */
const addCard: Parser = (input) => {
  const m = RE_ADD_CARD.exec(input);
  const type = m ? cardKindNamed(m[1]) : null;
  if (!type || WIDGETS[type].hiddenFromPicker) return null;
  return {
    key: `addcard:${type}`,
    type,
    title: `Add ${WIDGETS[type].name}`,
    sub: 'A new card on Root',
    run: () => {
      const store = useRootStore.getState();
      if (!isWidgetEnabled(type)) store.setWidgetEnabled(type, true);
      const id = store.addCard(type);
      store.setCollapsed(id, false);
      store.setFocusCard(id);
    },
  };
};

/** "cards milk", "search my cards for milk": what the cards hold that mentions it. Needs Leaf Assistant (the answer is shown in its sheet). */
const cardSearch: Parser = (input) => {
  const q = useAssistantStore.getState().enabled ? cardSearchQuery(input) : null;
  if (!q) return null;
  const found = searchCards(q);
  return {
    key: `cardsearch:${q}`,
    type: found[0]?.card.type ?? 'notes',
    title: found.length === 0 ? `Nothing on your cards mentions “${q}”` : `${found.length} ${found.length === 1 ? 'card mentions' : 'cards mention'} “${q}”`,
    sub: found[0] ? `${cardTitle(found[0].card)}${GAP}${found[0].snippet}` : 'Searched your cards, on this phone',
    run: () => useAssistantSheet.getState().show(input.trim()),
    assistant: { icon: Sparkles },
  };
};

/** Leaf Assistant (when switched on): a question put to the cards, answered from them. Last, so a real command always wins. */
const assistant: Parser = (input) => {
  const text = input.trim();
  if (text.split(/\s+/).length < 2 && !RE_ASSISTANT_SHORT.test(text)) return null;
  const answer = ask(text);
  if (!answer || !answer.understood) return null;
  return {
    key: `assistant:${text}`,
    type: answer.type ?? 'notes',
    title: answer.say,
    sub: [...answer.lines.slice(0, 2), answer.source].filter(Boolean).join(GAP) || 'Leaf Assistant',
    // Running the row does the thing it offers (start the timer, turn the card on); otherwise it opens the card.
    // An act that answers when it finishes (a temporary card) needs the sheet to show what it found.
    run: async () => {
      if (answer.act?.shows) return useAssistantSheet.getState().show(text);
      if (!answer.act) return answer.jump?.();
      const found = await answer.act.run();
      if (found) toast(found.say);
    },
    assistant: { icon: Sparkles },
  };
};

// Order matters: specific keywords first, a card by name next to last, bare maths last.
const CARD_PARSERS: Parser[] = [media, no, weather, flight, timer, stopwatch, screenTime, dictionary, wikipedia, webSearch, duckDuckGo, convert, time, pocket, note, todo, web, trafficCommand, news, popcorn, sports, stock, card, calc];
const PARSERS: Parser[] = [cardSearch, addCard, ...CARD_PARSERS, assistant];

/** A card's own command for this text, without Leaf Assistant's answer - what the assistant runs when asked to do something. */
export function parseCardCommand(input: string): Command | null {
  const text = input.trim();
  if (!text) return null;
  for (const parse of CARD_PARSERS) {
    const command = parse(text);
    if (command && isWidgetEnabled(command.type)) return command;
  }
  return null;
}

export function parseCommand(input: string): Command | null {
  const text = input.trim();
  if (!text) return null;
  for (const parse of PARSERS) {
    const command = parse(text);
    // A switched-off widget's commands stay quiet.
    if (command && (command.assistant || isWidgetEnabled(command.type))) return command;
  }
  return null;
}
