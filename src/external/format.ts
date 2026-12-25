import { usablePhrase } from './phrases';
import { parseXml, XmlError, type XmlElement } from './xml';

/**
 * What an external card is described in (docs/EXTERNAL_CARDS.md): the JSON Leaf sends, the XML it takes back, and the parser
 * every answer goes through. Nothing from a server reaches the screen without passing it: unknown parts are dropped, unknown
 * names fall back to the default, and anything over a limit fails the whole answer.
 *
 * No imports but the XML reader and the phrases: this file is the contract, and can be run on its own against a server's answers.
 */
export const FORMAT_VERSION = 1;

export const LIMITS = {
  answerBytes: 256 * 1024,
  imageBytes: 2 * 1024 * 1024,
  /** In each view. */
  parts: 200,
  depth: 8,
  images: 20,
  text: 2_000,
  state: 4_096,
  cards: 20,
  settings: 30,
  glanceItems: 5,
  actions: 30,
  phrases: 10,
  replyLines: 6,
  pinnedParts: 5,
  /** Seconds. */
  shortestRefresh: 60,
  longestRefresh: 86_400,
} as const;

/** What went wrong with an answer, in words for the person looking at the card (or writing the server). */
export class FormatError extends Error {}

// ------------------------------------------------------------------ what Leaf sends

export type SettingValue = string | number | boolean;

export interface CardEvent {
  /** The same when it's tried again, so the server can ignore a repeat. */
  id: string;
  action: string;
  value: SettingValue | null;
  /** The typed text of every input in the view it was tapped in, by its id. */
  inputs: Record<string, string>;
}

interface Request {
  version: number;
  locale: string;
}

/** To the server's own address: which cards it offers. */
export interface DescribeRequest extends Request {
  ask: 'describe';
}

/** What every question to a card (`/{kind}`, `/{kind}/ataglance`, `/{kind}/assistant`) carries. */
export interface CardContext {
  /** A random id for this one card. */
  card: string;
  settings: Record<string, SettingValue>;
  /** The `<state>` from its last answer. */
  state: string | null;
}

interface AboutCard extends Request, CardContext {
  timeZone: string;
}

/** To `/{kind}`: how it should look, or a tap on it. */
export interface CardRequest extends AboutCard {
  ask: 'render' | 'event';
  event?: CardEvent;
}

/** To `/{kind}/ataglance`: what's worth a glance, or a tap on one of its buttons. */
export interface GlanceRequest extends AboutCard {
  ask: 'ataglance' | 'event';
  event?: CardEvent & { item: string };
}

/** To `/{kind}/assistant`: the phrases it answers to. */
export interface ActionsRequest extends Request {
  ask: 'actions';
}

/** To `/{kind}/assistant`: one of them was said. */
export interface RunRequest extends AboutCard {
  ask: 'run';
  id: string;
  action: string;
  /** What filled the phrase's blanks. */
  inputs: Record<string, string>;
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
  /** It has things for At a Glance (`/{kind}/ataglance`). */
  glance: boolean;
  /** It answers Leaf Assistant (`/{kind}/assistant`). */
  assistant: boolean;
  settings: SettingField[];
}

export interface Description {
  name: string | null;
  cards: CardInfo[];
}

export interface GlanceEntry {
  id: string;
  title: string;
  text: string | null;
  icon: string | null;
  /** When it's about (epoch ms). */
  at: number | null;
  /** Gone by itself after this. */
  until: number | null;
  button: { label: string; tap: Tap } | null;
}

export interface GlanceAnswer {
  items: GlanceEntry[];
  /** Seconds. */
  refreshAfter: number;
  message: string | null;
}

/** Something Leaf Assistant can ask the server to do. */
export interface AssistantAction {
  id: string;
  /** What it does, in a few words: "Turn on the lights". */
  label: string;
  phrases: string[];
  /** Asked first when set; otherwise it runs as soon as it's said. */
  confirm: string | null;
}

