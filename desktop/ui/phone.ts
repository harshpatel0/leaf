import { create } from 'zustand';

import { useBackgroundStore } from '@/data/backgroundStore';
import { useRootStore, type RootCard } from '@/data/rootStore';
import { useUiStore } from '@/data/uiStore';
import { sameData, type DeskAnswer, type DeskCard, type DeskLook, type DeskNotification, type DeskPermission, type DeskPhoneStatus, type ToDesk } from '@/desk/format';
import { cardTitle } from '@/root/registry';

import { host, type DeskEvent, type Phone } from './host';
import { justUsed } from './web';

type Data = Record<string, unknown>;

/** Changes to one card that the phone hasn't agreed to yet. */
interface Draft {
  /** The card's stamp when the first of these was made. */
  base: number;
  /** The changed fields, and what was in them before. */
  values: Data;
  was: Data;
  /** On its way to the phone. One at a time for each card, so they can't overtake each other. */
  sent: { id: string; values: Data; was: Data } | null;
  /** The phone changed the same thing, and you haven't said which to keep. */
  clashed: boolean;
}

interface PhoneView {
  started: boolean;
  phones: Phone[];
  /** The one whose cards are shown. */
  phone: string | null;
  /** What the phone lets this computer do. */
  may: DeskPermission[];
  /** Null while it isn't connected. */
  status: DeskPhoneStatus | null;
  /** Newest first. Kept in memory only, and only while connected. */
  notifications: DeskNotification[];
  /** When these cards came, if they're from last time. */
  keptAt: number | null;
  /** LeafDesk can't work at all, and why. */
  broken: string | null;
  /** Something to tell you, once. */
  notice: string | null;
  /** Cards changed in both places. */
  clashes: { card: string; title: string }[];
}

export const usePhone = create<PhoneView>()(() => ({
  started: false, phones: [], phone: null, may: [], status: null, notifications: [], keptAt: null, broken: null, notice: null, clashes: [],
}));

const SEND_AFTER = 400;

/** The cards as the phone last sent them. The stores hold these with your unsent changes on top. */
const cards = new Map<string, DeskCard>();
const drafts = new Map<string, Draft>();
let order: string[] = [];
let look: DeskLook | null = null;
/** Connected, and everything the phone has is here. */
let synced = false;
/** The stores are being filled from here, so a change in them isn't yours. */
let drawing = false;
let keeping: ReturnType<typeof setTimeout> | undefined;

export const isConnected = ({ phones, phone }: PhoneView): boolean => phones.some((p) => p.id === phone && p.connected);

const tell = (notice: string) => usePhone.setState({ notice });

function draw() {
  const shown = new Map(useRootStore.getState().cards.map((card) => [card.id, card]));
  drawing = true;
  useRootStore.setState({
    cards: order.flatMap((id): RootCard[] => {
      const card = cards.get(id);
      if (!card) return [];
      const draft = drafts.get(id);
      // Folding a card is this computer's own business.
      const collapsed = shown.get(id)?.collapsed ?? card.collapsed;
      return [{ ...card, collapsed, data: draft ? { ...card.data, ...draft.sent?.values, ...draft.values } : card.data }];
    }),
  });
  drawing = false;
  usePhone.setState({ clashes: [...drafts].filter(([, d]) => d.clashed).map(([id]) => ({ card: id, title: titleOf(id) })) });
}

const titleOf = (id: string) => {
  const card = cards.get(id);
  return card ? cardTitle(card) : 'A card';
};

function dress(next: DeskLook) {
  look = next;
  const { seed, ...ui } = next;
  useUiStore.setState(ui);
  useBackgroundStore.setState({ seed });
}

/** Ticking a task is small enough to wait for the phone to come back. Anything more could go stale. */
function onlyTicks(type: string, before: Data, after: Data): boolean {
  if (type !== 'todo') return false;
  const plain = (data: Data) => JSON.stringify(data, (key, value: unknown) => (key === 'done' || key === 'alarmId' ? undefined : value));
  return plain(before) === plain(after);
}

/** Your change to a card. False when it can't be made. */
function change(card: RootCard, before: Data, fields: string[]): boolean {
  const view = usePhone.getState();
  if (!view.may.includes('edit')) {
    tell('This computer can only look at cards. You can change that on your phone, in Leaf’s settings under LeafDesk.');
    return false;
  }
  if (!isConnected(view) && !onlyTicks(card.type, before, card.data)) {
    tell('Your phone isn’t connected, so that change wasn’t made.');
    return false;
  }
  let draft = drafts.get(card.id);
  if (!draft) {
    draft = { base: cards.get(card.id)?.updatedAt ?? 0, values: {}, was: {}, sent: null, clashed: false };
    drafts.set(card.id, draft);
  }
  for (const field of fields) {
    if (!(field in draft.was)) draft.was[field] = before[field];
    draft.values[field] = card.data[field];
  }
  setTimeout(() => flush(card.id), SEND_AFTER);
  return true;
}

