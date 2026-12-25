/**
 * The JSON an external card is described in (docs/EXTERNAL_CARDS.md): what Leaf sends, what it takes back, and the parser
 * every answer goes through. Nothing from a server reaches the screen without passing it: unknown parts are dropped, unknown
 * names fall back to the default, and anything over a limit fails the whole answer.
 *
 * No imports: this file is the contract, and can be run on its own against a server's answers.
 */
export const FORMAT_VERSION = 1;

export const LIMITS = {
  answerBytes: 256 * 1024,
  imageBytes: 2 * 1024 * 1024,
  parts: 200,
  depth: 8,
  images: 20,
  text: 2_000,
  state: 4_096,
  cards: 20,
  settings: 30,
  /** Seconds. */
  shortestRefresh: 60,
  longestRefresh: 86_400,
} as const;

/** What went wrong with an answer, in words for the person looking at the card (or writing the server). */
export class FormatError extends Error {}

export type Json = Record<string, unknown>;

// ------------------------------------------------------------------ what Leaf sends

export type CardView = 'collapsed' | 'expanded' | 'fullscreen';
export type SettingValue = string | number | boolean;

export interface CardEvent {
  /** The same when it's tried again, so the server can ignore a repeat. */
  id: string;
  action: string;
  value: SettingValue | null;
  /** The typed text of every input in the card, by its id. */
  inputs: Record<string, string>;
}

export interface DescribeRequest {
  version: number;
  ask: 'describe';
  locale: string;
}

export interface CardRequest {
  version: number;
  ask: 'render' | 'event';
  card: string;
  kind: string;
  view: CardView;
  width: 'full' | 'half';
  locale: string;
  timeZone: string;
  settings: Record<string, SettingValue>;
  state: string | null;
  event?: CardEvent;
}

// ------------------------------------------------------------------ what comes back

const KEYBOARDS = ['text', 'number', 'email', 'url'] as const;
export type Keyboard = (typeof KEYBOARDS)[number];

interface FieldBase {
  key: string;
  label: string;
  help: string | null;
}
export type SettingField =
  | (FieldBase & { type: 'switch'; default: boolean })
  | (FieldBase & { type: 'text'; default: string; placeholder: string; keyboard: Keyboard })
  | (FieldBase & { type: 'number'; default: number; min: number | null; max: number | null; step: number })
  | (FieldBase & { type: 'choice'; default: string; options: { value: string; label: string }[] });

/** One card a server offers. */
export interface CardInfo {
  kind: string;
  title: string;
  icon: string | null;
  about: string | null;
  half: boolean;
  settings: SettingField[];
}

export interface Description {
  name: string | null;
  cards: CardInfo[];
}

const STYLES = ['body', 'big', 'title', 'small'] as const;
const TONES = ['normal', 'muted', 'accent', 'good', 'warning', 'bad'] as const;
const GAPS = ['small', 'none', 'medium', 'large'] as const;
const ALIGNS = ['start', 'centre', 'end', 'spread'] as const;
const SIZES = ['medium', 'small', 'large'] as const;
const SHAPES = ['card', 'round', 'plain'] as const;
const KINDS = ['plain', 'main', 'danger'] as const;
const SHOWS = ['countdown', 'ago', 'clock'] as const;

export type TextStyleName = (typeof STYLES)[number];
export type Tone = (typeof TONES)[number];
export type Gap = (typeof GAPS)[number];
export type Align = (typeof ALIGNS)[number];
export type Size = (typeof SIZES)[number];

/** What a tap sends back. */
export interface Tap {
  action: string;
  value: SettingValue | null;
}

export interface ListItem {
  title: string;
  detail: string | null;
  trailing: string | null;
  icon: string | null;
  tap: Tap | null;
}

interface PartBase {
  /** The source's own id, else its place in the card: what keeps typed text with its field from one answer to the next. */
  key: string;
  grow: boolean;
}

