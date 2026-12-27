// Copyright (c) 2026 Harsh Patel. MIT licence: https://github.com/harshpatel0/leaf/blob/master/tools/card-kits/LICENSE
/**
 * Make cards for Leaf without writing any XML. One file, nothing to install: copy it next to your own.
 *
 *   import { button, card, Cards, text } from './leafcards';
 *
 *   const cards = new Cards('My server');
 *   cards.card('hello', { title: 'Hello', icon: 'smile' }, () => card({ summary: 'Hello' }, text('Hello!', { style: 'big' })));
 *   Bun.serve({ port: 18081, fetch: cards.fetch });
 *
 * `cards.fetch` takes a web Request and gives a Response: Bun, Deno, Cloudflare Workers and Hono use those as they are. Text is
 * escaped for you, and null, undefined and false are left out (so `late && badge('Late')` works). What each part looks like:
 * docs/MAKING_CARDS.md.
 */

/** The CardKit version this makes cards for. A Leaf with an older one keeps them off until you say otherwise. */
export const CARDKIT = 3;

type Scalar = string | number | boolean | null | undefined;
type Fields = Record<string, Scalar>;
export type Child = Element | string | number | false | null | undefined | Child[];

export class Element {
  constructor(
    readonly tag: string,
    readonly fields: Fields = {},
    readonly children: Child[] = [],
  ) {}

  toString(): string {
    const fields = Object.entries(this.fields)
      .filter(([, value]) => value !== null && value !== undefined)
      .map(([key, value]) => ` ${key}="${escape(value)}"`)
      .join('');
    const inside = write(this.children);
    return inside ? `<${this.tag}${fields}>${inside}</${this.tag}>` : `<${this.tag}${fields}/>`;
  }
}