function flush(id: string) {
  const draft = drafts.get(id);
  const { phone } = usePhone.getState();
  if (!draft || !phone || !synced || draft.sent || draft.clashed) return;
  const { values, was, base } = draft;
  const fields = Object.keys(values);
  if (fields.length === 0) return;
  const sent = { id: crypto.randomUUID(), values, was };
  draft.sent = sent;
  draft.values = {};
  draft.was = {};
  const set = Object.fromEntries(fields.filter((f) => values[f] !== undefined).map((f) => [f, values[f]]));
  // Not sent after all? Then the phone has just gone, and `takeBack` keeps the change for when it returns.
  void host.send(phone, { t: 'edit', id: sent.id, card: id, set, unset: fields.filter((f) => values[f] === undefined), base, was });
}

/** What was on its way waits again: the phone may or may not have heard it. */
function takeBack(draft: Draft) {
  if (!draft.sent) return;
  draft.values = { ...draft.sent.values, ...draft.values };
  draft.was = { ...draft.was, ...draft.sent.was };
  draft.sent = null;
}

/** "What do you want to keep?" */
export function settle(card: string, keep: 'phone' | 'computer') {
  const draft = drafts.get(card);
  const theirs = cards.get(card);
  if (!draft || !theirs) return;
  if (keep === 'phone') {
    drafts.delete(card);
  } else {
    draft.clashed = false;
    draft.base = theirs.updatedAt;
    draft.was = Object.fromEntries(Object.keys(draft.values).map((field) => [field, theirs.data[field]]));
    flush(card);
  }
  draw();
}

function hear(message: ToDesk) {
  if (message.t === 'hello') {
    const { may } = message;
    usePhone.setState((view) => ({ may, notifications: may.includes('notifications') ? view.notifications : [] }));
    if (!may.includes('notifications')) heardNotifications = false;
    void host.shareCopies(may.includes('clipboard'));
    dress(message.look);
    keepSoon();
  } else if (message.t === 'cards') {
    order = message.order;
    const here = new Set(order);
    for (const card of message.changed) cards.set(card.id, card);
    for (const id of cards.keys()) if (!here.has(id)) cards.delete(id);
    for (const [id, draft] of drafts) {
      const card = cards.get(id);
      if (!card) {
        drafts.delete(id);
        tell('A card you were changing was deleted on your phone.');
      } else if (!synced) {
        // Back again: the phone may have got this before it went.
        for (const field of Object.keys(draft.values)) {
          if (sameData(card.data[field], draft.values[field])) {
            delete draft.values[field];
            delete draft.was[field];
          }
        }
        if (Object.keys(draft.values).length === 0) drafts.delete(id);
      }
    }
    synced = true;
    usePhone.setState({ keptAt: null });
    draw();
    for (const id of drafts.keys()) flush(id);
    keepSoon();
  } else if (message.t === 'phone') {
    usePhone.setState({ status: message.status });
  } else if (message.t === 'notifications') {
    hearNotifications(message.order, message.changed);
  } else if (message.t === 'clip') {
    void host.copy(message.text);
  } else if (message.t === 'notice') {
    tell(message.message);
  } else if (message.t === 'result') {
    const found = [...drafts].find(([, d]) => d.sent?.id === message.id);
    if (!found) return;
    const [id, draft] = found;
    if (message.ok) {
      draft.sent = null;
      if (Object.keys(draft.values).length === 0) drafts.delete(id);
      else flush(id);
    } else if (message.clash) {
      takeBack(draft);
      draft.clashed = true;
    } else {
      drafts.delete(id);
      tell(`${titleOf(id)}: ${message.message}.`);
    }
    draw();
  }
}

/** Whether the phone's first list since connecting has come. What was already there isn't news. */
let heardNotifications = false;

function hearNotifications(order: string[], changed: DeskNotification[]) {
  const before = new Map(usePhone.getState().notifications.map((n) => [n.key, n]));
  const now = new Map(before);
  for (const n of changed) now.set(n.key, n);
  usePhone.setState({ notifications: order.flatMap((key) => now.get(key) ?? []) });
  if (heardNotifications && !document.hasFocus()) {
    for (const n of changed) {
      // Changed without anything new in it (a button came or went)? Then it's not news either.
      const old = before.get(n.key);
      if (old && (old.time >= n.time || (old.title === n.title && old.text === n.text))) continue;
      void host.notify(n.title ? `${n.app}: ${n.title}` : n.app, n.text);
    }
  }
  heardNotifications = true;
}

