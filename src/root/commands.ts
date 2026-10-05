import * as Linking from 'expo-linking';
import { Sparkles, type LucideIcon } from 'lucide-react-native';

import { ask } from '@/assistant/answer';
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
import { withNewTask } from '@/root/widgets/TodoWidget';
import { trafficCommand } from '@/root/widgets/traffic/command';
import { parseQuery } from '@/root/widgets/flight/api';
import { convertUnits, UNITS, unitLabel, type ConverterCategory } from '@/root/widgets/converter/units';
import { PRESET_FEEDS, type FeedSource } from '@/root/widgets/news/feed';
import { searchTitles } from '@/root/widgets/popcorn/tmdb';
import { fetchTeams, LEAGUES } from '@/root/widgets/sports/api';
import { searchPlaces } from '@/root/widgets/weather/api';
import { CITIES, cityFor, DEFAULT_ZONES, partsIn } from '@/root/widgets/WorldTimeWidget';
import { evaluate, formatNumber } from '@/utils/calc';
import { mediaLine } from '@/utils/mediaArtist';
import { scheduleTimerAlarm } from '@/utils/timerAlarm';

/**
 * Root's command line: type into Root's search and it acts - 
 *   weather perth · flight QF72 · check in QF9 · timer 5m · stopwatch
 *   2*2 (or calc 2*2) · convert 5m to cm · 100 usd to eur
 *   time nairobi perth · note … · todo … · stock AAPL · google … · youtube …
 *   traffic · drive to work · when to leave for the airport (see traffic/command.ts)
 *   play · pause · next · previous · now playing · no · news bbc · movie dune
 *   scores nba · arsenal score · a card's name ("commute", "work") → its live summary
 * Each returns a preview (often the answer itself) and what running it does.
 */
export interface Command {
  key: string;
  /** The widget it opens (for its icon). */
  type: WidgetType;
  /** The answer or what will happen: "2 × 2 = 4", "Weather in Perth". */
  title: string;
  sub: string;
  run: () => void | Promise<void>;
  /** Leaf Assistant's answer: its own icon, and shown even when the card it came from is switched off. */
  assistant?: { icon: LucideIcon };
}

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