const CODES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\n': '&#10;' };
const escape = (value: Scalar) =>
  String(value)
    .replace(/[\u0000-\u0008\u000b-\u001f￾￿]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '')
    .replace(/[&<>"\n]/g, (char) => CODES[char]);
const write = (child: Child): string => (Array.isArray(child) ? child.map(write).join('') : child instanceof Element ? child.toString() : child === null || child === undefined || child === false ? '' : escape(child));

// ------------------------------------------------------------------ the parts of a card

// Every value a card picks from a fixed list. Change a list here and every part that takes it follows.
// These are Leaf's lists. A value an older Leaf doesn't know needs a new CardKit.
export type Style = 'body' | 'big' | 'title' | 'small' | 'mono' | 'quote';
export type Tone = 'normal' | 'muted' | 'accent' | 'good' | 'warning' | 'bad';
export type Size = 'small' | 'medium' | 'large';
export type Gap = 'none' | 'small' | 'medium' | 'large';
export type Align = 'start' | 'centre' | 'end' | 'spread';
export type TextAlign = 'start' | 'centre' | 'end';
export type ImageShape = 'card' | 'round' | 'plain';
export type ListLook = 'plain' | 'stories';
export type ChartType = 'line' | 'bars';
export type ButtonKind = 'plain' | 'main' | 'danger';
export type TimeShow = 'countdown' | 'ago' | 'clock';
export type Keyboard = 'text' | 'number' | 'email' | 'url';
export type Status = 'ok' | 'needs_setup' | 'error';
export type Icon =
  | 'activity' | 'alarm-clock' | 'alert' | 'apple' | 'archive' | 'arrow-down' | 'arrow-left' | 'arrow-right' | 'arrow-up' | 'baby' | 'back' | 'bars' | 'bath' | 'battery' | 'bed'
  | 'beer' | 'bell' | 'bike' | 'bluetooth' | 'book' | 'bookmark' | 'bot' | 'box' | 'briefcase' | 'bug' | 'bus' | 'calendar' | 'camera' | 'car' | 'cat' | 'chart' | 'check'
  | 'circle-check' | 'clock' | 'cloud' | 'cloud-sun' | 'code' | 'coffee' | 'compass' | 'copy' | 'cpu' | 'credit-card' | 'crown' | 'database' | 'dog' | 'dollar' | 'door' | 'download'
  | 'droplet' | 'dumbbell' | 'edit' | 'egg' | 'eye' | 'fan' | 'file' | 'film' | 'filter' | 'flag' | 'flame' | 'flower' | 'fog' | 'folder' | 'footprints' | 'fuel' | 'game' | 'gift'
  | 'git' | 'globe' | 'grid' | 'hammer' | 'hard-drive' | 'headphones' | 'heart' | 'heater' | 'hourglass' | 'house' | 'image' | 'inbox' | 'info' | 'key' | 'keyboard' | 'lamp'
  | 'laptop' | 'leaf' | 'lightbulb' | 'lightning' | 'link' | 'list' | 'lock' | 'lock-open' | 'mail' | 'map' | 'map-pin' | 'message' | 'mic' | 'minus' | 'monitor' | 'moon' | 'music'
  | 'mute' | 'navigation' | 'newspaper' | 'package' | 'paint' | 'parking' | 'pause' | 'percent' | 'phone' | 'pie' | 'piggy' | 'pill' | 'pizza' | 'plane' | 'play' | 'plug' | 'plus'
  | 'power' | 'printer' | 'question' | 'radio' | 'rain' | 'receipt' | 'recycle' | 'refresh' | 'repeat' | 'router' | 'ruler' | 'scale' | 'school' | 'scissors' | 'search' | 'send'
  | 'server' | 'settings' | 'share' | 'shield' | 'ship' | 'shopping-cart' | 'signal' | 'skip' | 'smartphone' | 'smile' | 'snow' | 'snowflake' | 'sofa' | 'sparkles' | 'speaker' | 'star'
  | 'stethoscope' | 'store' | 'sun' | 'sunrise' | 'sunset' | 'tag' | 'target' | 'terminal' | 'thermometer' | 'thumbs' | 'ticket' | 'timer' | 'train' | 'trash' | 'tree'
  | 'trending-down' | 'trending-up' | 'trophy' | 'truck' | 'tv' | 'umbrella' | 'upload' | 'user' | 'users' | 'utensils' | 'video' | 'volume' | 'wallet' | 'warning' | 'watch'
  | 'wifi' | 'wifi-off' | 'wind' | 'wrench' | 'x' | 'zap';

type Value = string | number;
/** What tapping it sends: your own name for it, and anything to go with it. */
interface Tap {
  action?: string;
  value?: Value;
  /** Or one of the card's pages to open: "story", "story/12". Leaf does this itself. */
  open?: string;
  /** Give the card the whole screen. */
  fullscreen?: boolean;
}
type Options = Record<string, string> | readonly string[];

const optionsOf = (options: Options) =>
  Array.isArray(options) ? options.map((name: string) => new Element('option', { value: name }, [name])) : Object.entries(options).map(([value, name]) => new Element('option', { value }, [name]));

export const text = (words: Child, look: { style?: Style; tone?: Tone; bold?: boolean; strike?: boolean; align?: TextAlign; lines?: number; grow?: boolean } = {}) => new Element('text', { ...look }, [words]);
/** Words in a `text` that look different: `text(['Read ', bold('this'), ' first'])`. */
export const bold = (...words: Child[]) => new Element('b', {}, words);
export const italic = (...words: Child[]) => new Element('i', {}, words);
export const strike = (...words: Child[]) => new Element('s', {}, words);
export const code = (...words: Child[]) => new Element('code', {}, words);
/** A link inside a `text`: to a web page (`url`), or one of the card's own (`open`). */
export const a = (words: Child, to: { url: string } | { open: string }) => new Element('a', { ...to }, [words]);
export const icon = (name: Icon, look: { size?: Size; tone?: Tone } = {}) => new Element('icon', { name, ...look });
export const badge = (words: Child, look: { tone?: Tone } = {}) => new Element('badge', { ...look }, [words]);
/** `scroll`: swiped along, with `size` the width of the boxes, columns and pictures in it. */
export const row = (look: { gap?: Gap; align?: Align; wrap?: boolean; scroll?: boolean; size?: Size; grow?: boolean } & Tap, ...children: Child[]) => new Element('row', { ...look }, children);
export const column = (look: { gap?: Gap; align?: Align; grow?: boolean } & Tap, ...children: Child[]) => new Element('column', { ...look }, children);
export const grid = (look: { columns?: 1 | 2 | 3 | 4; gap?: Gap }, ...children: Child[]) => new Element('grid', { ...look }, children);
export const box = (look: { tone?: Tone } & Tap, ...children: Child[]) => new Element('box', { ...look }, children);
export const stat = (label: string, value: Value, look: { change?: Value; tone?: Tone; icon?: Icon } = {}) => new Element('stat', { label, value, ...look });
/** `value`: 0 to 1. */
export const progress = (value: number, look: { tone?: Tone } = {}) => new Element('progress', { value, ...look });
/** `value`: 0 to 1. */
export const ring = (value: number, words?: Child, look: { label?: string; size?: Size; tone?: Tone } = {}) => new Element('ring', { value, ...look }, [words]);
export const chart = (values: number[], { labels, ...look }: { type?: ChartType; labels?: Value[]; min?: number; max?: number; size?: Size; tone?: Tone; alt?: string } = {}) =>
  new Element('chart', { values: values.join(','), labels: labels?.map((label) => String(label).replaceAll(',', ' ')).join(','), ...look });
export const time = (at: Date | number, look: { show?: TimeShow; style?: Style; tone?: Tone } = {}) => new Element('time', { at: Number(at), ...look });
export const image = (src: string, alt: string, look: { srcDark?: string; caption?: string; shape?: ImageShape; ratio?: number } & Tap = {}) => new Element('image', { src, alt, ...look });
/** A list, of `item`s. */
export const list = (...items: Child[]) => new Element('list', {}, items);
/** A list that can go on (`more`: where from, handed to the `more` in your card's options), or looks like headlines (`stories`). */
export const feed = (id: string, look: { more?: Value | null; look?: ListLook }, ...items: Child[]) => new Element('list', { id, ...look }, items);
export const item = (title: Child, look: { detail?: Value; trailing?: Value; icon?: Icon; image?: string; checked?: boolean; progress?: number; badge?: string; tone?: Tone } & Tap = {}) => new Element('item', { ...look }, [title]);
/** A button Leaf sees to itself: open a page, go full screen, copy or share. */
export const does = (label: Child, what: { open?: string; fullscreen?: boolean; copy?: string; share?: string }, look: { icon?: Icon; kind?: ButtonKind } = {}) => new Element('button', { ...what, ...look }, [label]);
export const button = (label: Child, action: string, look: { value?: Value; icon?: Icon; kind?: ButtonKind; confirm?: string } = {}) => new Element('button', { action, ...look }, [label]);
export const toggle = (label: Child, action: string, on: boolean) => new Element('switch', { action, on }, [label]);
export const choice = (action: string, options: Options, value: string | undefined, look: { label?: string; scroll?: boolean } = {}) => new Element('choice', { action, value, ...look }, optionsOf(options));
interface Range {
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
}
export const slider = (label: Child, action: string, value: number, look: Range = {}) => new Element('slider', { action, value, ...look }, [label]);
export const stepper = (label: Child, action: string, value: number, look: Range = {}) => new Element('stepper', { action, value, ...look }, [label]);
/** Somewhere to type. What's typed comes back in `ask.inputs[id]`. */
export const input = (id: string, look: { label?: string; placeholder?: string; value?: string; action?: string; keyboard?: Keyboard; lines?: number; paste?: boolean; grow?: boolean } = {}) => new Element('input', { id, ...look });
export const link = (words: Child, url: string) => new Element('link', { url }, [words]);
export const divider = () => new Element('divider');

interface CardLook {
  summary?: string;
  title?: string;
  /** A short toast after a tap. */
  message?: string;
  /** Seconds, 60 or more. */
  refreshAfter?: number;
  status?: Status;
  /** Handed back next time (`ask.state`). */
  state?: unknown;
  pinned?: Child;
  /** Pages to send along, so they open at once: `{ 'story/12': page(…) }`. Up to 10. */
  pages?: Record<string, Element>;
  /** After a tap: `back`, `start`, or a page to go to. */
  go?: string;
  /** After a tap: settings to change, by key. For one that's a list, all of it: `[option('nrl', 'NRL')]`. */
  save?: Record<string, Scalar | Element[]>;
}
interface Views {
  half?: Child;
  collapsed?: Child;
  expanded?: Child;
  fullscreen?: Child;
}

/** The whole card: a look for each view, or else parts after the first argument, used for every view. */
export function card(look: CardLook & Views): Element;
export function card(look: CardLook, ...parts: Child[]): Element;
export function card({ state, pages, save, pinned, half, collapsed, expanded, fullscreen, ...fields }: CardLook & Views, ...parts: Child[]): Element {
  const views = Object.entries({ pinned, half, collapsed, expanded, fullscreen }).flatMap(([name, look]) => (look === undefined ? [] : [new Element(name, {}, [look])]));
  const along = Object.entries(pages ?? {}).map(([name, made]) => new Element('page', { ...made.fields, version: null, name }, made.children));
  return new Element('card', { version: CARDKIT, ...fields }, [stateIn(state), saves(save), views, along, parts]);
}
const stateIn = (state: unknown) => (state === undefined ? null : new Element('state', {}, [JSON.stringify(state)]));

/** One of the card's pages. `title` goes next to Back. `state`: replaces the card's. */
export const page = ({ state, save, ...look }: Pick<CardLook, 'title' | 'message' | 'refreshAfter' | 'status' | 'state' | 'go' | 'save'>, ...parts: Child[]) => new Element('page', { version: CARDKIT, ...look }, [stateIn(state), saves(save), ...parts]);
/** What comes next in a `feed`. `next`: where to go on from after this; leave it out at the end. */
export const moreItems = (items: Child[], next?: Value | null) => new Element('more', { version: CARDKIT, next }, items);

// ------------------------------------------------------------------ settings

interface SettingLook {
  help?: string;
  /** Only shown while another setting is on ("alerts") or is something ("mode=train"). */
  when?: string;
}
/** Where the choices come from: `ask`, your `options` for it, which can go by the other settings; `search`, the same, by what's typed. */
interface Choices extends SettingLook {
  ask?: boolean;
  search?: boolean;
  placeholder?: string;
}
type SettingOptions = Options | Element[];
const settingOptions = (options: SettingOptions, chosen: readonly string[] = []) =>
  (Array.isArray(options) && options[0] instanceof Element ? (options as Element[]) : optionsOf(options as Options)).map((one) => (chosen.includes(String(one.fields.value)) ? new Element('option', { ...one.fields, selected: true }, one.children) : one));

/** One thing a setting can be, with more to show for it than a name. */
export const option = (value: string, label: string, look: { detail?: string; icon?: Icon; image?: string } = {}) => new Element('option', { value, ...look }, [label]);
/** What a setting can be, for its `options`. `message`: said when there's nothing. */
export const found = (options: Child[], message?: string) => new Element('options', { version: CARDKIT, message }, options);

export const setting = {
  toggle: (key: string, label: string, start: boolean, look: SettingLook = {}) => new Element('setting', { key, type: 'switch', label, default: start, ...look }),
  text: (key: string, label: string, start = '', look: SettingLook & { placeholder?: string; keyboard?: Keyboard } = {}) => new Element('setting', { key, type: 'text', label, default: start, ...look }),
  number: (key: string, label: string, start: number, look: SettingLook & Range = {}) => new Element('setting', { key, type: 'number', label, default: start, ...look }),
  choice: (key: string, label: string, options: SettingOptions, start?: string, look: Choices = {}) => new Element('setting', { key, type: 'choice', label, default: start, ...look }, settingOptions(options)),
  /** Any of several. The value is a list. */
  many: (key: string, label: string, options: SettingOptions, start: string[] = [], look: Choices = {}) => new Element('setting', { key, type: 'many', label, ...look }, settingOptions(options, start)),
  /** Theirs to add to, put in order and take from. `options` are suggestions; `typed`: anything they type can go in it. The value is a list. */
  list: (key: string, label: string, options: SettingOptions = [], start: string[] = [], look: Choices & { typed?: boolean; max?: number } = {}) => new Element('setting', { key, type: 'list', label, ...look }, settingOptions(options, start)),
  /** "07:30", or empty. */
  time: (key: string, label: string, start = '', look: SettingLook = {}) => new Element('setting', { key, type: 'time', label, default: start, ...look }),
  /** "2026-12-25", or empty. */
  date: (key: string, label: string, start = '', look: SettingLook = {}) => new Element('setting', { key, type: 'date', label, default: start, ...look }),
  /** Sends `action` to the card, or opens one of its pages. `button`: what's on it. */
  button: (label: string, does: Pick<Tap, 'action' | 'value' | 'open'>, look: SettingLook & { button?: string; confirm?: string; danger?: boolean } = {}) => new Element('setting', { type: 'button', label, ...does, ...look }),
  section: (label: string, look: Pick<SettingLook, 'when'> = {}) => new Element('setting', { type: 'section', label, ...look }),
  note: (words: string, look: Pick<SettingLook, 'when'> = {}) => new Element('setting', { type: 'note', label: words, ...look }),
};

/** Settings to change along with an answer to a tap. */
const saves = (save: Record<string, Scalar | Element[]> = {}) => Object.entries(save).map(([key, value]) => (Array.isArray(value) ? new Element('setting', { key }, value) : new Element('setting', { key, value })));

// ------------------------------------------------------------------ At a Glance

export const glanceItem = (id: string, title: string, words?: Child, look: { icon?: Icon; at?: number; until?: number; button?: string; action?: string; value?: Value; open?: string } = {}) => new Element('item', { id, title, ...look }, [words]);

// ------------------------------------------------------------------ stored data

/** One thing you keep. `size`: bytes, if you know. `clear: false`: it can't be erased from Leaf. */
export const storedItem = (id: string, title: string, words?: Child, look: { size?: number; clear?: boolean } = {}) => new Element('item', { id, title, ...look }, [words]);

// ------------------------------------------------------------------ access keys

const LABEL = { request: 'leaf1 request', answer: 'leaf1 answer ' };
const NONCE = 12;
/** A sealed question this old, or already seen, isn't answered: someone may be playing back what they overheard. */
const OLDEST_MS = 5 * 60_000;

const bytesOf = (text: string) => new TextEncoder().encode(text);
function joined(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const all = new Uint8Array(parts.reduce((size, part) => size + part.length, 0));
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.length;
  }
  return all;
}
const secretOf = (key: string) => crypto.subtle.importKey('raw', Uint8Array.from(atob(key.slice(-43).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)), 'AES-GCM', false, ['encrypt', 'decrypt']);
const KEY = /^leaf1_([a-z0-9-]{1,32})_[A-Za-z0-9_-]{43}$/;

/** A new access key for one person. `id` is your own name for them, which isn't secret; the whole key is. */
export function makeKey(id: string): string {
  const secret = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const key = `leaf1_${id}_${secret}`;
  if (!KEY.test(key)) throw new Error('A key’s name can only have small letters, digits and -');
  return key;
}

/** Leaf's half, for trying a server out: seals a question, and opens the answer to it. */
export async function sealed(key: string, to: string, request: object, time = Date.now()) {
  const secret = await secretOf(key);
  const nonce = crypto.getRandomValues(new Uint8Array(NONCE));
  const inside = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce, additionalData: bytesOf(LABEL.request) }, secret, bytesOf(JSON.stringify({ ...request, to, time })));
  return {
    headers: { 'Content-Type': 'application/leaf-sealed', 'Leaf-Key': KEY.exec(key)?.[1] ?? '' },
    body: joined(nonce, new Uint8Array(inside)),
    open: async (answer: Uint8Array) =>
      new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: answer.slice(0, NONCE), additionalData: joined(bytesOf(LABEL.answer), nonce) }, secret, answer.slice(NONCE))),
  };
}