export type Part = PartBase &
  (
    | { type: 'column'; children: Part[]; gap: Gap; align: Align }
    | { type: 'row'; children: Part[]; gap: Gap; align: Align; wrap: boolean }
    | { type: 'text'; text: string; style: TextStyleName; tone: Tone; lines: number | null }
    | { type: 'icon'; name: string; size: Size; tone: Tone }
    | { type: 'image'; src: string; srcDark: string | null; alt: string; shape: (typeof SHAPES)[number]; ratio: number }
    | { type: 'list'; items: ListItem[] }
    | { type: 'button'; text: string; icon: string | null; kind: (typeof KINDS)[number]; tap: Tap; confirm: string | null }
    | { type: 'link'; text: string; url: string }
    | { type: 'input'; id: string; label: string | null; placeholder: string; value: string; keyboard: Keyboard; tap: Tap | null }
    | { type: 'switch'; label: string; on: boolean; tap: Tap }
    | { type: 'progress'; value: number; tone: Tone }
    | { type: 'time'; at: number; show: (typeof SHOWS)[number]; style: TextStyleName; tone: Tone }
    | { type: 'divider' }
  );

export interface CardAnswer {
  status: 'ok' | 'needs_setup' | 'error';
  title: string | null;
  summary: string | null;
  state: string | null;
  /** Seconds, already within the limits; null: only when the card is next shown. */
  refreshAfter: number | null;
  message: string | null;
  body: Part | null;
}

// ------------------------------------------------------------------ reading values

export const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Text, or null when there's none. A number is taken as text: servers send them. */
function text(value: unknown, max: number = LIMITS.text): string | null {
  const s = typeof value === 'string' ? value : typeof value === 'number' && Number.isFinite(value) ? String(value) : null;
  if (s === null || s === '') return null;
  if (s.length > max) throw new FormatError(`A text in the answer is over ${max} characters.`);
  return s;
}

const number = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null);

/** The first name in `names` is the default. */
function oneOf<T extends string>(names: readonly T[], value: unknown, fallback: T = names[0]): T {
  return names.includes(value as T) ? (value as T) : fallback;
}

const scalar = (value: unknown): SettingValue | null =>
  typeof value === 'boolean' ? value : (number(value) ?? (typeof value === 'string' ? (text(value) ?? '') : null));

function tapOf(raw: Json): Tap | null {
  const action = text(raw.action, 100);
  return action ? { action, value: scalar(raw.value) } : null;
}

