import { create } from 'zustand';

import type { DeskAsk, DeskPermission, DeskQuestions, FromDesk, ToDesk } from '@/desk/format';

import type { WindowFeature } from './feature';
import { lookAgain } from './guard';
import { host, leads, type Begun, type HostEvent, type Phone } from './host';

export interface Notice {
  id: number;
  text: string;
}

interface Link {
  /** Null while it's starting. */
  begun: Begun | null;
  phones: Phone[];
  /** The one that's shown. */
  phone: string | null;
  /** What it lets this computer do. */
  may: DeskPermission[];
  /** When what's shown is from, if it isn't from now. */
  keptAt: number | null;
  /** Things to tell you, once. The latest is last. */
  notices: Notice[];
}

export const useLink = create<Link>()(() => ({ begun: null, phones: [], phone: null, may: [], keptAt: null, notices: [] }));

export const connected = ({ phones, phone }: Link = useLink.getState()): boolean => phones.some((p) => p.id === phone && p.connected);

/** Connected in a way that's up to photos, files and videos. */
export const fast = ({ phones, phone }: Link = useLink.getState()): boolean => phones.some((p) => p.id === phone && p.connected && p.fast);

/** How it's connected; null when it isn't. */
export const way = ({ phones, phone }: Link = useLink.getState()): Phone['way'] => phones.find((p) => p.id === phone)?.way ?? null;

export const may = (what: DeskPermission): boolean => useLink.getState().may.includes(what);

/** More at a time than this is too much to read. */
const MOST_NOTICES = 3;
let told = 0;

/** Said again, it's only there once, for as long as if it was new. */
export const tell = (text: string): void => useLink.setState(({ notices }) => ({ notices: [...notices.filter((n) => n.text !== text), { id: ++told, text }].slice(-MOST_NOTICES) }));

export const forgetNotice = (id: number): void => useLink.setState(({ notices }) => ({ notices: notices.filter((n) => n.id !== id) }));

/** To the phone that's shown. False when it isn't connected. */
export async function send(message: FromDesk): Promise<boolean> {
  const { phone } = useLink.getState();
  return phone !== null && host.call('send', { phone, message });
}

/** The phone's no, in words for a person. */
export class Refusal extends Error {
  constructor(
    message: string,
    /** Not to be asked again sooner than this. */
    readonly waitMs = 0,
  ) {
    super(message);
  }
}

const ANSWER_WITHIN = 30_000;
const asked = new Map<string, (reply: Extract<ToDesk, { t: 'reply' }>) => void>();

/** Asks the phone something. Fails with words for a person when it won't answer. */
export async function ask<Q extends keyof DeskQuestions>(what: Q, details: DeskQuestions[Q]['with'], within = ANSWER_WITHIN): Promise<DeskQuestions[Q]['gives']> {
  const id = crypto.randomUUID();
  const reply = new Promise<Extract<ToDesk, { t: 'reply' }>>((resolve) => {
    asked.set(id, resolve);
    setTimeout(() => resolve({ t: 'reply', id, ok: false, message: 'Your phone didn’t answer' }), within);
  });
  try {
    const sent = await send({ t: 'ask', id, what, ...details } as DeskAsk).catch((e: unknown) => {
      // It's locked on this computer.
      throw new Refusal(String(e));
    });
    if (!sent) throw new Refusal('Your phone isn’t connected');
    const said = await reply;
    if (!said.ok) throw new Refusal(said.message, said.waitMs);
    return said.value as DeskQuestions[Q]['gives'];
  } finally {
    asked.delete(id);
  }
}

const KEEP_AFTER = 2000;
let features: WindowFeature[] = [];
/** The phone has said hello since it was last away. */
let greeted = false;
let keeping: ReturnType<typeof setTimeout> | undefined;

interface Kept {
  at: number;
  may: DeskPermission[];
  features: Record<string, unknown>;
}