/** Why a question isn't answered, as an http status. */
class Refused extends Error {
  constructor(readonly status: 401 | 403 | 404 | 409) {
    super(`Refused (${status})`);
  }
}

/** Throw this for a card, or a part of one, that isn't for this person. */
export const notForYou = () => new Refused(403);

// ------------------------------------------------------------------ answering Leaf

/** What Leaf sent. */
export interface Ask<State = unknown> {
  /** The CardKit version the Leaf that's asking has. */
  cardkit: number;
  /** The page that's asked for, or was tapped; null: the card itself. */
  page: string | null;
  /** Whose access key it came with; null: nobody's. */
  person: string | null;
  /** In `stored`: what to erase first, by the ids you gave. Empty when Leaf only wants to know. */
  clear: string[];
  /** Null unless something was tapped (or said). */
  action: string | null;
  value: string | number | boolean | null;
  /** What was typed, or what filled a phrase's blanks. */
  inputs: Record<string, string>;
  /** A `many` or `list` one is a list. */
  settings: Record<string, any>;
  /** What you last gave `card()`; null the first time. */
  state: State | null;
  /** A random id for this one card. */
  card: string;
}

type Answer<T> = T | Promise<T>;
interface Said {
  phrases: string[];
  label: string;
  /** Asked before it's done. */
  confirm?: string;
  /** What Leaf should say, and lines under it. */
  run: (ask: Ask) => Answer<string | string[]>;
}
interface CardOptions {
  title: string;
  icon?: Icon;
  about?: string;
  half?: boolean;
  settings?: Element[];
  /** What the card keeps (`storedItem`s), for Leaf's Settings → Card data. Erase what's in `ask.clear` first. */
  stored?: (ask: Ask) => Answer<Child[]>;
  /** The card's pages, by the first part of their names: `story` draws "story/12", with `id` "12". Null: there's no such page. */
  pages?: Record<string, (ask: Ask, id: string) => Answer<Element | null>>;
  /** What comes next in each `feed`, by its id. `from`: its `more`, or the last `next`. */
  more?: Record<string, (ask: Ask, from: string) => Answer<Element>>;
  /** What a setting can be, by its key, for those with `ask` or `search`. `query`: what's been typed. */
  options?: Record<string, (ask: Ask, query: string) => Answer<Element>>;
  /** Usually an empty list. */
  glance?: (ask: Ask) => Answer<Child[]>;
  /** What can be said to Leaf Assistant, by your own name for each. */
  assistant?: Record<string, Said>;
}

