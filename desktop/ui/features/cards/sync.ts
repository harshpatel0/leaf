import { create } from 'zustand';

import { useRootStore, type RootCard } from '@/data/rootStore';
import { sameData, type DeskCard, type ToDesk } from '@/desk/format';

import { connected, keepSoon, may, send, tell } from '../../link/link';
import { justUsed } from '../../web';

import { drawingFor } from './kinds';
import { forgetCard, keepSources, refreshKit, restoreSources, type KeptSources } from './sources';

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

interface CardsShown {
  /** Top to bottom, as the phone last sent them. */
  list: DeskCard[];
  /** Cards changed in both places. */
  clashes: { card: string; title: string }[];
}

export const useCards = create<CardsShown>()(() => ({ list: [], clashes: [] }));

/** What a card draws from besides its data, as src/desk/cards/kind.ts gives it. */
export const useCardExtra = (id: string): unknown => useCards((state) => state.list.find((card) => card.id === id)?.extra);

const SEND_AFTER = 400;

/** The cards as the phone last sent them. Leaf's own store holds these with your unsent changes on top. */
const cards = new Map<string, DeskCard>();
const drafts = new Map<string, Draft>();
let order: string[] = [];
/** Connected, and everything the phone has is here. */
let synced = false;
/** The store is being filled from here, so a change in it isn't yours. */
let drawing = false;

/** Leaf's store gets only cards its own code can draw: that code expects to know every type in it. */
function forLeaf(card: DeskCard, before: RootCard | undefined): RootCard {
  const { by, title: _title, summary: _summary, extra: _extra, ...own } = card;
  const draft = drafts.get(card.id);
  return {
    ...own,
    type: (by === 'kit' ? (card.type === 'app' ? 'app' : 'remote') : card.type) as RootCard['type'],
    // Folding a card is this computer's own business.
    collapsed: before?.collapsed ?? card.collapsed,
    data: draft ? { ...card.data, ...draft.sent?.values, ...draft.values } : card.data,
  };
}

function draw() {
  const before = new Map(useRootStore.getState().cards.map((card) => [card.id, card]));
  const list = order.flatMap((id) => cards.get(id) ?? []);
  drawing = true;
  useRootStore.setState({ cards: list.filter((card) => drawingFor(card).by === 'leaf').map((card) => forLeaf(card, before.get(card.id))) });
  drawing = false;
  useCards.setState({ list, clashes: [...drafts].filter(([, d]) => d.clashed).map(([id]) => ({ card: id, title: titleOf(id) })) });
}

const titleOf = (id: string) => cards.get(id)?.title ?? 'A card';

/** Ticking a task is small enough to wait for the phone to come back. Anything more could go stale. */
function onlyTicks(type: string, before: Data, after: Data): boolean {
  if (type !== 'todo') return false;
  const plain = (data: Data) => JSON.stringify(data, (key, value: unknown) => (key === 'done' || key === 'alarmId' ? undefined : value));
  return plain(before) === plain(after);
}