/** "5m", "1h30m", "90s", "1.5 h", "10 min", "5" (minutes) → ms. */
export function parseDuration(text: string): number | null {
  const t = text.trim().toLowerCase();
  if (/^\d+(\.\d+)?$/.test(t)) return parseFloat(t) * 60_000;
  let total = 0;
  let found = false;
  for (const m of t.matchAll(/(\d+(?:\.\d+)?)\s*(h|hr|hrs|hours?|m|min|mins|minutes?|s|sec|secs|seconds?)\b/g)) {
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

const CURRENCY_ALIASES: Record<string, string> = { $: 'USD', '€': 'EUR', '£': 'GBP', '¥': 'JPY', dollars: 'USD', euros: 'EUR', pounds: 'GBP' };

function findCurrency(word: string): string | null {
  if (CURRENCY_ALIASES[word.toLowerCase()]) return CURRENCY_ALIASES[word.toLowerCase()];
  return /^[a-z]{3}$/i.test(word) ? word.toUpperCase() : null;
}

/** City names → IANA zones from the built-in list ("new york" works; "ny" doesn't). */
function findZone(name: string): string | null {
  const n = name.trim().toLowerCase();
  if (n.length < 3) return null;
  const exact = CITIES.find((c) => c.city.toLowerCase() === n);
  return (exact ?? CITIES.find((c) => c.city.toLowerCase().startsWith(n)))?.zone ?? null;
}

const pad = (n: number) => String(n).padStart(2, '0');

// --- the commands ------------------------------------------------------------

type Parser = (input: string) => Command | null;

const weather: Parser = (input) => {
  const m = /^(?:weather|w)\s+(?:in\s+)?(.+)$/i.exec(input);
  if (!m) return null;
  const place = m[1].trim();
  return {
    key: `weather:${place}`,
    type: 'weather',
    title: `Weather in ${place}`,
    sub: 'Opens a Weather card for it',
    run: async () => {
      const found = (await searchPlaces(place).catch(() => []))[0];
      if (!found) return;
      openCard('weather', { place: found, forecast: undefined }, (card) => {
        const current = (card.data as { place?: { name: string } }).place;
        return !current || current.name === found.name;
      });
    },
  };
};

const flight: Parser = (input) => {
  const m = /^(flight|track|check\s*-?\s*in|checkin)\s+(.+)$/i.exec(input);
  if (!m || !parseQuery(m[2])) return null;
  const code = m[2].trim().toUpperCase();
  const checkin = /check/i.test(m[1]);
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
  const m = /^(?:timer|t)\s+(.+)$/i.exec(input);
  const ms = m ? parseDuration(m[1]) : null;
  if (!ms) return null;
  return {
    key: `timer:${ms}`,
    type: 'timer',
    title: `Timer · ${formatDuration(ms)}`,
    sub: 'Starts now',
    run: async () => {
      const endsAt = Date.now() + ms;
      const id = openCard('timer', { durationMs: ms, endsAt, remainingMs: null, alarmId: null }, (card) => {
        return typeof (card.data as { endsAt?: number | null }).endsAt !== 'number';
      });
      const alarmId = await scheduleTimerAlarm(endsAt, 'Timer');
      useRootStore.getState().updateCardData(id, { alarmId });
    },
  };
};

const stopwatch: Parser = (input) => {
  if (!/^(stopwatch|sw)$/i.test(input)) return null;
  return {
    key: 'stopwatch',
    type: 'stopwatch',
    title: 'Start the stopwatch',
    sub: 'From zero',
    run: () => {
      openCard('stopwatch', { startedAt: Date.now(), accumulatedMs: 0, laps: [] });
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
  const plain = /^(?:dict|dictionary|define|translate|meaning of)\s+(.+)$/i.exec(input);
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
    sub: language && packs.includes(language) ? 'Dictionary · offline' : 'Opens the Dictionary card, where it can be downloaded',
    run: () => {
      openCard('dictionary', { ...(language ? { lang: language } : {}), pending: wotd ? '' : word });
      // The card does the looking up; this just warms the pack so the answer is there as it opens.
      if (language && word && packs.includes(language)) void searchPack(language, word, 1);
    },
  };
};

const wikipedia: Parser = (input) => {
  const m = /^(?:wiki|wikipedia)\s+(.+)$/i.exec(input);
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
  const m = /^(?:tavily|websearch|web search|search the web(?: for)?)\s+(.+)$/i.exec(input);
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
  const m = /^(?:ddg|duck|duckduckgo|ask|web|find)\s+(.+)$/i.exec(input);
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
  if (!/^(screen ?time|usage)$/i.test(input)) return null;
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
  const m = /^(?:calc|calculator|=)\s*(.+)$/i.exec(input);
  const raw = m ? m[1] : input;
  // Bare maths only when it's clearly maths: digits with an operator, nothing else.
  if (!m && !/^[\d\s.+\-*/x×÷%()]+$/i.test(raw)) return null;
  if (!m && !/\d\s*[+\-*/x×÷%]\s*[\d(]/i.test(raw)) return null;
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
      openCard('calculator', { expr: String(value), last: `${expr} = ${answer}` });
    },
  };
};

const convert: Parser = (input) => {
  const m = /^(?:convert\s+)?(-?\d+(?:\.\d+)?)\s*([a-z°$€£¥/]+(?:\s[a-z]+)?)\s+(?:to|in|into|->|→)\s+([a-z°$€£¥/²]+(?:\s[a-z]+)?)$/i.exec(input);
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
  if (!from || !to || fromUnit || toUnit) return null;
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
  if (!/^(what\s+)?time\b/i.test(input)) return null;
  const names = input
    .replace(/^(what\s+)?time(\s+is\s+it)?/i, '')
    .split(/\s*(?:,|&|\band\b|\btime\b|\bin\b)\s*/i)
    .map((s) => s.trim())
    .filter(Boolean);
  if (names.length === 0) return null;
  const known = names.map((name) => ({ name, zone: findZone(name) }));
  const now = Date.now();
  const preview = known
    .map(({ name, zone }) => {
      if (!zone) return `${name} …`;
      const { hour, minute } = partsIn(zone, now);
      return `${cityFor(zone)} ${pad(hour)}:${pad(minute)}`;
    })
    .join(' · ');
  return {
    key: `time:${names.join('|')}`,
    type: 'worldtime',
    title: preview,
    sub: 'Adds them to World time',
    run: async () => {
      // Places not in the built-in list: their time zone from the geocoder.
      const zones = await Promise.all(
        known.map(async ({ name, zone }) => zone ?? (await searchPlaces(name).catch(() => []))[0]?.timezone ?? null),
      );
      const typed = zones.filter((z): z is string => !!z);
      if (typed.length === 0) return;
      const card = useRootStore.getState().cards.find((c) => c.type === 'worldtime');
      const existing = (card?.data as { zones?: string[] })?.zones ?? DEFAULT_ZONES;
      openCard('worldtime', { zones: [...typed, ...existing.filter((z) => !typed.includes(z))] });
    },
  };
};

const note: Parser = (input) => {
  const m = /^note\s+(.+)$/i.exec(input);
  if (!m) return null;
  const text = m[1].trim();
  return {
    key: `note:${text}`,
    type: 'notes',
    title: `Note: ${text}`,
    sub: 'A new page in Notes',
    run: () => {
      // A new page on the notes card (or a new card with it as page 1).
      const card = useRootStore.getState().cards.find((c) => c.type === 'notes');
      openCard('notes', withNewPage((card?.data ?? {}) as Parameters<typeof withNewPage>[0], text));
    },
  };
};

const todo: Parser = (input) => {
  const m = /^(?:todo|to do|task|remind me to)\s+(.+)$/i.exec(input);
  if (!m) return null;
  const text = m[1].trim();
  return {
    key: `todo:${text}`,
    type: 'todo',
    title: `To do: ${text}`,
    sub: 'Added to your list',
    run: () => {
      const card = useRootStore.getState().cards.find((c) => c.type === 'todo');
      openCard('todo', withNewTask((card?.data ?? {}) as Parameters<typeof withNewTask>[0], text));
    },
  };
};

const stock: Parser = (input) => {
  // "stocks" alone is the card (see `card`), not a ticker called S.
  const m = /^(?:(?:stock|stocks|ticker)\s+|\$\s*)([a-z0-9.^=-]{1,12})$/i.exec(input);
  if (!m) return null;
  const symbol = m[1].toUpperCase();
  return {
    key: `stock:${symbol}`,
    type: 'stocks',
    title: `Follow ${symbol}`,
    sub: 'Adds it to Stocks',
    run: () => {
      const card = useRootStore.getState().cards.find((c) => c.type === 'stocks');
      const symbols = (card?.data as { symbols?: string[] })?.symbols ?? ['^GSPC', 'AAPL', 'BTC-USD'];
      openCard('stocks', { symbols: symbols.includes(symbol) ? symbols : [symbol, ...symbols], checkedAt: undefined });
    },
  };
};

const web: Parser = (input) => {
  const m = /^(google|g|youtube|yt)\s+(.+)$/i.exec(input);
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
    title: `${verb} · ${mediaLine(session.title, session.artist)}`,
    sub: action === 'show' ? `In ${session.appLabel} · opens the Media card` : `In ${session.appLabel}`,
    run: () => {
      if (action === 'show') openCard('media', {});
      else void mediaCommand(session.key, action);
    },
  };
};

const no: Parser = (input) => {
  if (!/^(?:no|nope|say no|give me a no|how (?:do i|to|can i) say no|an? excuse)[?.!]*$/i.test(input)) return null;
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
  const m = /^(?:news|headlines)(?:\s+(?:from\s+|on\s+)?(.+))?$/i.exec(input);
  if (!m) return null;
  const card = useRootStore.getState().cards.find((c) => c.type === 'news');
  const sources = (card?.data as { sources?: FeedSource[] } | undefined)?.sources ?? PRESET_FEEDS;
  const want = m[1]?.trim().toLowerCase();
  const source = want ? [...sources, ...PRESET_FEEDS].find((s) => s.title.toLowerCase().includes(want)) : null;
  if (want && !source) return null;
  return {
    key: `news:${source?.url ?? ''}`,
    type: 'news',
    title: source ? `News from ${source.title}` : card ? `News · ${WIDGETS.news.summary(card)}` : 'The news',
    sub: 'Opens the News card',
    run: () => void openCard('news', source ? { feedUrl: source.url, reading: undefined } : {}),
  };
};

const popcorn: Parser = (input) => {
  const m = /^(?:movie|film|show|tv|series|anime|popcorn|watch|look up)\s+(.+)$/i.exec(input);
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
      const hit = (await searchTitles(apiKey, q).catch(() => []))[0];
      openCard('popcorn', hit ? { viewing: hit } : {});
    },
  };
};