type Drawn = CardOptions & { draw: (ask: Ask) => Answer<Element> };

export class Cards {
  private readonly cards = new Map<string, Drawn>();
  private readonly done = new Set<string>();

  private readonly seen = new Map<string, number>();
  private readonly base: string;
  private readonly image: string | null;
  private readonly cardkit: number;
  private readonly keyOf: ((id: string) => Answer<string | null | undefined>) | null;
  private readonly picture: ((src: string, person: string | null) => Answer<Uint8Array | null>) | null;

  constructor(
    readonly name: string,
    options: {
      /** A small square picture of your own, on this server ("/icon.png"). Leaf shows it with the name, beside your address. */
      image?: string;
      /** The path in the address you add, if any: "/leaf". */
      base?: string;
      /** The CardKit your cards need, if you've used nothing newer: a Leaf that has it keeps them on. */
      cardkit?: number;
      /** The access keys you've given out (`makeKey`), or how to look one up by its name. With this, nobody without one gets anything, not even the list of cards (so an empty list lets nobody in). */
      keys?: string[] | ((id: string) => Answer<string | null | undefined>);
      /** The bytes of a picture your cards show, for people with a key: those come through here, encrypted. */
      picture?: (src: string, person: string | null) => Answer<Uint8Array | null>;
    } = {},
  ) {
    const { base = '', image = null, cardkit = CARDKIT, keys, picture } = options;
    this.cardkit = cardkit;
    this.base = base;
    this.image = image;
    this.picture = picture ?? null;
    if (Array.isArray(keys)) {
      const known = new Map(keys.map((key) => [KEY.exec(key)?.[1], key]));
      if (known.has(undefined) || known.size < keys.length) throw new Error('Each access key has to be a whole one from makeKey, with a name of its own');
      this.keyOf = (id) => known.get(id);
    } else this.keyOf = keys ?? null;
  }