/** Your change to a card. False when it can't be made. */
function change(card: RootCard, before: Data, fields: string[]): boolean {
  if (!may('edit')) {
    tell('This computer can only look at cards. You can change that on your phone, in Leaf’s settings under LeafDesk.');
    return false;
  }
  if (!connected() && !onlyTicks(card.type, before, card.data)) {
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
  if (!draft || !synced || draft.sent || draft.clashed) return;
  const { values, was, base } = draft;
  const fields = Object.keys(values);
  if (fields.length === 0) return;
  const sent = { id: crypto.randomUUID(), values, was };
  draft.sent = sent;
  draft.values = {};
  draft.was = {};
  const set = Object.fromEntries(fields.filter((f) => values[f] !== undefined).map((f) => [f, values[f]]));
  // Not sent after all? Then the phone has just gone, and `takeBack` keeps the change for when it returns.
  void send({ t: 'edit', id: sent.id, card: id, set, unset: fields.filter((f) => values[f] === undefined), base, was });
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

export function hearCards({ order: now, changed }: Extract<ToDesk, { t: 'cards' }>) {
  order = now;
  const here = new Set(order);
  const before = new Map(cards);
  for (const card of changed) cards.set(card.id, card);
  for (const id of cards.keys()) {
    if (here.has(id)) continue;
    cards.delete(id);
    forgetCard(id);
  }
  for (const [id, draft] of drafts) {
    const card = cards.get(id);
    if (!card) {
      drafts.delete(id);
      tell('A card you were changing was deleted on your phone.');
    } else if (!synced) {
      dropMade(card, draft);
    }
  }
  synced = true;
  draw();
  for (const card of changed) if (card.by === 'kit') refreshKit(card, before.get(card.id));
  for (const id of drafts.keys()) flush(id);
  keepSoon();
}

/** Back again: the phone may have got some of these changes before it went. */
function dropMade(card: DeskCard, draft: Draft) {
  for (const field of Object.keys(draft.values)) {
    if (!sameData(card.data[field], draft.values[field])) continue;
    delete draft.values[field];
    delete draft.was[field];
  }
  if (Object.keys(draft.values).length === 0) drafts.delete(card.id);
}

export function hearResult(message: Extract<ToDesk, { t: 'result' }>) {
  const asked = acts.get(message.id);
  if (asked) {
    acts.delete(message.id);
    asked(message.ok ? null : message.message);
    return;
  }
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

/** Things asked of the phone that it hasn't answered. */
const acts = new Map<string, (problem: string | null) => void>();

/** Does something on a card that isn't a change to its data (`act` in src/desk/cards/kind.ts). Gives what went wrong, if anything. */
export async function act(card: string, action: string, value?: unknown): Promise<string | null> {
  const id = crypto.randomUUID();
  const answered = new Promise<string | null>((resolve) => acts.set(id, resolve));
  if (await send({ t: 'act', id, card, action, value })) return answered;
  acts.delete(id);
  return 'Your phone isn’t connected.';
}

export function lost() {
  synced = false;
  drafts.forEach(takeBack);
  // Never sent again by itself: it may have been done already.
  acts.forEach((answered) => answered('Your phone went away before it answered.'));
  acts.clear();
}

export function clear() {
  for (const id of cards.keys()) forgetCard(id);
  cards.clear();
  drafts.clear();
  order = [];
  draw();
}

interface Kept {
  list: DeskCard[];
  sources: KeptSources;
}

export function keep(): Kept {
  const list = order.flatMap((id) => cards.get(id) ?? []);
  // A kit card's extra is only news.
  return { list: list.map((card) => (card.by === 'kit' ? { ...card, extra: undefined } : card)), sources: keepSources(list) };
}

export function restore(kept: unknown) {
  const { list, sources } = kept as Partial<Kept>;
  // Kept by a LeafDesk from before this shape.
  if (!list || !sources) return;
  restoreSources(sources);
  order = list.map((card) => card.id);
  for (const card of list) cards.set(card.id, card);
  draw();
}

/** Your changes to the cards, from Leaf's own store, which the card code writes to as it does on the phone. */
function onChange(now: RootCard[], before: RootCard[]) {
  const old = new Map(before.map((card) => [card.id, card]));
  let undo = now.length !== before.length || now.some((card, i) => card.id !== before[i].id);
  for (const card of now) {
    const was = old.get(card.id);
    if (!was || was === card) continue;
    if (card.group !== was.group || card.deactivated !== was.deactivated) undo = true;
    if (card.data === was.data) continue;
    const kit = cards.get(card.id)?.by === 'kit';
    // Its answer may be new, and that's kept too.
    if (kit) keepSoon();
    // Nothing in a kit card's data changes by itself, and a tap's answer can take a while.
    else if (!justUsed()) continue;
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

export function watchEdits() {
  useRootStore.subscribe((state, before) => {
    if (!drawing && state.cards !== before.cards) onChange(state.cards, before.cards);
  });
}