/** An https address, or null: any other kind (intent:, tel:, http:) is never offered. */
function httpsUrl(value: unknown): string | null {
  const raw = text(value);
  if (!raw || !/^https:\/\/[^/?#\s@\\]+([/?#]\S*)?$/i.test(raw)) return null;
  return raw;
}

function checkVersion(raw: unknown): Json {
  if (!isObject(raw) || typeof raw.version !== 'number') throw new FormatError('That isn’t a Leaf card.');
  if (raw.version > FORMAT_VERSION) throw new FormatError('This card needs a newer Leaf.');
  return raw;
}

// ------------------------------------------------------------------ describe

function parseField(raw: unknown): SettingField | null {
  if (!isObject(raw)) return null;
  const key = text(raw.key, 60);
  const label = text(raw.label, 100);
  if (!key || !label) return null;
  const base = { key, label, help: text(raw.help, 300) };
  switch (raw.type) {
    case 'switch':
      return { ...base, type: 'switch', default: raw.default === true };
    case 'text':
      return { ...base, type: 'text', default: text(raw.default) ?? '', placeholder: text(raw.placeholder, 100) ?? '', keyboard: oneOf(KEYBOARDS, raw.keyboard) };
    case 'number': {
      const min = number(raw.min);
      const max = number(raw.max);
      const step = number(raw.step);
      return { ...base, type: 'number', default: number(raw.default) ?? min ?? 0, min, max, step: step !== null && step > 0 ? step : 1 };
    }
    case 'choice': {
      const options = (Array.isArray(raw.options) ? raw.options : []).slice(0, 50).flatMap((option) => {
        if (!isObject(option)) return [];
        const value = text(option.value, 100);
        return value ? [{ value, label: text(option.label, 100) ?? value }] : [];
      });
      if (options.length === 0) return null;
      const chosen = options.find((option) => option.value === raw.default) ?? options[0];
      return { ...base, type: 'choice', default: chosen.value, options };
    }
    default:
      return null;
  }
}

export function parseDescription(input: unknown): Description {
  const raw = checkVersion(input);
  const list = Array.isArray(raw.cards) ? raw.cards : [];
  if (list.length > LIMITS.cards) throw new FormatError(`It offers more than ${LIMITS.cards} cards.`);
  const seen = new Set<string>();
  const cards = list.flatMap((card): CardInfo[] => {
    if (!isObject(card)) return [];
    const kind = text(card.kind, 60);
    const title = text(card.title, 80);
    if (!kind || !title || seen.has(kind)) return [];
    seen.add(kind);
    const keys = new Set<string>();
    const settings = (Array.isArray(card.settings) ? card.settings : []).slice(0, LIMITS.settings).flatMap((field) => {
      const parsed = parseField(field);
      if (!parsed || keys.has(parsed.key)) return [];
      keys.add(parsed.key);
      return [parsed];
    });
    return [{ kind, title, icon: text(card.icon, 60), about: text(card.about, 300), half: card.half === true, settings }];
  });
  if (cards.length === 0) throw new FormatError('It answered, but it doesn’t offer any cards.');
  return { name: text(raw.name, 80), cards };
}

/** The value a field has: what was saved if it still fits, else the default. */
export function settingValue(field: SettingField, saved: unknown): SettingValue {
  switch (field.type) {
    case 'switch':
      return typeof saved === 'boolean' ? saved : field.default;
    case 'text':
      return typeof saved === 'string' ? saved.slice(0, LIMITS.text) : field.default;
    case 'number': {
      const n = number(saved);
      return n !== null && (field.min === null || n >= field.min) && (field.max === null || n <= field.max) ? n : field.default;
    }
    case 'choice':
      return field.options.some((option) => option.value === saved) ? (saved as string) : field.default;
  }
}

export const settingValues = (fields: SettingField[], saved: Json): Record<string, SettingValue> =>
  Object.fromEntries(fields.map((field) => [field.key, settingValue(field, saved[field.key])]));

// ------------------------------------------------------------------ render and event

interface Count {
  parts: number;
  images: number;
  ids: Set<string>;
}

function parsePart(raw: unknown, place: string, depth: number, count: Count): Part | null {
  if (!isObject(raw) || raw.hidden === true) return null;
  if (depth > LIMITS.depth) throw new FormatError(`Its parts are nested more than ${LIMITS.depth} deep.`);
  count.parts += 1;
  if (count.parts > LIMITS.parts) throw new FormatError(`It has more than ${LIMITS.parts} parts.`);

  const given = text(raw.id, 100);
  // Two parts with one id would share their typed text: the second goes without.
  const id = given && !count.ids.has(given) ? given : null;
  if (id) count.ids.add(id);
  const base: PartBase = { key: id ? `#${id}` : place, grow: raw.grow === true };
  const tone = oneOf(TONES, raw.tone);
  const children = () =>
    (Array.isArray(raw.children) ? raw.children : []).flatMap((child, i) => parsePart(child, `${place}.${i}`, depth + 1, count) ?? []);

  switch (raw.type) {
    case 'column':
      return { ...base, type: 'column', children: children(), gap: oneOf(GAPS, raw.gap), align: oneOf(ALIGNS, raw.align) };
    case 'row':
      return { ...base, type: 'row', children: children(), gap: oneOf(GAPS, raw.gap), align: oneOf(ALIGNS, raw.align), wrap: raw.wrap === true };
    case 'text': {
      const value = text(raw.text);
      const lines = number(raw.lines);
      return value ? { ...base, type: 'text', text: value, style: oneOf(STYLES, raw.style), tone, lines: lines !== null && lines >= 1 ? Math.floor(lines) : null } : null;
    }
    case 'icon': {
      const name = text(raw.name, 60);
      return name ? { ...base, type: 'icon', name, size: oneOf(SIZES, raw.size), tone } : null;
    }
    case 'image': {
      const src = text(raw.src);
      if (!src) return null;
      count.images += 1;
      if (count.images > LIMITS.images) throw new FormatError(`It has more than ${LIMITS.images} images.`);
      const ratio = number(raw.ratio);
      return {
        ...base,
        type: 'image',
        src,
        srcDark: text(raw.srcDark),
        alt: text(raw.alt, 300) ?? '',
        shape: oneOf(SHAPES, raw.shape),
        ratio: ratio !== null ? Math.min(5, Math.max(0.2, ratio)) : raw.shape === 'round' ? 1 : 16 / 9,
      };
    }
    case 'list': {
      const items = (Array.isArray(raw.items) ? raw.items : []).flatMap((item): ListItem[] => {
        if (!isObject(item)) return [];
        const title = text(item.title);
        if (!title) return [];
        count.parts += 1;
        if (count.parts > LIMITS.parts) throw new FormatError(`It has more than ${LIMITS.parts} parts.`);
        return [{ title, detail: text(item.detail), trailing: text(item.trailing, 100), icon: text(item.icon, 60), tap: tapOf(item) }];
      });
      return items.length > 0 ? { ...base, type: 'list', items } : null;
    }
    case 'button': {
      const label = text(raw.text, 100);
      const icon = text(raw.icon, 60);
      const tap = tapOf(raw);
      return tap && (label || icon) ? { ...base, type: 'button', text: label ?? '', icon, kind: oneOf(KINDS, raw.kind), tap, confirm: text(raw.confirm, 300) } : null;
    }
    case 'link': {
      const url = httpsUrl(raw.url);
      return url ? { ...base, type: 'link', text: text(raw.text, 200) ?? url, url } : null;
    }
    case 'input':
      return id
        ? { ...base, type: 'input', id, label: text(raw.label, 100), placeholder: text(raw.placeholder, 100) ?? '', value: text(raw.value) ?? '', keyboard: oneOf(KEYBOARDS, raw.keyboard), tap: tapOf(raw) }
        : null;
    case 'switch': {
      const label = text(raw.label, 200);
      const tap = tapOf(raw);
      return label && tap ? { ...base, type: 'switch', label, on: raw.on === true, tap } : null;
    }
    case 'progress': {
      const value = number(raw.value);
      return value !== null ? { ...base, type: 'progress', value: Math.min(1, Math.max(0, value)), tone: oneOf(TONES, raw.tone, 'accent') } : null;
    }
    case 'time': {
      const at = number(raw.at);
      // Outside what a Date can hold, formatting it would throw.
      return at !== null && Math.abs(at) <= 8.64e15 ? { ...base, type: 'time', at, show: oneOf(SHOWS, raw.show), style: oneOf(STYLES, raw.style), tone } : null;
    }
    case 'divider':
      return { ...base, type: 'divider' };
    default:
      // A part from a newer Leaf: what it says to draw instead, if anything.
      return parsePart(raw.fallback, place, depth + 1, count);
  }
}

export function parseCard(input: unknown): CardAnswer {
  const raw = checkVersion(input);
  if (raw.status !== 'ok' && raw.status !== 'needs_setup' && raw.status !== 'error') throw new FormatError('Its answer has no status Leaf knows.');
  const after = number(raw.refreshAfter);
  return {
    status: raw.status,
    title: text(raw.title, 80),
    summary: text(raw.summary, 200),
    state: text(raw.state, LIMITS.state),
    refreshAfter: after !== null && after > 0 ? Math.min(LIMITS.longestRefresh, Math.max(LIMITS.shortestRefresh, after)) : null,
    message: text(raw.message, 300),
    body: parsePart(raw.body, '0', 1, { parts: 0, images: 0, ids: new Set() }),
  };
}