  card(kind: string, options: CardOptions, draw: (ask: Ask) => Answer<Element>): this {
    if (!/^[A-Za-z0-9_-]+$/.test(kind)) throw new Error('A card’s kind can only have letters, digits, - and _');
    this.cards.set(kind, { ...options, draw });
    return this;
  }

  /** The XML for one of Leaf's questions, or null if there's nothing at that address. `person`: whose key it came with. */
  async answer(path: string, sent: Record<string, any>, person: string | null = null): Promise<string | null> {
    const [kind = '', part, more] = path.replace(/^\/+|\/+$/g, '').split('/');
    if (person === null && this.keyOf) throw new Refused(401);
    if (!kind) {
      const list = [...this.cards].map(([name, { title, icon, about, half, settings, glance, assistant, stored }]) => new Element('card', { kind: name, title, icon, about, half, ataglance: glance ? true : null, assistant: assistant ? true : null, data: stored ? true : null }, settings));
      return new Element('cards', { version: this.cardkit, name: this.name, image: this.image }, list).toString();
    }
    const card = this.cards.get(kind);
    if (!card || more !== undefined) return null;
    const { event } = sent;
    const ask: Ask = { cardkit: Number(sent.version) || 1, page: typeof sent.page === 'string' ? sent.page : null, person, clear: Array.isArray(sent.clear) ? sent.clear.map(String) : [], action: event?.action ?? sent.action ?? null, value: event?.value ?? null, inputs: event?.inputs ?? sent.inputs ?? {}, settings: sent.settings ?? {}, state: readState(sent.state), card: sent.card ?? '' };
    // Try again sends the same id: it's been done, so only show how things are now.
    if (!event?.id) return this.part(card, part, sent, ask);
    if (this.done.has(event.id)) {
      ask.action = null;
      return this.part(card, part, sent, ask);
    }
    this.done.add(event.id);
    if (this.done.size > 500) this.done.delete(this.done.values().next().value as string);
    try {
      return await this.part(card, part, sent, ask);
    } catch (problem) {
      // It wasn't done after all.
      this.done.delete(event.id);
      throw problem;
    }
  }