/** Nothing of the phone's but its cards outlasts the connection. */
function goQuiet() {
  heardNotifications = false;
  usePhone.setState({ status: null, notifications: [] });
  void host.shareCopies(false);
}

/** So the cards can be seen while the phone is away. */
function keepSoon() {
  clearTimeout(keeping);
  const { phone } = usePhone.getState();
  keeping = setTimeout(() => {
    if (phone && synced && phone === usePhone.getState().phone) {
      void host.keep(phone, JSON.stringify({ at: Date.now(), look, may: usePhone.getState().may, cards: order.map((id) => cards.get(id)) }));
    }
  }, 2000);
}

export async function show(phone: string | null) {
  clearTimeout(keeping);
  cards.clear();
  drafts.clear();
  order = [];
  synced = false;
  goQuiet();
  usePhone.setState({ phone, may: [], keptAt: null, notice: null });
  draw();
  if (!phone) return;
  // Asked for first: if it's connected, its cards may well beat the kept ones here.
  void host.send(phone, { t: 'refresh' });
  const kept = await host.cached(phone).catch(() => null);
  if (!kept || synced || usePhone.getState().phone !== phone) return;
  const last = JSON.parse(kept) as { at: number; look: DeskLook | null; may: DeskPermission[]; cards: DeskCard[] };
  order = last.cards.map((card) => card.id);
  for (const card of last.cards) cards.set(card.id, card);
  if (last.look) dress(last.look);
  usePhone.setState({ keptAt: last.at, may: last.may });
  draw();
}

async function onEvent(event: DeskEvent) {
  if (event.event === 'copied') {
    const { phone, may } = usePhone.getState();
    if (phone && may.includes('clipboard')) void host.send(phone, { t: 'clip', text: event.text });
    return;
  }
  if (event.event === 'message') {
    if (event.phone === usePhone.getState().phone) hear(event.message);
    return;
  }
  const phones = await host.phones();
  usePhone.setState({ phones });
  const { phone } = usePhone.getState();
  if (event.event === 'unpaired') {
    if (event.phone === phone) await show(phones[0]?.id ?? null);
  } else if (event.phone !== phone) {
    if (event.event === 'paired' || !phone) await show(event.phone);
  } else if (event.event === 'connected') {
    // Its first messages may have come before this was up to date.
    void host.send(phone, { t: 'refresh' });
  } else if (event.event === 'disconnected') {
    synced = false;
    goQuiet();
    drafts.forEach(takeBack);
    usePhone.setState({ keptAt: Date.now() });
  }
}

/** Your changes to the cards, from Leaf's own store, which the card code writes to as it does on the phone. */
function watch(now: RootCard[], before: RootCard[]) {
  const old = new Map(before.map((card) => [card.id, card]));
  let undo = now.length !== before.length || now.some((card, i) => card.id !== before[i].id);
  for (const card of now) {
    const was = old.get(card.id);
    if (!was || was === card) continue;
    if (card.group !== was.group || card.deactivated !== was.deactivated) undo = true;
    if (card.data === was.data || !justUsed()) continue;
    // Alarms belong to the phone, which sets its own to fit.
    const fields = [...new Set([...Object.keys(card.data), ...Object.keys(was.data)])].filter(
      (field) => field !== 'alarmId' && !sameData(card.data[field], was.data[field]),
    );
    if (fields.length > 0 && !change(card, was.data, fields)) undo = true;
  }
  if (undo) {
    if (now.length !== before.length) tell('Cards are added, moved and deleted on your phone.');
    queueMicrotask(draw);
  }
}

export async function start() {
  useRootStore.subscribe((state, before) => {
    if (!drawing && state.cards !== before.cards) watch(state.cards, before.cards);
  });
  try {
    // One after another, in the order they happened.
    let last: Promise<void> = Promise.resolve();
    await host.listen((event) => {
      last = last.then(() => onEvent(event)).catch((e: unknown) => console.error(e));
    });
    const phones = await host.phones();
    usePhone.setState({ phones, started: true });
    await show((phones.find((p) => p.connected) ?? phones[0])?.id ?? null);
  } catch (e) {
    usePhone.setState({ broken: String(e) });
  }
}

/** Dismisses a notification on the phone, replies to it, or presses one of its buttons. It says so if it couldn't. */
export function answer(asked: DeskAnswer) {
  const { phone } = usePhone.getState();
  if (phone) void host.send(phone, asked);
}
