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

export type Tone = 'normal' | 'muted' | 'accent' | 'good' | 'warning' | 'bad';
export type Style = 'body' | 'big' | 'title' | 'small' | 'mono';
export type Size = 'small' | 'medium' | 'large';
export type Gap = 'none' | 'small' | 'medium' | 'large';
type Align = 'start' | 'centre' | 'end' | 'spread';
type Value = string | number;
/** What tapping it sends: your own name for it, and anything to go with it. */
interface Tap {
  action?: string;
  value?: Value;
}
type Options = Record<string, string> | readonly string[];

const optionsOf = (options: Options) =>
  Array.isArray(options) ? options.map((name: string) => new Element('option', { value: name }, [name])) : Object.entries(options).map(([value, name]) => new Element('option', { value }, [name]));

export const text = (words: Child, look: { style?: Style; tone?: Tone; bold?: boolean; strike?: boolean; align?: 'start' | 'centre' | 'end'; lines?: number; grow?: boolean } = {}) => new Element('text', { ...look }, [words]);
export const icon = (name: string, look: { size?: Size; tone?: Tone } = {}) => new Element('icon', { name, ...look });
export const badge = (words: Child, look: { tone?: Tone } = {}) => new Element('badge', { ...look }, [words]);
export const row = (look: { gap?: Gap; align?: Align; wrap?: boolean; grow?: boolean } & Tap, ...children: Child[]) => new Element('row', { ...look }, children);
export const column = (look: { gap?: Gap; align?: Align; grow?: boolean } & Tap, ...children: Child[]) => new Element('column', { ...look }, children);
export const grid = (look: { columns?: 1 | 2 | 3 | 4; gap?: Gap }, ...children: Child[]) => new Element('grid', { ...look }, children);
export const box = (look: { tone?: Tone } & Tap, ...children: Child[]) => new Element('box', { ...look }, children);
export const stat = (label: string, value: Value, look: { change?: Value; tone?: Tone; icon?: string } = {}) => new Element('stat', { label, value, ...look });
/** `value`: 0 to 1. */
export const progress = (value: number, look: { tone?: Tone } = {}) => new Element('progress', { value, ...look });
/** `value`: 0 to 1. */
export const ring = (value: number, words?: Child, look: { label?: string; size?: Size; tone?: Tone } = {}) => new Element('ring', { value, ...look }, [words]);
export const chart = (values: number[], { labels, ...look }: { type?: 'line' | 'bars'; labels?: Value[]; min?: number; max?: number; size?: Size; tone?: Tone; alt?: string } = {}) =>
  new Element('chart', { values: values.join(','), labels: labels?.map((label) => String(label).replaceAll(',', ' ')).join(','), ...look });
export const time = (at: Date | number, look: { show?: 'countdown' | 'ago' | 'clock'; style?: Style; tone?: Tone } = {}) => new Element('time', { at: Number(at), ...look });
export const image = (src: string, alt: string, look: { srcDark?: string; shape?: 'card' | 'round' | 'plain'; ratio?: number } & Tap = {}) => new Element('image', { src, alt, ...look });
/** A list, of `item`s. */
export const list = (...items: Child[]) => new Element('list', {}, items);
export const item = (title: Child, look: { detail?: Value; trailing?: Value; icon?: string; image?: string; checked?: boolean; progress?: number; badge?: string; tone?: Tone } & Tap = {}) => new Element('item', { ...look }, [title]);
export const button = (label: Child, action: string, look: { value?: Value; icon?: string; kind?: 'plain' | 'main' | 'danger'; confirm?: string } = {}) => new Element('button', { action, ...look }, [label]);
export const toggle = (label: Child, action: string, on: boolean) => new Element('switch', { action, on }, [label]);
export const choice = (action: string, options: Options, value: string | undefined, look: { label?: string } = {}) => new Element('choice', { action, value, ...look }, optionsOf(options));
interface Range {
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
}
export const slider = (label: Child, action: string, value: number, look: Range = {}) => new Element('slider', { action, value, ...look }, [label]);
export const stepper = (label: Child, action: string, value: number, look: Range = {}) => new Element('stepper', { action, value, ...look }, [label]);
/** Somewhere to type. What's typed comes back in `ask.inputs[id]`. */
export const input = (id: string, look: { label?: string; placeholder?: string; value?: string; action?: string; keyboard?: 'text' | 'number' | 'email' | 'url'; lines?: number; grow?: boolean } = {}) => new Element('input', { id, ...look });
export const link = (words: Child, url: string) => new Element('link', { url }, [words]);
export const divider = () => new Element('divider');