  private async part(card: Drawn, part: string | undefined, sent: Record<string, any>, ask: Ask): Promise<string | null> {
    const made = await this.make(card, part, sent, ask);
    return made && new Element(made.tag, { ...made.fields, version: this.cardkit }, made.children).toString();
  }

  private async make(card: Drawn, part: string | undefined, sent: Record<string, any>, ask: Ask): Promise<Element | null> {
    if (part === undefined) return await card.draw(ask);
    if (part === 'page' && ask.page !== null) {
      const [name, ...rest] = ask.page.split('/');
      const draw = card.pages && Object.hasOwn(card.pages, name) ? card.pages[name] : null;
      return (await draw?.(ask, rest.join('/'))) ?? page({ status: 'error', message: 'This page isn’t there any more.' });
    }
    if (part === 'options' && card.options && Object.hasOwn(card.options, String(sent.key))) return await card.options[String(sent.key)](ask, String(sent.query ?? ''));
    if (part === 'more' && card.more && Object.hasOwn(card.more, String(sent.list))) return await card.more[String(sent.list)](ask, String(sent.from));
    if (part === 'ataglance' && card.glance) return new Element('ataglance', {}, await card.glance(ask));
    if (part === 'data' && card.stored) return new Element('data', {}, await card.stored(ask));
    if (part !== 'assistant' || !card.assistant) return null;
    if (sent.ask === 'actions') {
      return new Element(
        'assistant',
        {},
        Object.entries(card.assistant).map(([id, { label, confirm, phrases }]) => new Element('action', { id, label, confirm }, phrases.map((phrase) => new Element('say', {}, [phrase])))),
      );
    }
    const known = ask.action !== null && Object.hasOwn(card.assistant, ask.action) ? card.assistant[ask.action] : null;
    const [say, ...lines] = [known ? await known.run(ask) : 'I don’t know how to do that any more.'].flat();
    return new Element('reply', { say }, lines.map((line) => new Element('line', {}, [line])));
  }

