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

// ------------------------------------------------------------------ answering Leaf

/** What Leaf sent. */
export interface Ask<State = unknown> {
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
  /** Usually an empty list. */
  glance?: (ask: Ask) => Answer<Child[]>;
  /** What can be said to Leaf Assistant, by your own name for each. */
  assistant?: Record<string, Said>;
}

type Drawn = CardOptions & { draw: (ask: Ask) => Answer<Element> };

export class Cards {
  private readonly cards = new Map<string, Drawn>();
  private readonly done = new Set<string>();

  constructor(
    readonly name: string,
    /** The path in the address you add, if any: "/leaf". */
    readonly base = '',
  ) {}

  card(kind: string, options: CardOptions, draw: (ask: Ask) => Answer<Element>): this {
    if (!/^[A-Za-z0-9_-]+$/.test(kind)) throw new Error('A card’s kind can only have letters, digits, - and _');
    this.cards.set(kind, { ...options, draw });
    return this;
  }

  /** The XML for one of Leaf's questions, or null if there's nothing at that address. */
  async answer(path: string, sent: Record<string, any>): Promise<string | null> {
    const [kind = '', part, more] = path.replace(/^\/+|\/+$/g, '').split('/');
    if (!kind) {
      const list = [...this.cards].map(([name, { title, icon, about, half, settings, glance, assistant }]) => new Element('card', { kind: name, title, icon, about, half, ataglance: glance ? true : null, assistant: assistant ? true : null }, settings));
      return new Element('cards', { version: 1, name: this.name }, list).toString();
    }
    const card = this.cards.get(kind);
    if (!card || more !== undefined) return null;
    const { event } = sent;
    const ask: Ask = { action: event?.action ?? sent.action ?? null, value: event?.value ?? null, inputs: event?.inputs ?? sent.inputs ?? {}, settings: sent.settings ?? {}, state: readState(sent.state), card: sent.card ?? '' };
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

  /** Answers a web Request. */
  readonly fetch = async (request: Request): Promise<Response> => {
    if (request.method !== 'POST') return new Response('Cards for Leaf. Add this address in Leaf.\n');
    const { pathname } = new URL(request.url);
    try {
      const xml = pathname.startsWith(this.base) ? await this.answer(pathname.slice(this.base.length), (await request.json()) as Record<string, any>) : null;
      return xml === null ? new Response('No card here.\n', { status: 404 }) : new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
    } catch (problem) {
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