/** A feature has something new to keep. */
export function keepSoon(): void {
  if (!leads) return;
  clearTimeout(keeping);
  const { phone } = useLink.getState();
  keeping = setTimeout(() => {
    const now = useLink.getState();
    if (!phone || phone !== now.phone || !greeted) return;
    const kept: Kept = { at: Date.now(), may: now.may, features: Object.fromEntries(features.flatMap((f) => (f.keep ? [[f.name, f.keep()]] : []))) };
    void host.call('keep', { phone, json: JSON.stringify(kept) });
  }, KEEP_AFTER);
}

function goneQuiet() {
  greeted = false;
  asked.forEach((answered, id) => answered({ t: 'reply', id, ok: false, message: 'Your phone went away' }));
  features.forEach((f) => f.gone?.());
}

export async function show(phone: string | null): Promise<void> {
  clearTimeout(keeping);
  goneQuiet();
  features.forEach((f) => f.clear?.());
  useLink.setState({ phone, may: [], keptAt: null, notices: [] });
  if (!phone) return;
  const json = await host.call('cached', { phone }).catch(() => null);
  if (useLink.getState().phone !== phone) return;
  if (json) restore(json);
  // Asked for last, so the phone only has to send what isn't here.
  void send({ t: 'refresh' });
}

function restore(json: string) {
  const kept = JSON.parse(json) as Partial<Kept>;
  // Kept by a LeafDesk from before this shape: the phone has it all anyway.
  if (!kept.features || !kept.at) return;
  // It may have said hello meanwhile. What it says is newer.
  if (!greeted) useLink.setState({ keptAt: kept.at, may: kept.may ?? [] });
  for (const f of features) if (kept.features[f.name] !== undefined) f.restore?.(kept.features[f.name]);
}

function hear(message: ToDesk) {
  if (message.t === 'notice') return tell(message.message);
  if (message.t === 'reply') return asked.get(message.id)?.(message);
  if (message.t === 'hello') {
    greeted = true;
    useLink.setState({ may: message.may, keptAt: null });
    features.forEach((f) => f.allowed?.(message.may));
    keepSoon();
  }
  // Each handler takes its own kind of message, which is the one looked up here.
  for (const f of features) (f.hear?.[message.t] as ((said: ToDesk) => void) | undefined)?.(message);
}

async function onEvent(event: HostEvent) {
  if (event.event === 'message') {
    if (event.phone === useLink.getState().phone) hear(event.message);
    return;
  }
  for (const f of features) (f.event?.[event.event] as ((said: HostEvent) => void) | undefined)?.(event);
  // Every second, and nothing about the phones is any different.
  if (!('phone' in event) || event.event === 'directSpeed') return;

  const phones = await host.call('phones');
  useLink.setState({ phones });
  const { phone } = useLink.getState();
  if (event.event === 'unpaired') {
    if (event.phone === phone) await show(phones[0]?.id ?? null);
  } else if (event.phone !== phone) {
    if (event.event === 'paired' || !phone) await show(event.phone);
  } else if (event.event === 'connected') {
    // Its first messages may have come before this was up to date.
    void send({ t: 'refresh' });
  } else if (event.event === 'disconnected') {
    goneQuiet();
    useLink.setState({ keptAt: Date.now() });
  }
}

export async function start(all: WindowFeature[]): Promise<void> {
  features = all;
  features.forEach((f) => f.start?.());
  try {
    // One after another, in the order they happened.
    let last: Promise<void> = Promise.resolve();
    await host.listen((event) => {
      last = last.then(() => onEvent(event)).catch((e: unknown) => console.error(e));
    });
    await begin();
  } catch (e) {
    useLink.setState({ begun: { state: 'broken', why: String(e) } });
  }
}

let beginning: Promise<void> | null = null;

/** Again, once whatever was in the way has been dealt with. */
export function begin(): Promise<void> {
  beginning ??= beginNow().finally(() => (beginning = null));
  return beginning;
}

async function beginNow(): Promise<void> {
  const begun = await host.call('begin');
  // Before anything shows, so nothing locked does.
  await lookAgain();
  if (begun.state === 'ready' && useLink.getState().begun?.state !== 'ready') {
    const phones = await host.call('phones');
    useLink.setState({ phones });
    await show((phones.find((p) => p.connected) ?? phones[0])?.id ?? null);
  }
  useLink.setState({ begun });
}