  /** A question sealed with someone's key. Whatever is wrong with it, all that's said is no. */
  private async answerSealed(path: string, id: string, body: Uint8Array): Promise<Response> {
    const key = await this.keyOf?.(id);
    if (!key || KEY.exec(key)?.[1] !== id) throw new Refused(401);
    const secret = await secretOf(key);
    const nonce = body.slice(0, NONCE);
    let sent: Record<string, any>;
    try {
      const inside = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce, additionalData: bytesOf(LABEL.request) }, secret, body.slice(NONCE));
      sent = JSON.parse(new TextDecoder().decode(inside));
    } catch {
      throw new Refused(401);
    }
    const now = Date.now();
    for (const [old, at] of this.seen) if (now - at > 2 * OLDEST_MS) this.seen.delete(old);
    const once = `${id} ${nonce}`;
    if (sent.to !== path || !(Math.abs(now - sent.time) <= OLDEST_MS) || this.seen.has(once)) throw new Refused(409);
    this.seen.set(once, now);

    const answer = sent.ask === 'picture' && path === '' ? await this.picture?.(String(sent.src), id) : await this.answer(path, sent, id);
    if (answer === null || answer === undefined) throw new Refused(404);
    const fresh = crypto.getRandomValues(new Uint8Array(NONCE));
    const inside = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: fresh, additionalData: joined(bytesOf(LABEL.answer), nonce) }, secret, typeof answer === 'string' ? bytesOf(answer) : new Uint8Array(answer));
    return new Response(joined(fresh, new Uint8Array(inside)), { headers: { 'Content-Type': 'application/leaf-sealed' } });
  }

  /** Answers a web Request. */
  readonly fetch = async (request: Request): Promise<Response> => {
    if (request.method !== 'POST') return new Response('Cards for Leaf. Add this address in Leaf.\n');
    const { pathname } = new URL(request.url);
    try {
      if (!pathname.startsWith(this.base)) throw new Refused(404);
      const path = pathname.slice(this.base.length).replace(/^\/+|\/+$/g, '');
      const id = request.headers.get('Leaf-Key');
      if (id !== null) return await this.answerSealed(path, id, new Uint8Array(await request.arrayBuffer()));
      const xml = await this.answer(path, (await request.json()) as Record<string, any>);
      return xml === null ? new Response('No card here.\n', { status: 404 }) : new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
    } catch (problem) {
      if (problem instanceof Refused) return new Response('No.\n', { status: problem.status });
      console.error(pathname, problem);
      return new Response('Something went wrong. The server’s own log says what.\n', { status: 500 });
    }
  };
}

function readState(state: unknown): unknown {
  try {
    return typeof state === 'string' ? JSON.parse(state) : null;
  } catch {
    return null;
  }
}