const sports: Parser = (input) => {
  const m = /^(?:scores?|sports?|results?|fixtures?)(?:\s+(?:for\s+)?(.+))?$|^(.+?)\s+(?:scores?|results?|fixtures?|game|match)$/i.exec(input);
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
      for (const league of order) {
        const teams = await fetchTeams(league).catch(() => []);
        const team = teams.find((t) => t.name.toLowerCase().includes(q) || t.short.toLowerCase() === q);
        if (team) return void openCard('sports', { league: league.key, team, games: undefined, checkedAt: undefined });
      }
    },
  };
};

/** A card's name or kind on its own ("commute", "work", "stocks") → its live summary; runs to open it. */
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
      title: `${cardTitle(found)} · ${WIDGETS[found.type].summary(found)}`,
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
  const m = /^(?:add|new)\s+(?:a\s+|an\s+|the\s+|my\s+)?(.+?)$/i.exec(input);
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
    sub: found[0] ? `${cardTitle(found[0].card)} · ${found[0].snippet}` : 'Searched your cards, on this phone',
    run: () => useAssistantSheet.getState().show(input.trim()),
    assistant: { icon: Sparkles },
  };
};

/** Leaf Assistant (when switched on): a question put to the cards, answered from them. Last, so a real command always wins. */
const assistant: Parser = (input) => {
  const text = input.trim();
  if (text.split(/\s+/).length < 2 && !/^(help|hi|hello|hey|thanks)$/i.test(text)) return null;
  const answer = ask(text);
  if (!answer || !answer.understood) return null;
  return {
    key: `assistant:${text}`,
    type: answer.type ?? 'notes',
    title: answer.say,
    sub: [...answer.lines.slice(0, 2), answer.source].filter(Boolean).join(' · ') || 'Leaf Assistant',
    // Running the row does the thing it offers (start the timer, turn the card on); otherwise it opens the card.
    // An act that answers when it finishes (a temporary card) needs the sheet to show what it found.
    run: () => void (answer.act?.shows ? useAssistantSheet.getState().show(text) : answer.act ? answer.act.run() : answer.jump?.()),
    assistant: { icon: Sparkles },
  };
};

// Order matters: specific keywords first, a card by name next to last, bare maths last.
const CARD_PARSERS: Parser[] = [media, no, weather, flight, timer, stopwatch, screenTime, dictionary, wikipedia, webSearch, duckDuckGo, convert, time, note, todo, web, trafficCommand, news, popcorn, sports, stock, card, calc];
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
