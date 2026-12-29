import { usablePhrase } from './phrases';
import { parseXml, XmlError, type XmlElement } from './xml';

/**
 * What an external card is described in (docs/EXTERNAL_CARDS.md): the JSON Leaf sends, the XML it takes back, and the parser
 * every answer goes through. Nothing from a server reaches the screen without passing it: unknown parts are dropped, unknown
 * names fall back to the default, and anything over a limit fails the whole answer.
 *
 * No imports but the XML reader and the phrases: this file is the contract, and can be run on its own against a server's answers.
 */
/**
 * The CardKit version: what cards can be made of, counted apart from Leaf's own version. Goes up when something is added that a card
 * could need. 1: the first cards. 2: access keys and stored data. 3: pages, lists that go on, text with links, rows that scroll.
 */
export const CARDKIT = 3;

export const LIMITS = {
  answerBytes: 256 * 1024,
  imageBytes: 2 * 1024 * 1024,
  /** In each view. */
  parts: 200,
  depth: 8,
  images: 40,
  /** Sent along with a card. */
  pages: 10,
  /** In a list, with everything loaded as it was scrolled. */
  listItems: 500,
  text: 2_000,
  state: 4_096,
  cards: 20,
  settings: 40,
  /** To choose from in a setting, and in a list of them. */
  settingOptions: 60,
  listed: 60,
  chartValues: 200,
  options: 12,
  storedItems: 30,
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

/** It's made for a newer CardKit than this Leaf has. */
export class NewerKitError extends FormatError {
  constructor(readonly kit: number) {
    super(newerKit(kit));
  }
}

export const newerKit = (kit: number): string => `This card is made for CardKit ${kit}, and this Leaf has CardKit ${CARDKIT}.`;

// ------------------------------------------------------------------ what Leaf sends

export type SettingValue = string | number | boolean;
/** A `many` or `list` setting has several. */
export type FieldValue = SettingValue | string[];

export interface CardEvent {
  /** The same when it's tried again, so the server can ignore a repeat. */
  id: string;
  action: string;
  value: SettingValue | null;
  /** The typed text of every input in the view it was tapped in, by its id. */
  inputs: Record<string, string>;
}

interface Request {
  /** The CardKit this Leaf has, so a source can keep to it. */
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
  settings: Record<string, FieldValue>;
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

/** To `/{kind}/page`: one of its pages, or a tap on it. */
export interface PageRequest extends AboutCard {
  ask: 'page' | 'event';
  page: string;
  event?: CardEvent;
}

/** To `/{kind}/more`: what comes next in a list, from the `more` it ended with. */
export interface MoreRequest extends AboutCard {
  ask: 'more';
  /** The page the list is on; null: the card itself. */
  page: string | null;
  list: string;
  from: string;
}

/** To `/{kind}/options`: what a setting can be, for what's been typed (`query`, empty for a setting that isn't searched). */
export interface OptionsRequest extends AboutCard {
  ask: 'options';
  key: string;
  query: string;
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

/** To `/{kind}/data`: what it keeps, after erasing anything in `clear` (the ids it gave). */
export interface StoredRequest extends Request {
  ask: 'data';
  clear: string[];
}

/** To a server's own address, only with an access key: one of its pictures, which a plain GET would show to everyone on the way. */
export interface PictureRequest extends Request {
  ask: 'picture';
  src: string;
}

// ------------------------------------------------------------------ what comes back

export const KEYBOARDS = ['text', 'number', 'email', 'url'] as const;
export type Keyboard = (typeof KEYBOARDS)[number];

interface FieldBase {
  key: string;
  label: string;
  help: string | null;
  /** Only shown while another setting is on (`is` null) or is this. */
  when: { key: string; is: string | null } | null;
}

/** Something a setting can be. */
export interface Option {
  value: string;
  label: string;
  detail?: string;
  icon?: string;
  image?: string;
}

/** Where the choices come from. `ask`: the source, going by the other settings. `search`: the source, going by what's typed. */
interface Choices {
  options: Option[];
  from: 'here' | 'ask' | 'search';
  placeholder: string;
}

/** Something in a card's settings with nothing to save. */
export type SettingExtra = FieldBase & ({ type: 'section' } | { type: 'note' } | { type: 'button'; text: string; tap: Tap; confirm: string | null; danger: boolean });
export type SettingField =
  | (FieldBase & { type: 'switch'; default: boolean })
  | (FieldBase & { type: 'text'; default: string; placeholder: string; keyboard: Keyboard })
  | (FieldBase & { type: 'number'; default: number; min: number | null; max: number | null; step: number; unit: string })
  | (FieldBase & Choices & { type: 'choice'; default: string })
  /** Any of them, in the order they were picked. */
  | (FieldBase & Choices & { type: 'many'; default: string[] })
  /** Yours to add to, put in order and take from. `typed`: anything you type can go in it. */
  | (FieldBase & Choices & { type: 'list'; default: string[]; typed: boolean; most: number })
  /** "07:30" and "2026-12-25", or empty. */
  | (FieldBase & { type: 'time' | 'date'; default: string })
  | SettingExtra;

/** One card a server offers. */
export interface CardInfo {
  kind: string;
  /** The CardKit it's made for (none: saved before they were counted). */
  kit?: number;
  title: string;
  icon: string | null;
  about: string | null;
  half: boolean;
  /** It has things for At a Glance (`/{kind}/ataglance`). */
  glance: boolean;
  /** It answers Leaf Assistant (`/{kind}/assistant`). */
  assistant: boolean;
  /** It says what it keeps, and can clear it (`/{kind}/data`). */
  stores: boolean;
  settings: SettingField[];
}

export interface Description {
  name: string | null;
  /** Its own small picture, shown beside its name. */
  image: string | null;
  cards: CardInfo[];
}

/** Something a card keeps, for Settings → Card data. */
export interface StoredItem {
  id: string;
  title: string;
  text: string | null;
  /** Bytes, when it says. */
  size: number | null;
  /** False: it's only telling you. */
  clearable: boolean;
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
  button: { label: string; tap: ActionTap } | null;
  /** The card's page that tapping it opens; null: just the card. */
  open: string | null;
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

export const STYLES = ['body', 'big', 'title', 'small', 'mono', 'quote'] as const;
export const TONES = ['normal', 'muted', 'accent', 'good', 'warning', 'bad'] as const;
export const GAPS = ['small', 'none', 'medium', 'large'] as const;
export const ALIGNS = ['start', 'centre', 'end', 'spread'] as const;
export const SIZES = ['medium', 'small', 'large'] as const;
export const SHAPES = ['card', 'round', 'plain'] as const;
export const KINDS = ['plain', 'main', 'danger'] as const;
export const TEXT_ALIGNS = ['start', 'centre', 'end'] as const;
export const LOOKS = ['plain', 'stories'] as const;
export const CHARTS = ['line', 'bars'] as const;
export const SHOWS = ['countdown', 'ago', 'clock'] as const;

export type TextStyleName = (typeof STYLES)[number];
export type Tone = (typeof TONES)[number];
export type Gap = (typeof GAPS)[number];
export type Align = (typeof ALIGNS)[number];
export type Size = (typeof SIZES)[number];

/** What a tap does: tells the source (`action`), or something Leaf does by itself. */
export interface Tap {
  action: string | null;
  value: SettingValue | null;
  /** A page of the card to open. */
  open?: string;
  /** Give the card the whole screen, with the page if there is one. */
  full?: boolean;
  copy?: string;
  share?: string;
}
/** One that always tells the source. */
export type ActionTap = Tap & { action: string };

/** Words in a text that look different, or go somewhere. */
export interface Span {
  text: string;
  bold?: boolean;
  italic?: boolean;
  strike?: boolean;
  code?: boolean;
  url?: string;
  open?: string;
}

/** Where a list goes on. */
export interface ItemsAnswer {
  items: ListItem[];
  /** Asked for from here next; null: that's all of it. */
  next: string | null;
}

export interface ListItem {
  title: string;
  detail: string | null;
  trailing: string | null;
  icon: string | null;
  /** Its picture's address, shown small in place of the icon. */
  image: string | null;
  /** A tick box, ticked or not; null: none. */
  checked: boolean | null;
  /** 0 to 1. */
  progress: number | null;
  badge: string | null;
  tone: Tone;
  tap: Tap | null;
}

interface PartBase {
  /** The source's own id, else its place in the card: what keeps typed text with its field from one answer to the next. */
  key: string;
  grow: boolean;
}

export type Part = PartBase &
  (
    | { type: 'column'; children: Part[]; gap: Gap; align: Align; tap: Tap | null }
    | { type: 'row'; children: Part[]; gap: Gap; align: Align; wrap: boolean; scroll: boolean; size: Size; tap: Tap | null }
    | { type: 'grid'; children: Part[]; gap: Gap; columns: number }
    | { type: 'box'; children: Part[]; tone: Tone; tap: Tap | null }
    | { type: 'text'; text: string; spans: Span[] | null; style: TextStyleName; tone: Tone; lines: number | null; bold: boolean; strike: boolean; align: (typeof TEXT_ALIGNS)[number] }
    | { type: 'badge'; text: string; tone: Tone }
    | { type: 'stat'; label: string; value: string; change: string | null; icon: string | null; tone: Tone }
    | { type: 'chart'; chart: (typeof CHARTS)[number]; values: number[]; labels: string[]; min: number; max: number; size: Size; tone: Tone; alt: string | null }
    | { type: 'ring'; value: number; text: string | null; label: string | null; size: Size; tone: Tone }
    | { type: 'icon'; name: string; size: Size; tone: Tone }
    | { type: 'image'; src: string; srcDark: string | null; alt: string; caption: string | null; shape: (typeof SHAPES)[number]; ratio: number; tap: Tap | null }
    | { type: 'list'; items: ListItem[]; look: (typeof LOOKS)[number]; id: string | null; more: string | null }
    | { type: 'button'; text: string; icon: string | null; kind: (typeof KINDS)[number]; tap: Tap; confirm: string | null }
    | { type: 'link'; text: string; url: string }
    | { type: 'input'; id: string; label: string | null; placeholder: string; value: string; keyboard: Keyboard; lines: number; paste: boolean; tap: ActionTap | null }
    | { type: 'switch'; label: string; on: boolean; tap: ActionTap }
    | { type: 'choice'; label: string | null; options: { value: string; label: string }[]; chosen: string | null; action: string; scroll: boolean }
    | { type: 'slider' | 'stepper'; label: string | null; value: number; min: number; max: number; step: number; unit: string; action: string }
    | { type: 'progress'; value: number; tone: Tone }
    | { type: 'time'; at: number; show: (typeof SHOWS)[number]; style: TextStyleName; tone: Tone }
    | { type: 'divider' }
  );

export const STATUSES = ['ok', 'needs_setup', 'error'] as const;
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
  /** Pages sent along, by name, so they open at once. A page is an answer too, with one look for every view. */
  pages?: Record<string, CardAnswer>;
  /** Where to go once a tap has been answered: `back`, `start`, or a page. */
  go?: string | null;
  /** Settings a tap changed, by key: what they are now, and what each choice is called. */
  save?: Record<string, Option[]>;
}

export interface OptionsAnswer {
  options: Option[];
  /** Said when there's nothing to choose from. */
  message: string | null;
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

/** Something Leaf left out or didn't follow, for whoever is making the card. */
export interface Note {
  line: number;
  text: string;
}

/** Only while `withNotes` runs: what was looked at in each element, and what was said about it. */
let watching: { read: Map<XmlElement, Set<string>>; root: XmlElement | null; notes: Note[] } | null = null;

const note = (el: XmlElement, text: string) => void watching?.notes.push({ line: el.line, text });

/** Marks an element as used, and which of its attributes. */
function look(el: XmlElement, name?: string): void {
  if (!watching) return;
  const read = watching.read.get(el) ?? new Set<string>();
  if (name) read.add(name);
  watching.read.set(el, read);
}

/** Reads an answer as Leaf does, and says what Leaf would have ignored without a word. Throws what `parse` throws. */
export function withNotes<T>(parse: () => T): { value: T; notes: Note[] } {
  const mine = (watching = { read: new Map(), root: null, notes: [] } as NonNullable<typeof watching>);
  try {
    const value = parse();
    const walk = (el: XmlElement) => {
      const read = mine.read.get(el);
      // What's inside it wasn't looked at either: said once.
      if (!read) return void note(el, `<${el.name}> isn’t used here`);
      for (const name of el.attributes.keys()) if (!read.has(name)) note(el, `<${el.name}> doesn’t use “${name}”`);
      el.children.forEach(walk);
    };
    if (mine.root) walk(mine.root);
    return { value, notes: mine.notes.sort((a, b) => a.line - b.line) };
  } finally {
    watching = null;
  }
}

function checked(value: string | undefined, max: number): string | null {
  if (!value) return null;
  if (value.length > max) throw new FormatError(`A text in the answer is over ${max} characters.`);
  return value;
}

function raw(el: XmlElement, name: string): string | undefined {
  look(el, name);
  return el.attributes.get(name);
}

/** An attribute's text, or null when it's missing or empty. */
const attr = (el: XmlElement, name: string, max: number = LIMITS.text) => checked(raw(el, name), max);
/** The text inside an element, or null when there's none. */
function inside(el: XmlElement, max: number = LIMITS.text): string | null {
  look(el);
  return checked(el.text, max);
}

function flag(el: XmlElement, name: string): boolean {
  const value = raw(el, name)?.trim();
  if (value && value !== 'true' && value !== 'false') note(el, `“${name}” has to be true or false, not “${value}”`);
  return value === 'true';
}

function number(el: XmlElement, name: string): number | null {
  const text = raw(el, name)?.trim();
  if (!text) return null;
  const value = toNumber(text);
  if (value === null) note(el, `“${name}” has to be a number, not “${text.slice(0, 40)}”`);
  return value;
}

function toNumber(text: string): number | null {
  if (text.length > 40 || !/^-?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(text)) return null;
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}

const between = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** One of `names`; the first is the default. */
function oneOf<T extends string>(names: readonly T[], el: XmlElement, name: string, fallback: T = names[0]): T {
  const value = raw(el, name) as T | undefined;
  if (value !== undefined && names.includes(value)) return value;
  if (value) note(el, `“${name}” can’t be “${value.slice(0, 40)}”: use ${names.join(', ')}`);
  return fallback;
}

function actionOf(el: XmlElement): ActionTap | null {
  const action = attr(el, 'action', 100);
  return action ? { action, value: raw(el, 'value') !== undefined ? (attr(el, 'value') ?? '') : null } : null;
}

/** "story", or "story/12": which kind of page, and which one of them. */
const PAGE = /^[A-Za-z0-9_-]{1,60}(\/[^\n]{1,300})?$/;

function pageName(el: XmlElement, name: string): string | null {
  const page = attr(el, name);
  if (page && !PAGE.test(page)) note(el, `“${page.slice(0, 40)}” can’t be a page’s name: use letters, digits, - and _, then a / and which one if there are several`);
  return page && PAGE.test(page) ? page : null;
}

function tapOf(el: XmlElement): Tap | null {
  const open = pageName(el, 'open');
  const full = flag(el, 'fullscreen') || undefined;
  const told = actionOf(el);
  if (open && told) note(el, 'It has both “open” and “action”: Leaf only opens the page');
  if (open) return { action: null, value: null, open, full };
  return told ? { ...told, full } : full ? { action: null, value: null, full } : null;
}

/** An https address, or null: any other kind (intent:, tel:, http:) is never offered. */
function httpsUrl(raw: string | null): string | null {
  return raw && /^https:\/\/[^/?#\s@\\]+([/?#]\S*)?$/i.test(raw) ? raw : null;
}

/** The answer's outermost element, which has to be `name`, for a CardKit no newer than `kit`. */
function open(xml: string, name: string, kit: number): XmlElement {
  let root: XmlElement;
  try {
    root = parseXml(xml);
  } catch (e) {
    throw new FormatError(e instanceof XmlError ? `Its answer has a mistake in it: ${e.message}.` : 'Its answer couldn’t be read.');
  }
  const version = number(root, 'version');
  if (root.name !== name || version === null) throw new FormatError('That isn’t a Leaf card.');
  if (version > kit) throw new NewerKitError(version);
  if (watching) watching.root = root;
  return root;
}

// ------------------------------------------------------------------ describe

/** `alerts`, or `mode=train`. */
function whenOf(el: XmlElement): FieldBase['when'] {
  const when = attr(el, 'when', 200);
  if (!when) return null;
  const at = when.indexOf('=');
  return at === -1 ? { key: when, is: null } : { key: when.slice(0, at), is: when.slice(at + 1) };
}

/** "7:30" or "2026-12-25", as it's kept; empty when it's neither. */
function asMoment(type: 'time' | 'date', text: string | null): string {
  const found = (type === 'time' ? /^([01]?\d|2[0-3]):([0-5]\d)$/ : /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/).exec(text?.trim() ?? '');
  return !found ? '' : type === 'time' ? `${found[1].padStart(2, '0')}:${found[2]}` : found[0];
}

function choicesIn(el: XmlElement): Choices {
  const search = flag(el, 'search');
  const ask = flag(el, 'ask');
  return { options: parseOptionList(el.children, LIMITS.settingOptions), from: search ? 'search' : ask ? 'ask' : 'here', placeholder: attr(el, 'placeholder', 100) ?? '' };
}

/** `<option value="…" detail="…" image="…">Label</option>`, each value once. */
function parseOptionList(elements: XmlElement[], most: number): Option[] {
  const seen = new Set<string>();
  return elements.slice(0, most).flatMap((el): Option[] => {
    const value = el.name === 'option' ? (attr(el, 'value') ?? inside(el, 100)) : null;
    if (!value || seen.has(value)) {
      note(el, 'This is left out: a setting chooses between <option>s, each with a value of its own');
      return [];
    }
    seen.add(value);
    const option: Option = { value, label: inside(el, 100) ?? value.slice(0, 100) };
    const detail = attr(el, 'detail', 200);
    const icon = attr(el, 'icon', 60);
    const image = attr(el, 'image');
    if (detail) option.detail = detail;
    if (icon) option.icon = icon;
    if (image) option.image = image;
    return [option];
  });
}

const NAMELESS = ['section', 'note', 'button'];

/** `nth`: a section, note or button needn't have a key, as nothing is saved for it. */
function parseField(el: XmlElement, nth: number): SettingField | null {
  const key = attr(el, 'key', 60) ?? (NAMELESS.includes(el.attributes.get('type') ?? '') ? ` ${nth}` : null);
  const label = attr(el, 'label', el.attributes.get('type') === 'note' ? 500 : 100);
  if (el.name !== 'setting' || !key || !label) return null;
  const base = { key, label, help: attr(el, 'help', 300), when: whenOf(el) };
  switch (raw(el, 'type')) {
    case 'switch':
      return { ...base, type: 'switch', default: flag(el, 'default') };
    case 'text':
      return { ...base, type: 'text', default: attr(el, 'default') ?? '', placeholder: attr(el, 'placeholder', 100) ?? '', keyboard: oneOf(KEYBOARDS, el, 'keyboard') };
    case 'number': {
      const min = number(el, 'min');
      const max = number(el, 'max');
      const step = number(el, 'step');
      return { ...base, type: 'number', default: number(el, 'default') ?? min ?? 0, min, max, step: step !== null && step > 0 ? step : 1, unit: attr(el, 'unit', 20) ?? '' };
    }
    case 'choice': {
      const choices = choicesIn(el);
      const { options, from } = choices;
      if (options.length === 0 && from === 'here') return null;
      const wanted = attr(el, 'default') ?? '';
      const chosen = options.find((option) => option.value === wanted)?.value;
      return { ...base, ...choices, type: 'choice', default: chosen ?? (from === 'here' ? options[0].value : wanted) };
    }
    case 'many':
    case 'list': {
      const choices = choicesIn(el);
      const typed = flag(el, 'typed');
      if (choices.options.length === 0 && choices.from === 'here' && !typed) return null;
      const chosen = el.children.filter((child) => child.name === 'option' && flag(child, 'selected')).map((child) => attr(child, 'value') ?? inside(child, 100) ?? '');
      const start = choices.options.map((option) => option.value).filter((value) => chosen.includes(value));
      return raw(el, 'type') === 'many'
        ? { ...base, ...choices, type: 'many', default: start }
        : { ...base, ...choices, type: 'list', default: start, typed, most: between(Math.floor(number(el, 'max') ?? LIMITS.listed), 1, LIMITS.listed) };
    }
    case 'time':
    case 'date': {
      const type = raw(el, 'type') as 'time' | 'date';
      return { ...base, type, default: asMoment(type, attr(el, 'default')) };
    }
    case 'section':
    case 'note':
      return { ...base, type: raw(el, 'type') as 'section' | 'note' };
    case 'button': {
      const tap = tapOf(el);
      return tap && (tap.action || tap.open) ? { ...base, type: 'button', text: attr(el, 'button', 30) ?? (tap.open ? 'Open' : 'Do it'), tap, confirm: attr(el, 'confirm', 300), danger: flag(el, 'danger') } : null;
    }
    default:
      return null;
  }
}

/** It's part of an address, so only what needs no escaping there. */
const KIND = /^[A-Za-z0-9_-]+$/;

export function parseDescription(xml: string): Description {
  const root = open(xml, 'cards', Infinity);
  const list = root.children.filter((el) => el.name === 'card');
  if (list.length > LIMITS.cards) throw new FormatError(`It offers more than ${LIMITS.cards} cards.`);
  const seen = new Set<string>();
  const cards = list.flatMap((el): CardInfo[] => {
    const kind = attr(el, 'kind', 60);
    const title = attr(el, 'title', 80);
    if (!kind || !KIND.test(kind) || !title || seen.has(kind)) {
      note(el, 'This card is left out: it needs a title, and a kind of its own made of letters, digits, - and _');
      return [];
    }
    seen.add(kind);
    const keys = new Set<string>();
    const settings = el.children.slice(0, LIMITS.settings).flatMap((child, nth) => {
      const field = parseField(child, nth);
      if (!field || keys.has(field.key)) {
        note(child, 'This setting is left out: it needs a key of its own, a label and a type: switch, text, number, time, date, choice, many or list (those three with options, or ask or search), section, note, or button (with an action or open)');
        return [];
      }
      keys.add(field.key);
      return [field];
    });
    settings.forEach((field) => {
      if (field.when && !settings.some((other) => other !== field && other.key === field.when?.key)) note(el, `“${field.label}” waits for a setting called “${field.when.key}”, which isn’t there, so it’s never shown`);
    });
    return [{ kind, kit: Math.max(1, number(el, 'version') ?? number(root, 'version') ?? 1), title, icon: attr(el, 'icon', 60), about: attr(el, 'about', 300), half: flag(el, 'half'), glance: flag(el, 'ataglance'), assistant: flag(el, 'assistant'), stores: flag(el, 'data'), settings }];
  });
  if (cards.length === 0) throw new FormatError('It answered, but it doesn’t offer any cards.');
  // Marks that turn text around could make a name look like an address.
  return { name: attr(root, 'name', 80)?.replace(/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim() || null, image: attr(root, 'image'), cards };
}

/** The value a field has: what was saved if it still fits, else the default. */
export function settingValue(field: SettingField, saved: unknown): FieldValue {
  switch (field.type) {
    case 'section':
    case 'note':
    case 'button':
      return '';
    case 'time':
    case 'date':
      return typeof saved === 'string' ? asMoment(field.type, saved) : field.default;
    case 'many':
    case 'list': {
      if (!Array.isArray(saved)) return field.default;
      const known = field.from === 'here' && !(field.type === 'list' && field.typed) ? new Set(field.options.map((option) => option.value)) : null;
      const kept = [...new Set(saved)].filter((value): value is string => typeof value === 'string' && value !== '' && value.length <= LIMITS.text && (!known || known.has(value)));
      return kept.slice(0, field.type === 'list' ? field.most : LIMITS.settingOptions);
    }
    case 'switch':
      return typeof saved === 'boolean' ? saved : field.default;
    case 'text':
      return typeof saved === 'string' ? saved.slice(0, LIMITS.text) : field.default;
    case 'number':
      return typeof saved === 'number' && Number.isFinite(saved) && saved >= (field.min ?? -Infinity) && saved <= (field.max ?? Infinity) ? saved : field.default;
    case 'choice':
      // The source's own choices aren't known here, so it's taken as it was picked.
      if (field.from !== 'here') return typeof saved === 'string' ? saved.slice(0, LIMITS.text) : field.default;
      return field.options.some((option) => option.value === saved) ? (saved as string) : field.default;
  }
}

/** Has something to save. */
export const isSaved = (field: SettingField): field is Exclude<SettingField, SettingExtra> => !NAMELESS.includes(field.type);

export const settingValues = (fields: SettingField[], saved: Record<string, unknown>): Record<string, FieldValue> =>
  Object.fromEntries(fields.filter(isSaved).map((field) => [field.key, settingValue(field, saved[field.key])]));

/** Whether a setting is shown, going by the others. One that waits for a hidden one is hidden too. */
export function isShown(field: SettingField, fields: SettingField[], values: Record<string, FieldValue>, seen: string[] = []): boolean {
  const { when } = field;
  if (!when) return true;
  const other = fields.find((one) => one.key === when.key && one !== field);
  if (!other || seen.includes(other.key) || !isShown(other, fields, values, [...seen, field.key])) return false;
  const value = values[when.key];
  if (when.is === null) return Array.isArray(value) ? value.length > 0 : !!value;
  return Array.isArray(value) ? value.includes(when.is) : String(value) === when.is;
}

/** What a setting is once a tap in the card has changed it; undefined when it can't be that. */
export function savedValue(field: SettingField, options: Option[]): FieldValue | undefined {
  const first = options[0]?.value ?? '';
  switch (field.type) {
    case 'switch':
      return first === 'true' ? true : first === 'false' ? false : undefined;
    case 'number': {
      const value = toNumber(first);
      return value !== null && settingValue(field, value) === value ? value : undefined;
    }
    case 'many':
    case 'list':
      return settingValue(field, options.map((option) => option.value));
    case 'time':
    case 'date':
      return asMoment(field.type, first) || (first === '' ? '' : undefined);
    case 'text':
    case 'choice':
      return settingValue(field, first) === first ? first : undefined;
    default:
      return undefined;
  }
}

// ------------------------------------------------------------------ render and event

/** Kept for one view. */
interface Count {
  parts: number;
  images: number;
  ids: Set<string>;
}

function countImage(count: Count): void {
  count.images += 1;
  if (count.images > LIMITS.images) throw new FormatError(`One of its views has more than ${LIMITS.images} images.`);
}

function countPart(count: Count): void {
  count.parts += 1;
  if (count.parts > LIMITS.parts) throw new FormatError(`One of its views has more than ${LIMITS.parts} parts.`);
}

/** The words in a text, with `<b>`, `<i>`, `<s>`, `<code>` and `<a>` inside it. */
function parseSpans(el: XmlElement): { text: string; spans: Span[] | null } | null {
  look(el);
  const spans: Span[] = [];
  let plain = true;
  const walk = (inside: XmlElement, marks: Omit<Span, 'text'>) => {
    for (const piece of inside.content) {
      if (typeof piece === 'string') {
        spans.push({ text: piece, ...marks });
        continue;
      }
      plain = false;
      look(piece);
      switch (piece.name) {
        case 'b':
          walk(piece, { ...marks, bold: true });
          break;
        case 'i':
          walk(piece, { ...marks, italic: true });
          break;
        case 's':
          walk(piece, { ...marks, strike: true });
          break;
        case 'code':
          walk(piece, { ...marks, code: true });
          break;
        case 'a': {
          const open = pageName(piece, 'open');
          const url = open ? null : httpsUrl(attr(piece, 'url'));
          if (!open && !url) note(piece, 'This link goes nowhere: <a> needs a url that starts with https://, or a page to open');
          walk(piece, { ...marks, ...(open ? { open } : url ? { url } : null) });
          break;
        }
        default:
          note(piece, `A text can’t have <${piece.name}> in it, so only its words are shown`);
          walk(piece, marks);
      }
    }
  };
  walk(el, {});
  if (spans.length > 0) {
    spans[0].text = spans[0].text.trimStart();
    spans[spans.length - 1].text = spans[spans.length - 1].text.trimEnd();
  }
  const shown = spans.filter((span) => span.text);
  const text = checked(shown.map((span) => span.text).join(''), LIMITS.text);
  return text?.trim() ? { text, spans: plain ? null : shown } : null;
}

function parseItems(elements: XmlElement[], count: Count): ListItem[] {
  return elements.flatMap((item): ListItem[] => {
    const title = item.name === 'item' && !flag(item, 'hidden') ? inside(item) : null;
    if (!title) return [];
    countPart(count);
    const image = attr(item, 'image');
    if (image) countImage(count);
    const progress = number(item, 'progress');
    return [
      {
        title,
        detail: attr(item, 'detail'),
        trailing: attr(item, 'trailing', 100),
        icon: attr(item, 'icon', 60),
        image,
        checked: item.attributes.has('checked') ? flag(item, 'checked') : null,
        progress: progress === null ? null : between(progress, 0, 1),
        badge: attr(item, 'badge', 40),
        tone: oneOf(TONES, item, 'tone'),
        tap: tapOf(item),
      },
    ];
  });
}

function parseParts(elements: XmlElement[], place: string, depth: number, count: Count): Part[] {
  const seen = new Map<string, number>();
  return elements.flatMap((child) => {
    // The second text stays the second text when a badge turns up between them.
    const nth = seen.get(child.name) ?? 0;
    seen.set(child.name, nth + 1);
    const part = parsePart(child, `${place}.${child.name}${nth}`, depth, count);
    if (!part && !flag(child, 'hidden')) note(child, child.name in NEEDS ? `<${child.name}> is left out: it needs ${NEEDS[child.name]}` : `Leaf doesn’t know <${child.name}>`);
    return part ?? [];
  });
}

/** What a part can't be drawn without. */
const NEEDS: Record<string, string> = {
  text: 'some text inside',
  badge: 'some text inside',
  icon: 'a name',
  image: 'a src',
  list: 'an <item> with some text inside',
  button: 'a label inside or an icon, and something to do: action, open, fullscreen, copy or share',
  link: 'a url that starts with https://',
  input: 'an id no other part of the view has',
  switch: 'an action and a label inside',
  progress: 'a value from 0 to 1',
  ring: 'a value from 0 to 1',
  stat: 'a label and a value',
  chart: 'values: numbers with commas between them',
  choice: 'an action, and an <option>',
  slider: 'an action, a value, and a max over its min',
  stepper: 'an action and a value',
  time: 'an “at” in milliseconds',
};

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
      return { ...base, type: 'column', children: parseParts(el.children, place, depth + 1, count), gap: oneOf(GAPS, el, 'gap'), align: oneOf(ALIGNS, el, 'align'), tap: tapOf(el) };
    case 'row':
      return { ...base, type: 'row', children: parseParts(el.children, place, depth + 1, count), gap: oneOf(GAPS, el, 'gap'), align: oneOf(ALIGNS, el, 'align'), wrap: flag(el, 'wrap'), ...sideways(el), tap: tapOf(el) };
    case 'grid':
      return { ...base, type: 'grid', children: parseParts(el.children, place, depth + 1, count), gap: oneOf(GAPS, el, 'gap'), columns: between(Math.floor(number(el, 'columns') ?? 2), 1, 4) };
    case 'box':
      return { ...base, type: 'box', children: parseParts(el.children, place, depth + 1, count), tone, tap: tapOf(el) };
    case 'badge': {
      const text = inside(el, 40);
      return text ? { ...base, type: 'badge', text, tone } : null;
    }
    case 'stat': {
      const label = attr(el, 'label', 60);
      const value = attr(el, 'value', 40);
      return label && value ? { ...base, type: 'stat', label, value, change: attr(el, 'change', 40), icon: attr(el, 'icon', 60), tone } : null;
    }
    case 'ring': {
      const value = number(el, 'value');
      return value !== null
        ? { ...base, type: 'ring', value: between(value, 0, 1), text: inside(el, 20), label: attr(el, 'label', 60), size: oneOf(SIZES, el, 'size'), tone: oneOf(TONES, el, 'tone', 'accent') }
        : null;
    }
    case 'chart':
      return parseChart(el, base);
    case 'choice': {
      const action = attr(el, 'action', 100);
      const options = optionsIn(el, LIMITS.options);
      return action && options.length > 0 ? { ...base, type: 'choice', label: attr(el, 'label', 100), options, chosen: attr(el, 'value', 100), action, scroll: flag(el, 'scroll') } : null;
    }
    case 'slider':
    case 'stepper': {
      const action = attr(el, 'action', 100);
      const value = number(el, 'value');
      const min = number(el, 'min') ?? 0;
      const max = number(el, 'max') ?? (el.name === 'slider' ? 100 : 1e9);
      const step = number(el, 'step') ?? 1;
      if (!action || value === null || max <= min) return null;
      return { ...base, type: el.name, label: inside(el, 100), value: between(value, min, max), min, max, step: step > 0 ? step : 1, unit: attr(el, 'unit', 20) ?? '', action };
    }
    case 'text': {
      const words = parseSpans(el);
      const lines = number(el, 'lines');
      return words ? { ...base, type: 'text', ...words, style: oneOf(STYLES, el, 'style'), tone, lines: lines !== null && lines >= 1 ? Math.floor(lines) : null, bold: flag(el, 'bold'), strike: flag(el, 'strike'), align: oneOf(TEXT_ALIGNS, el, 'align') } : null;
    }
    case 'icon': {
      const name = attr(el, 'name', 60);
      return name ? { ...base, type: 'icon', name, size: oneOf(SIZES, el, 'size'), tone } : null;
    }
    case 'image': {
      const src = attr(el, 'src');
      if (!src) return null;
      countImage(count);
      const shape = oneOf(SHAPES, el, 'shape');
      const ratio = number(el, 'ratio') ?? (shape === 'round' ? 1 : 16 / 9);
      return { ...base, type: 'image', src, srcDark: attr(el, 'srcDark'), alt: attr(el, 'alt', 300) ?? '', caption: attr(el, 'caption', 300), shape, ratio: between(ratio, 0.2, 5), tap: tapOf(el) };
    }
    case 'list': {
      const items = parseItems(el.children, count);
      const more = attr(el, 'more');
      if (more && !id) note(el, 'A list with “more” needs an id too, or Leaf can’t ask for the rest');
      return items.length > 0 ? { ...base, type: 'list', items, look: oneOf(LOOKS, el, 'look'), id, more: id ? more : null } : null;
    }
    case 'button': {
      const text = inside(el, 100);
      const icon = attr(el, 'icon', 60);
      const copy = attr(el, 'copy') ?? undefined;
      const share = attr(el, 'share') ?? undefined;
      const told = tapOf(el);
      const tap = copy || share ? { action: null, value: null, ...told, copy, share } : told;
      return tap && (text || icon) ? { ...base, type: 'button', text: text ?? '', icon, kind: oneOf(KINDS, el, 'kind'), tap, confirm: attr(el, 'confirm', 300) } : null;
    }
    case 'link': {
      const url = httpsUrl(attr(el, 'url'));
      return url ? { ...base, type: 'link', text: inside(el, 200) ?? url, url } : null;
    }
    case 'input':
      return id
        ? { ...base, type: 'input', id, label: attr(el, 'label', 100), placeholder: attr(el, 'placeholder', 100) ?? '', value: attr(el, 'value') ?? '', keyboard: oneOf(KEYBOARDS, el, 'keyboard'), lines: between(Math.floor(number(el, 'lines') ?? 1), 1, 8), paste: flag(el, 'paste'), tap: inputTap(el) }
        : null;
    case 'switch': {
      const label = inside(el, 200);
      const tap = actionOf(el);
      return label && tap ? { ...base, type: 'switch', label, on: flag(el, 'on'), tap } : null;
    }
    case 'progress': {
      const value = number(el, 'value');
      return value !== null ? { ...base, type: 'progress', value: between(value, 0, 1), tone: oneOf(TONES, el, 'tone', 'accent') } : null;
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
      if (instead) {
        look(instead);
        for (const name of el.attributes.keys()) look(el, name);
      }
      return instead ? column(parseParts(instead.children, place, depth + 1, count), base) : null;
    }
  }
}

/** "12, 14.5, 13": a chart's numbers. One that can't be read fails the whole chart, as the rest would be against the wrong labels. */
function parseChart(el: XmlElement, base: PartBase): Part | null {
  const pieces = (raw(el, 'values') ?? '').split(',').map((piece) => piece.trim());
  const values = pieces.flatMap((piece) => toNumber(piece) ?? []);
  if (values.length > LIMITS.chartValues) throw new FormatError(`One of its charts has more than ${LIMITS.chartValues} values.`);
  if (values.length < pieces.length) return null;
  const chart = oneOf(CHARTS, el, 'type');
  const labels = (attr(el, 'labels') ?? '').split(',').map((label) => label.trim());
  if (labels.length > 1 && labels.length !== values.length) note(el, `There are ${values.length} values and ${labels.length} labels`);
  // Bars stand on zero, or their heights would mislead.
  const lowest = Math.min(...values, ...(chart === 'bars' ? [0] : []));
  const highest = Math.max(...values, ...(chart === 'bars' ? [0] : []));
  const min = Math.min(number(el, 'min') ?? lowest, lowest);
  const max = Math.max(number(el, 'max') ?? highest, highest);
  return {
    ...base,
    type: 'chart',
    chart,
    values,
    labels: labels.length === values.length && labels.some(Boolean) ? labels.map((label) => label.slice(0, 20)) : [],
    min,
    max,
    size: oneOf(SIZES, el, 'size'),
    tone: oneOf(TONES, el, 'tone', 'accent'),
    alt: attr(el, 'alt', 300),
  };
}

/** Only a row that scrolls gives what's in it a width: it has no edge of its own to go by. */
function sideways(el: XmlElement): { scroll: boolean; size: Size } {
  const scroll = flag(el, 'scroll');
  return { scroll, size: scroll ? oneOf(SIZES, el, 'size') : 'medium' };
}

const optionsIn = (el: XmlElement, most: number) =>
  el.children.slice(0, most).flatMap((option) => {
    const value = option.name === 'option' ? (attr(option, 'value', 100) ?? inside(option, 100)) : null;
    return value ? [{ value, label: inside(option, 100) ?? value }] : [];
  });

/** An input's `value` is the text it starts with, not something to send. */
function inputTap(el: XmlElement): ActionTap | null {
  const tap = actionOf(el);
  return tap && { ...tap, value: null };
}

/** Several parts as one, or the only one as it is. */
function column(children: Part[], base: PartBase): Part | null {
  if (children.length <= 1) return children[0] ?? null;
  return { ...base, type: 'column', children, gap: 'small', align: 'start', tap: null };
}

function parseView(elements: XmlElement[]): Part | null {
  return column(parseParts(elements, '0', 1, { parts: 0, images: 0, ids: new Set() }), { key: '0', grow: false });
}

/** The pin's one row: small parts only, each on one line, and at most one button, which has to be an icon. */
function parsePinned(el: XmlElement): CardAnswer['pinned'] {
  look(el);
  let fraction: number | null = null;
  let button: Part | null = null;
  const small: Part[] = [];
  for (const part of parseParts(el.children, 'pin', 1, { parts: 0, images: 0, ids: new Set() })) {
    if (part.type === 'badge') small.push(part);
    else if (part.type === 'progress') fraction ??= part.value;
    else if (part.type === 'button' && part.icon) button ??= { ...part, text: '', grow: false };
    else if (part.type === 'text') small.push({ ...part, style: 'body', lines: 1 });
    else if (part.type === 'time') small.push({ ...part, style: 'body' });
    else if (part.type === 'icon') small.push({ ...part, size: 'small' });
    else note(el, `A pin has no room for ${part.type === 'button' ? 'a button without an icon' : `<${part.type}>`}, so it’s left out`);
  }
  if (small.length > LIMITS.pinnedParts) note(el, `A pin shows only the first ${LIMITS.pinnedParts} parts`);
  const children = [...small.slice(0, LIMITS.pinnedParts), ...(button ? [button] : [])];
  if (children.length === 0 && fraction === null) return null;
  const row: Part | null = children.length > 0 ? { key: 'pin', grow: false, type: 'row', children, gap: 'small', align: 'start', wrap: false, scroll: false, size: 'medium', tap: null } : null;
  return { row, fraction };
}

export function parseCard(xml: string, kit = CARDKIT): CardAnswer {
  const root = open(xml, 'card', kit);
  const views: CardAnswer['views'] = {};
  const loose: XmlElement[] = [];
  let state: string | null = null;
  let pinned: CardAnswer['pinned'] = null;
  const pages: Record<string, CardAnswer> = {};
  const save = savedIn(root);
  // Names a card that's a whole pack by itself (packFormat.ts).
  raw(root, 'icon');
  for (const el of root.children) {
    const view = VIEWS.find((name) => name === el.name);
    if (view) look(el);
    if (view) views[view] = parseView(el.children);
    else if (el.name === 'pinned') pinned = parsePinned(el);
    else if (el.name === 'setting') continue;
    else if (el.name === 'state') state = inside(el, LIMITS.state);
    else if (el.name === 'page') {
      const name = pageName(el, 'name');
      if (!name || Object.hasOwn(pages, name)) note(el, 'This page is left out: it needs a name of its own');
      else if (Object.keys(pages).length === LIMITS.pages) note(el, `Only ${LIMITS.pages} pages can come with a card, so this one is asked for when it’s opened`);
      else pages[name] = pageIn(el);
    } else loose.push(el);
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
    pages,
    go: whereTo(root),
    save,
  };
}

/** `<setting key="team" value="8">Eagles</setting>`, or with `<option>`s for one that has several. */
function savedIn(root: XmlElement): Record<string, Option[]> {
  const out: [string, Option[]][] = [];
  for (const el of root.children) {
    if (el.name !== 'setting') continue;
    const key = attr(el, 'key', 60);
    if (!key) {
      note(el, 'This setting isn’t saved: it needs the key of one of the card’s settings');
      continue;
    }
    const value = attr(el, 'value');
    out.push([key, value === null ? parseOptionList(el.children, LIMITS.listed) : [{ value, label: inside(el, 100) ?? value.slice(0, 100) }]]);
  }
  return Object.fromEntries(out);
}

function whereTo(root: XmlElement): string | null {
  return raw(root, 'go') ? pageName(root, 'go') : null;
}

/** A page is an answer with one look, whichever way the card is shown. */
function pageIn(el: XmlElement): CardAnswer {
  look(el);
  const state = el.children.find((child) => child.name === 'state');
  const parts = el.children.filter((child) => child !== state && child.name !== 'setting');
  return {
    status: oneOf(STATUSES, el, 'status'),
    title: attr(el, 'title', 80),
    summary: null,
    state: state ? inside(state, LIMITS.state) : null,
    refreshAfter: refreshAfter(el),
    message: attr(el, 'message', 300),
    views: { expanded: parseView(parts) },
    pinned: null,
  };
}

export function parsePage(xml: string, kit = CARDKIT): CardAnswer {
  const root = open(xml, 'page', kit);
  // It may say which it is, as it does when it's sent with a card.
  raw(root, 'name');
  return { ...pageIn(root), go: whereTo(root), save: savedIn(root) };
}

export function parseOptions(xml: string, kit = CARDKIT): OptionsAnswer {
  const root = open(xml, 'options', kit);
  return { options: parseOptionList(root.children, LIMITS.settingOptions), message: attr(root, 'message', 300) };
}

export function parseMore(xml: string, kit = CARDKIT): ItemsAnswer {
  const root = open(xml, 'more', kit);
  return { items: parseItems(root.children, { parts: 0, images: 0, ids: new Set() }), next: attr(root, 'next') };
}

/** Seconds, held within the limits; null when it doesn't say. */
function refreshAfter(root: XmlElement): number | null {
  const after = number(root, 'refreshAfter');
  return after !== null && after > 0 ? Math.min(LIMITS.longestRefresh, Math.max(LIMITS.shortestRefresh, after)) : null;
}

// ------------------------------------------------------------------ At a Glance and Leaf Assistant

const GLANCE_REFRESH = 900;

export function parseGlance(xml: string, kit = CARDKIT): GlanceAnswer {
  const root = open(xml, 'ataglance', kit);
  const seen = new Set<string>();
  const items = root.children.flatMap((el): GlanceEntry[] => {
    const id = attr(el, 'id', 100);
    const title = attr(el, 'title', 80);
    if (el.name !== 'item' || !id || !title || seen.has(id)) {
      note(el, 'This is left out: At a Glance takes an <item> with a title, and an id of its own');
      return [];
    }
    seen.add(id);
    const tap = actionOf(el);
    const label = attr(el, 'button', 40);
    return [{ id, title, text: inside(el, 200), icon: attr(el, 'icon', 60), at: number(el, 'at'), until: number(el, 'until'), button: tap && label ? { label, tap } : null, open: pageName(el, 'open') }];
  });
  return { items: items.slice(0, LIMITS.glanceItems), refreshAfter: refreshAfter(root) ?? GLANCE_REFRESH, message: attr(root, 'message', 300) };
}

export function parseStored(xml: string): StoredItem[] {
  const seen = new Set<string>();
  return open(xml, 'data', Infinity)
    .children.flatMap((el): StoredItem[] => {
      const id = attr(el, 'id', 100);
      const title = attr(el, 'title', 80);
      if (el.name !== 'item' || !id || !title || seen.has(id)) {
        note(el, 'This is left out: stored data is an <item> with a title, and an id of its own');
        return [];
      }
      seen.add(id);
      const size = number(el, 'size');
      return [{ id, title, text: inside(el, 200), size: size !== null && size >= 0 ? size : null, clearable: raw(el, 'clear') === undefined || flag(el, 'clear') }];
    })
    .slice(0, LIMITS.storedItems);
}

export function parseActions(xml: string, kit = CARDKIT): AssistantAction[] {
  const seen = new Set<string>();
  return open(xml, 'assistant', kit)
    .children.flatMap((el): AssistantAction[] => {
      const id = attr(el, 'id', 100);
      const label = attr(el, 'label', 80);
      const phrases = el.children
        .filter((child) => child.name === 'say')
        .slice(0, LIMITS.phrases)
        .flatMap((child) => {
          const phrase = inside(child, 100);
          if (phrase && usablePhrase(phrase)) return [phrase];
          note(child, 'This phrase is left out: it needs two words of its own, and at most two {blanks}, not side by side');
          return [];
        });
      if (el.name !== 'action' || !id || !label || phrases.length === 0 || seen.has(id)) {
        note(el, 'This is left out: Leaf Assistant takes an <action> with a label, an id of its own, and a <say> it can use');
        return [];
      }
      seen.add(id);
      return [{ id, label, phrases, confirm: attr(el, 'confirm', 300) }];
    })
    .slice(0, LIMITS.actions);
}

export function parseReply(xml: string, kit = CARDKIT): AssistantReply {
  const root = open(xml, 'reply', kit);
  const lines = root.children.flatMap((el) => (el.name === 'line' ? (inside(el, 200) ?? []) : []));
  return { say: attr(root, 'say', 300) ?? 'Done.', lines: lines.slice(0, LIMITS.replyLines) };
}