export interface AssistantReply {
  say: string;
  lines: string[];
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

const STATUSES = ['ok', 'needs_setup', 'error'] as const;
const VIEWS = ['collapsed', 'half', 'expanded', 'fullscreen'] as const;
export type ViewName = (typeof VIEWS)[number];

export interface CardAnswer {
  status: (typeof STATUSES)[number];
  title: string | null;
  summary: string | null;
  state: string | null;
  /** Seconds, already within the limits; null: only when the card is next shown. */
  refreshAfter: number | null;
  message: string | null;
  /** One look for each way the card can be shown; null: that view is meant to be empty. Missing ones borrow (`viewOf`). */
  views: Partial<Record<ViewName, Part | null>>;
  /** Pinned to Tiles: one row, and how full the bar along its bottom edge is. Null: icon, title and summary. */
  pinned: { row: Part | null; fraction: number | null } | null;
}

/** Whose look a view borrows when it has none of its own, nearest first. */
const BORROWS: Record<ViewName, ViewName[]> = {
  collapsed: ['collapsed', 'expanded', 'fullscreen', 'half'],
  half: ['half', 'collapsed', 'expanded', 'fullscreen'],
  expanded: ['expanded', 'fullscreen', 'collapsed', 'half'],
  fullscreen: ['fullscreen', 'expanded', 'collapsed', 'half'],
};

/** What to draw for a view. */
export function viewOf(answer: CardAnswer, view: ViewName): Part | null {
  const from = BORROWS[view].find((name) => answer.views[name] !== undefined);
  return (from && answer.views[from]) ?? null;
}

// ------------------------------------------------------------------ reading values

function checked(value: string | undefined, max: number): string | null {
  if (!value) return null;
  if (value.length > max) throw new FormatError(`A text in the answer is over ${max} characters.`);
  return value;
}

/** An attribute's text, or null when it's missing or empty. */
const attr = (el: XmlElement, name: string, max: number = LIMITS.text) => checked(el.attributes.get(name), max);
/** The text inside an element, or null when there's none. */
const inside = (el: XmlElement, max: number = LIMITS.text) => checked(el.text, max);
const flag = (el: XmlElement, name: string) => el.attributes.get(name)?.trim() === 'true';

function number(el: XmlElement, name: string): number | null {
  const raw = el.attributes.get(name)?.trim();
  if (!raw || raw.length > 40 || !/^-?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(raw)) return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

/** One of `names`; the first is the default. */
function oneOf<T extends string>(names: readonly T[], el: XmlElement, name: string, fallback: T = names[0]): T {
  const value = el.attributes.get(name) as T;
  return names.includes(value) ? value : fallback;
}

function tapOf(el: XmlElement): Tap | null {
  const action = attr(el, 'action', 100);
  return action ? { action, value: el.attributes.has('value') ? (attr(el, 'value') ?? '') : null } : null;
}

/** An https address, or null: any other kind (intent:, tel:, http:) is never offered. */
function httpsUrl(raw: string | null): string | null {
  return raw && /^https:\/\/[^/?#\s@\\]+([/?#]\S*)?$/i.test(raw) ? raw : null;
}

/** The answer's outermost element, which has to be `name`. */
function open(xml: string, name: string): XmlElement {
  let root: XmlElement;
  try {
    root = parseXml(xml);
  } catch (e) {
    throw new FormatError(e instanceof XmlError ? `Its answer has a mistake in it: ${e.message}.` : 'Its answer couldn’t be read.');
  }
  const version = number(root, 'version');
  if (root.name !== name || version === null) throw new FormatError('That isn’t a Leaf card.');
  if (version > FORMAT_VERSION) throw new FormatError('This card needs a newer Leaf.');
  return root;
}

// ------------------------------------------------------------------ describe

function parseField(el: XmlElement): SettingField | null {
  const key = attr(el, 'key', 60);
  const label = attr(el, 'label', 100);
  if (el.name !== 'setting' || !key || !label) return null;
  const base = { key, label, help: attr(el, 'help', 300) };
  switch (el.attributes.get('type')) {
    case 'switch':
      return { ...base, type: 'switch', default: flag(el, 'default') };
    case 'text':
      return { ...base, type: 'text', default: attr(el, 'default') ?? '', placeholder: attr(el, 'placeholder', 100) ?? '', keyboard: oneOf(KEYBOARDS, el, 'keyboard') };
    case 'number': {
      const min = number(el, 'min');
      const max = number(el, 'max');
      const step = number(el, 'step');
      return { ...base, type: 'number', default: number(el, 'default') ?? min ?? 0, min, max, step: step !== null && step > 0 ? step : 1 };
    }
    case 'choice': {
      const options = el.children.slice(0, 50).flatMap((option) => {
        const value = option.name === 'option' ? (attr(option, 'value', 100) ?? inside(option, 100)) : null;
        return value ? [{ value, label: inside(option, 100) ?? value }] : [];
      });
      if (options.length === 0) return null;
      const chosen = options.find((option) => option.value === el.attributes.get('default')) ?? options[0];
      return { ...base, type: 'choice', default: chosen.value, options };
    }
    default:
      return null;
  }
}

/** It's part of an address, so only what needs no escaping there. */
const KIND = /^[A-Za-z0-9_-]+$/;

export function parseDescription(xml: string): Description {
  const root = open(xml, 'cards');
  const list = root.children.filter((el) => el.name === 'card');
  if (list.length > LIMITS.cards) throw new FormatError(`It offers more than ${LIMITS.cards} cards.`);
  const seen = new Set<string>();
  const cards = list.flatMap((el): CardInfo[] => {
    const kind = attr(el, 'kind', 60);
    const title = attr(el, 'title', 80);
    if (!kind || !KIND.test(kind) || !title || seen.has(kind)) return [];
    seen.add(kind);
    const keys = new Set<string>();
    const settings = el.children.slice(0, LIMITS.settings).flatMap((child) => {
      const field = parseField(child);
      if (!field || keys.has(field.key)) return [];
      keys.add(field.key);
      return [field];
    });
    return [{ kind, title, icon: attr(el, 'icon', 60), about: attr(el, 'about', 300), half: flag(el, 'half'), glance: flag(el, 'ataglance'), assistant: flag(el, 'assistant'), settings }];
  });
  if (cards.length === 0) throw new FormatError('It answered, but it doesn’t offer any cards.');
  return { name: attr(root, 'name', 80), cards };
}

/** The value a field has: what was saved if it still fits, else the default. */
export function settingValue(field: SettingField, saved: unknown): SettingValue {
  switch (field.type) {
    case 'switch':
      return typeof saved === 'boolean' ? saved : field.default;
    case 'text':
      return typeof saved === 'string' ? saved.slice(0, LIMITS.text) : field.default;
    case 'number':
      return typeof saved === 'number' && Number.isFinite(saved) && saved >= (field.min ?? -Infinity) && saved <= (field.max ?? Infinity) ? saved : field.default;
    case 'choice':
      return field.options.some((option) => option.value === saved) ? (saved as string) : field.default;
  }
}

export const settingValues = (fields: SettingField[], saved: Record<string, unknown>): Record<string, SettingValue> =>
  Object.fromEntries(fields.map((field) => [field.key, settingValue(field, saved[field.key])]));

// ------------------------------------------------------------------ render and event

/** Kept for one view. */
interface Count {
  parts: number;
  images: number;
  ids: Set<string>;
}

function countPart(count: Count): void {
  count.parts += 1;
  if (count.parts > LIMITS.parts) throw new FormatError(`One of its views has more than ${LIMITS.parts} parts.`);
}

const parseParts = (elements: XmlElement[], place: string, depth: number, count: Count): Part[] =>
  elements.flatMap((child, i) => parsePart(child, `${place}.${i}`, depth, count) ?? []);

function parsePart(el: XmlElement, place: string, depth: number, count: Count): Part | null {
  if (flag(el, 'hidden')) return null;
  if (depth > LIMITS.depth) throw new FormatError(`Its parts are nested more than ${LIMITS.depth} deep.`);
  countPart(count);

  const given = attr(el, 'id', 100);
  // Two parts with one id would share their typed text: the second goes without.
  const id = given && !count.ids.has(given) ? given : null;
  if (id) count.ids.add(id);
  const base: PartBase = { key: id ? `#${id}` : place, grow: flag(el, 'grow') };
  const tone = oneOf(TONES, el, 'tone');

  switch (el.name) {
    case 'column':
      return { ...base, type: 'column', children: parseParts(el.children, place, depth + 1, count), gap: oneOf(GAPS, el, 'gap'), align: oneOf(ALIGNS, el, 'align') };
    case 'row':
      return { ...base, type: 'row', children: parseParts(el.children, place, depth + 1, count), gap: oneOf(GAPS, el, 'gap'), align: oneOf(ALIGNS, el, 'align'), wrap: flag(el, 'wrap') };
    case 'text': {
      const text = inside(el);
      const lines = number(el, 'lines');
      return text ? { ...base, type: 'text', text, style: oneOf(STYLES, el, 'style'), tone, lines: lines !== null && lines >= 1 ? Math.floor(lines) : null } : null;
    }
    case 'icon': {
      const name = attr(el, 'name', 60);
      return name ? { ...base, type: 'icon', name, size: oneOf(SIZES, el, 'size'), tone } : null;
    }
    case 'image': {
      const src = attr(el, 'src');
      if (!src) return null;
      count.images += 1;
      if (count.images > LIMITS.images) throw new FormatError(`One of its views has more than ${LIMITS.images} images.`);
      const shape = oneOf(SHAPES, el, 'shape');
      const ratio = number(el, 'ratio') ?? (shape === 'round' ? 1 : 16 / 9);
      return { ...base, type: 'image', src, srcDark: attr(el, 'srcDark'), alt: attr(el, 'alt', 300) ?? '', shape, ratio: Math.min(5, Math.max(0.2, ratio)) };
    }
    case 'list': {
      const items = el.children.flatMap((item): ListItem[] => {
        const title = item.name === 'item' && !flag(item, 'hidden') ? inside(item) : null;
        if (!title) return [];
        countPart(count);
        return [{ title, detail: attr(item, 'detail'), trailing: attr(item, 'trailing', 100), icon: attr(item, 'icon', 60), tap: tapOf(item) }];
      });
      return items.length > 0 ? { ...base, type: 'list', items } : null;
    }
    case 'button': {
      const text = inside(el, 100);
      const icon = attr(el, 'icon', 60);
      const tap = tapOf(el);
      return tap && (text || icon) ? { ...base, type: 'button', text: text ?? '', icon, kind: oneOf(KINDS, el, 'kind'), tap, confirm: attr(el, 'confirm', 300) } : null;
    }
    case 'link': {
      const url = httpsUrl(attr(el, 'url'));
      return url ? { ...base, type: 'link', text: inside(el, 200) ?? url, url } : null;
    }
    case 'input':
      return id
        ? { ...base, type: 'input', id, label: attr(el, 'label', 100), placeholder: attr(el, 'placeholder', 100) ?? '', value: attr(el, 'value') ?? '', keyboard: oneOf(KEYBOARDS, el, 'keyboard'), tap: inputTap(el) }
        : null;
    case 'switch': {
      const label = inside(el, 200);
      const tap = tapOf(el);
      return label && tap ? { ...base, type: 'switch', label, on: flag(el, 'on'), tap } : null;
    }
    case 'progress': {
      const value = number(el, 'value');
      return value !== null ? { ...base, type: 'progress', value: Math.min(1, Math.max(0, value)), tone: oneOf(TONES, el, 'tone', 'accent') } : null;
    }
    case 'time': {
      const at = number(el, 'at');
      // Outside what a Date can hold, formatting it would throw.
      return at !== null && Math.abs(at) <= 8.64e15 ? { ...base, type: 'time', at, show: oneOf(SHOWS, el, 'show'), style: oneOf(STYLES, el, 'style'), tone } : null;
    }
    case 'divider':
      return { ...base, type: 'divider' };
    default: {
      // A part from a newer Leaf: what it says to draw instead, if anything.
      const instead = el.children.find((child) => child.name === 'fallback');
      return instead ? column(parseParts(instead.children, place, depth + 1, count), base) : null;
    }
  }
}

/** An input's `value` is the text it starts with, not something to send. */
function inputTap(el: XmlElement): Tap | null {
  const tap = tapOf(el);
  return tap && { ...tap, value: null };
}

/** Several parts as one, or the only one as it is. */
function column(children: Part[], base: PartBase): Part | null {
  if (children.length <= 1) return children[0] ?? null;
  return { ...base, type: 'column', children, gap: 'small', align: 'start' };
}

function parseView(elements: XmlElement[]): Part | null {
  return column(parseParts(elements, '0', 1, { parts: 0, images: 0, ids: new Set() }), { key: '0', grow: false });
}

/** The pin's one row: small parts only, each on one line, and at most one button, which has to be an icon. */
function parsePinned(el: XmlElement): CardAnswer['pinned'] {
  let fraction: number | null = null;
  let button: Part | null = null;
  const small: Part[] = [];
  for (const part of parseParts(el.children, 'pin', 1, { parts: 0, images: 0, ids: new Set() })) {
    if (part.type === 'progress') fraction ??= part.value;
    else if (part.type === 'button' && part.icon) button ??= { ...part, text: '', grow: false };
    else if (part.type === 'text') small.push({ ...part, style: 'body', lines: 1 });
    else if (part.type === 'time') small.push({ ...part, style: 'body' });
    else if (part.type === 'icon') small.push({ ...part, size: 'small' });
  }
  const children = [...small.slice(0, LIMITS.pinnedParts), ...(button ? [button] : [])];
  if (children.length === 0 && fraction === null) return null;
  const row: Part | null = children.length > 0 ? { key: 'pin', grow: false, type: 'row', children, gap: 'small', align: 'start', wrap: false } : null;
  return { row, fraction };
}

export function parseCard(xml: string): CardAnswer {
  const root = open(xml, 'card');
  const views: CardAnswer['views'] = {};
  const loose: XmlElement[] = [];
  let state: string | null = null;
  let pinned: CardAnswer['pinned'] = null;
  for (const el of root.children) {
    const view = VIEWS.find((name) => name === el.name);
    if (view) views[view] = parseView(el.children);
    else if (el.name === 'pinned') pinned = parsePinned(el);
    else if (el.name === 'state') state = inside(el, LIMITS.state);
    else loose.push(el);
  }
  // Parts straight inside <card>: one look for every view.
  if (Object.keys(views).length === 0 && loose.length > 0) views.expanded = parseView(loose);
  return {
    status: oneOf(STATUSES, root, 'status'),
    title: attr(root, 'title', 80),
    summary: attr(root, 'summary', 200),
    state,
    refreshAfter: refreshAfter(root),
    message: attr(root, 'message', 300),
    views,
    pinned,
  };
}

/** Seconds, held within the limits; null when it doesn't say. */
function refreshAfter(root: XmlElement): number | null {
  const after = number(root, 'refreshAfter');
  return after !== null && after > 0 ? Math.min(LIMITS.longestRefresh, Math.max(LIMITS.shortestRefresh, after)) : null;
}

// ------------------------------------------------------------------ At a Glance and Leaf Assistant

const GLANCE_REFRESH = 900;

export function parseGlance(xml: string): GlanceAnswer {
  const root = open(xml, 'ataglance');
  const seen = new Set<string>();
  const items = root.children.flatMap((el): GlanceEntry[] => {
    const id = attr(el, 'id', 100);
    const title = attr(el, 'title', 80);
    if (el.name !== 'item' || !id || !title || seen.has(id)) return [];
    seen.add(id);
    const tap = tapOf(el);
    const label = attr(el, 'button', 40);
    return [{ id, title, text: inside(el, 200), icon: attr(el, 'icon', 60), at: number(el, 'at'), until: number(el, 'until'), button: tap && label ? { label, tap } : null }];
  });
  return { items: items.slice(0, LIMITS.glanceItems), refreshAfter: refreshAfter(root) ?? GLANCE_REFRESH, message: attr(root, 'message', 300) };
}

export function parseActions(xml: string): AssistantAction[] {
  const seen = new Set<string>();
  return open(xml, 'assistant')
    .children.flatMap((el): AssistantAction[] => {
      const id = attr(el, 'id', 100);
      const label = attr(el, 'label', 80);
      const phrases = el.children
        .filter((child) => child.name === 'say')
        .slice(0, LIMITS.phrases)
        .flatMap((child) => inside(child, 100) ?? [])
        .filter(usablePhrase);
      if (el.name !== 'action' || !id || !label || phrases.length === 0 || seen.has(id)) return [];
      seen.add(id);
      return [{ id, label, phrases, confirm: attr(el, 'confirm', 300) }];
    })
    .slice(0, LIMITS.actions);
}

export function parseReply(xml: string): AssistantReply {
  const root = open(xml, 'reply');
  const lines = root.children.flatMap((el) => (el.name === 'line' ? (inside(el, 200) ?? []) : []));
  return { say: attr(root, 'say', 300) ?? 'Done.', lines: lines.slice(0, LIMITS.replyLines) };
}