interface CardLook {
  summary?: string;
  title?: string;
  /** A short toast after a tap. */
  message?: string;
  /** Seconds, 60 or more. */
  refreshAfter?: number;
  status?: 'ok' | 'needs_setup' | 'error';
  /** Handed back next time (`ask.state`). */
  state?: unknown;
  pinned?: Child;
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
export function card({ state, pinned, half, collapsed, expanded, fullscreen, ...fields }: CardLook & Views, ...parts: Child[]): Element {
  const views = Object.entries({ pinned, half, collapsed, expanded, fullscreen }).flatMap(([name, look]) => (look === undefined ? [] : [new Element(name, {}, [look])]));
  return new Element('card', { version: 1, ...fields }, [state === undefined ? null : new Element('state', {}, [JSON.stringify(state)]), views, parts]);
}

// ------------------------------------------------------------------ settings

interface SettingLook {
  help?: string;
}
export const setting = {
  toggle: (key: string, label: string, start: boolean, look: SettingLook = {}) => new Element('setting', { key, type: 'switch', label, default: start, ...look }),
  text: (key: string, label: string, start = '', look: SettingLook & { placeholder?: string } = {}) => new Element('setting', { key, type: 'text', label, default: start, ...look }),
  number: (key: string, label: string, start: number, look: SettingLook & Omit<Range, 'unit'> = {}) => new Element('setting', { key, type: 'number', label, default: start, ...look }),
  choice: (key: string, label: string, options: Options, start?: string, look: SettingLook = {}) => new Element('setting', { key, type: 'choice', label, default: start, ...look }, optionsOf(options)),
};

// ------------------------------------------------------------------ At a Glance

export const glanceItem = (id: string, title: string, words?: Child, look: { icon?: string; at?: number; until?: number; button?: string } & Tap = {}) => new Element('item', { id, title, ...look }, [words]);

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
  /** Whose access key it came with; null: nobody's. */
  person: string | null;
  /** In `stored`: what to erase first, by the ids you gave. Empty when Leaf only wants to know. */
  clear: string[];
  /** Null unless something was tapped (or said). */
  action: string | null;
  value: string | number | boolean | null;
  /** What was typed, or what filled a phrase's blanks. */
  inputs: Record<string, string>;
  settings: Record<string, string | number | boolean>;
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
  icon?: string;
  about?: string;
  half?: boolean;
  settings?: Element[];
  /** False: anyone can have this card. Otherwise, once you give out keys, it takes one. */
  login?: boolean;
  /** What the card keeps (`storedItem`s), for Leaf's Settings → Card data. Erase what's in `ask.clear` first. */
  stored?: (ask: Ask) => Answer<Child[]>;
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
  private readonly keyOf: ((id: string) => Answer<string | null | undefined>) | null;
  private readonly picture: ((src: string, person: string | null) => Answer<Uint8Array | null>) | null;

  constructor(
    readonly name: string,
    options: {
      /** The path in the address you add, if any: "/leaf". */
      base?: string;
      /** The access keys you've given out (`makeKey`), or how to look one up by its name. With any, every card takes one unless it's `login: false`. */
      keys?: string[] | ((id: string) => Answer<string | null | undefined>);
      /** The bytes of a picture your cards show, for people with a key: those come through here, encrypted. */
      picture?: (src: string, person: string | null) => Answer<Uint8Array | null>;
    } = {},
  ) {
    const { base = '', keys, picture } = options;
    this.base = base;
    this.picture = picture ?? null;
    if (Array.isArray(keys)) {
      const known = new Map(keys.map((key) => [KEY.exec(key)?.[1], key]));
      if (known.has(undefined) || known.size < keys.length) throw new Error('Each access key has to be a whole one from makeKey, with a name of its own');
      this.keyOf = (id) => known.get(id);
    } else this.keyOf = keys ?? null;
  }

  private locked = (card: CardOptions) => card.login ?? this.keyOf !== null;

  card(kind: string, options: CardOptions, draw: (ask: Ask) => Answer<Element>): this {
    if (!/^[A-Za-z0-9_-]+$/.test(kind)) throw new Error('A card’s kind can only have letters, digits, - and _');
    this.cards.set(kind, { ...options, draw });
    return this;
  }

  /** The XML for one of Leaf's questions, or null if there's nothing at that address. `person`: whose key it came with. */
  async answer(path: string, sent: Record<string, any>, person: string | null = null): Promise<string | null> {
    const [kind = '', part, more] = path.replace(/^\/+|\/+$/g, '').split('/');
    if (!kind) {
      if (person === null && this.cards.size > 0 && [...this.cards.values()].every(this.locked)) throw new Refused(401);
      const list = [...this.cards].map(([name, { title, icon, about, half, settings, glance, assistant, stored, login }]) => new Element('card', { kind: name, title, icon, about, half, ataglance: glance ? true : null, assistant: assistant ? true : null, data: stored ? true : null, login: this.locked({ title, login }) ? true : null }, settings));
      return new Element('cards', { version: 1, name: this.name }, list).toString();
    }
    const card = this.cards.get(kind);
    if (!card || more !== undefined) return null;
    if (person === null && this.locked(card)) throw new Refused(401);
    const { event } = sent;
    const ask: Ask = { person, clear: Array.isArray(sent.clear) ? sent.clear.map(String) : [], action: event?.action ?? sent.action ?? null, value: event?.value ?? null, inputs: event?.inputs ?? sent.inputs ?? {}, settings: sent.settings ?? {}, state: readState(sent.state), card: sent.card ?? '' };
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
    if (part === undefined) return (await card.draw(ask)).toString();
    if (part === 'ataglance' && card.glance) return new Element('ataglance', { version: 1 }, await card.glance(ask)).toString();
    if (part === 'data' && card.stored) return new Element('data', { version: 1 }, await card.stored(ask)).toString();
    if (part !== 'assistant' || !card.assistant) return null;
    if (sent.ask === 'actions') {
      return new Element(
        'assistant',
        { version: 1 },
        Object.entries(card.assistant).map(([id, { label, confirm, phrases }]) => new Element('action', { id, label, confirm }, phrases.map((phrase) => new Element('say', {}, [phrase])))),
      ).toString();
    }
    const known = ask.action !== null && Object.hasOwn(card.assistant, ask.action) ? card.assistant[ask.action] : null;
    const [say, ...lines] = [known ? await known.run(ask) : 'I don’t know how to do that any more.'].flat();
    return new Element('reply', { version: 1, say }, lines.map((line) => new Element('line', {}, [line]))).toString();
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
