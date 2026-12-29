import { create } from 'zustand';

import { usePinnedStore, type PinnedItem } from '@/data/pinnedStore';
import { useRootSheetStore, useRootStore, type RootCard } from '@/data/rootStore';
import { sameData, type DeskArrange, type DeskCard, type DeskPins, type ToDesk } from '@/desk/format';
import { cardTitle } from '@/root/registry';
import { isExternal } from '@/external/store';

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
  /** Pinned cards you've left out of Root. */
  hidden: string[];
}

export const useCards = create<CardsShown>()(() => ({ list: [], clashes: [], hidden: [] }));

/** What a card draws from besides its data, as src/desk/cards/kind.ts gives it. */
export const useCardExtra = (id: string): unknown => useCards((state) => state.list.find((card) => card.id === id)?.extra);

const SEND_AFTER = 400;

/** The cards as the phone last sent them. Leaf's own store holds these with your unsent changes on top. */
const cards = new Map<string, DeskCard>();
const drafts = new Map<string, Draft>();
let order: string[] = [];
/** Types that are switched off on the phone. */
let off: string[] = [];
/** Null: the phone's Leaf is from before LeafDesk knew of pins. */
let pins: DeskPins | null = null;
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
    type: (by === 'kit' ? (card.type === 'app' || card.type === 'pack' ? card.type : 'remote') : card.type) as RootCard['type'],
    // Folding a card is this computer's own business.
    collapsed: before?.collapsed ?? card.collapsed,
    data: draft ? { ...card.data, ...draft.sent?.values, ...draft.values } : card.data,
  };
}

const pinnedIn = (items: PinnedItem[]): string[] => items.flatMap((item) => (item.kind === 'card' ? [item.cardId] : []));

function draw() {
  const before = new Map(useRootStore.getState().cards.map((card) => [card.id, card]));
  const list = order.flatMap((id) => cards.get(id) ?? []);
  drawing = true;
  useRootStore.setState({
    cards: list.filter((card) => drawingFor(card).by === 'leaf').map((card) => forLeaf(card, before.get(card.id))),
    disabledWidgets: off as RootCard['type'][],
  });
  const pinned = pins?.cards ?? [];
  // What else is pinned, apps and folders, is the tray's Leaf's to fill (tray/launcher/mirror.ts).
  const items = usePinnedStore.getState().items;
  if (pinned.join() !== pinnedIn(items).join()) usePinnedStore.setState({ items: [...items.filter((item) => item.kind !== 'card'), ...pinned.map((cardId) => ({ id: cardId, kind: 'card' as const, cardId }))] });
  drawing = false;
  useCards.setState({ list, clashes: [...drafts].filter(([, d]) => d.clashed).map(([id]) => ({ card: id, title: titleOf(id) })), hidden: pins?.onlyThere ? pinned : [] });
}

const titleOf = (id: string) => cards.get(id)?.title ?? 'A card';

/** Ticking a task is small enough to wait for the phone to come back. Anything more could go stale. */
function onlyTicks(type: string, before: Data, after: Data): boolean {
  if (type !== 'todo') return false;
  const plain = (data: Data) => JSON.stringify(data, (key, value: unknown) => (key === 'done' || key === 'alarmId' ? undefined : value));
  return plain(before) === plain(after);
}

function mayEdit(): boolean {
  if (!may('edit')) tell('This computer can only look at cards. You can change that on your phone, in Leaf’s settings under LeafDesk.');
  return may('edit');
}

/** Your change to a card. False when it can't be made. */
function change(card: RootCard, before: Data, fields: string[]): boolean {
  if (!mayEdit()) return false;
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

/** The phone says which cards there are. True if some aren't here as they are now, and are on their way. */
export function hearMarks({ marks }: Pick<Extract<ToDesk, { t: 'cards' }>, 'marks'>): boolean {
  const lacking = Object.entries(marks ?? {}).flatMap(([id, mark]) => (cards.get(id)?.mark === mark ? [] : [id]));
  if (lacking.length > 0) void send({ t: 'want', cards: lacking });
  return lacking.length > 0;
}

export function hearCards({ order: now, changed, off: switchedOff, pins: nowPinned }: Pick<Extract<ToDesk, { t: 'cards' }>, 'order' | 'changed' | 'pins'> & { off?: string[] }) {
  // What you've just added or archived here, the phone may not have got to yet.
  const waiting = [...arranging.values()];
  const added = waiting.flatMap((asked) => (asked.do === 'add' && !now.includes(asked.card) ? [asked.card] : []));
  const archived = new Set(waiting.flatMap((asked) => (asked.do === 'archive' ? [asked.card] : [])));
  order = [...now.filter((id) => !archived.has(id)), ...added];
  off = switchedOff ?? [];
  pins = nowPinned ?? null;
  for (const asked of waiting) if (asked.do === 'pin') withPin(asked.card, asked.on);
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
  if (hearArranged(message)) return;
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
  // It says how things are when it's back.
  arranging.clear();
}

export function clear() {
  for (const id of cards.keys()) forgetCard(id);
  cards.clear();
  drafts.clear();
  order = [];
  off = [];
  pins = null;
  draw();
}

interface Kept {
  off?: string[];
  pins?: DeskPins | null;
  list: DeskCard[];
  sources: KeptSources;
}

export function keep(): Kept {
  const list = order.flatMap((id) => cards.get(id) ?? []);
  // A kit card's extra is only news. Without it, it isn't all of the card.
  return { list: list.map((card) => (card.by === 'kit' ? { ...card, extra: undefined, mark: undefined } : card)), off, pins, sources: keepSources(list) };
}

export function restore(kept: unknown) {
  const { list, sources, off: switchedOff, pins: pinned } = kept as Partial<Kept>;
  // Kept by a LeafDesk from before this shape.
  if (!list || !sources) return;
  restoreSources(sources);
  order = list.map((card) => card.id);
  off = switchedOff ?? [];
  pins = pinned ?? null;
  for (const card of list) cards.set(card.id, card);
  draw();
}

/** Changes to which cards there are, and where, that the phone hasn't answered. */
const arranging = new Map<string, Arrange>();
type Arrange = DeskArrange extends infer A ? (A extends DeskArrange ? Omit<A, 't' | 'id'> : never) : never;

function ask(asked: Arrange): void {
  const id = crypto.randomUUID();
  arranging.set(id, asked);
  void send({ t: 'arrange', id, ...asked } as DeskArrange);
}

function hearArranged(message: Extract<ToDesk, { t: 'result' }>): boolean {
  const asked = arranging.get(message.id);
  if (!asked) return false;
  arranging.delete(message.id);
  if (!message.ok) {
    tell(`${message.message}.`);
    // As it is on the phone, then.
    void send({ t: 'refresh' });
  } else if (message.sets && asked.do === 'add') {
    const type = asked.type as RootCard['type'];
    useRootStore.setState({ archived: { [type]: message.sets }, restoreOffer: { cardId: asked.card, type } });
  }
  return true;
}

/** A card added here, as the phone will send it. */
const made = (card: RootCard): DeskCard => ({ ...card, by: isExternal(card) ? 'kit' : 'data', title: cardTitle(card), summary: '' });

/** Cards added, archived, moved, grouped, or switched off or on. It's done here at once, and asked of the phone. */
function arrange(now: RootCard[], old: Map<string, RootCard>): void {
  const here = new Set(now.map((card) => card.id));
  for (const [id, card] of old) {
    if (here.has(id)) continue;
    archive(card.id);
  }
  for (const card of now) {
    const was = old.get(card.id);
    if (!was) {
      cards.set(card.id, made(card));
      order = [...order, card.id];
      ask({ do: 'add', card: card.id, type: card.type, data: card.data });
      continue;
    }
    const known = cards.get(card.id);
    if (!known) continue;
    if (card.group !== was.group) {
      // Without its mark: if the phone says no, it's sent again.
      cards.set(card.id, { ...known, group: card.group, mark: undefined });
      ask({ do: 'group', card: card.id, group: card.group ?? null });
    } else if (!card.deactivated !== !was.deactivated) {
      cards.set(card.id, { ...known, deactivated: card.deactivated, mark: undefined });
      ask({ do: 'power', card: card.id, on: !card.deactivated });
    }
  }
  const mine = now.map((card) => card.id);
  const before = order.filter((id) => here.has(id));
  if (mine.join() === before.join()) return;
  // Cards that aren't in Leaf's store here keep their places.
  let next = 0;
  order = order.map((id) => (here.has(id) ? mine[next++] : id));
  ask({ do: 'order', order: mine });
}

function withPin(card: string, on: boolean): void {
  if (!pins) return;
  const others = pins.cards.filter((id) => id !== card);
  pins = { ...pins, cards: on ? [...others, card] : others };
}

function archive(id: string): void {
  cards.delete(id);
  drafts.delete(id);
  forgetCard(id);
  order = order.filter((other) => other !== id);
  ask({ do: 'archive', card: id });
}

const canArrange = (): boolean => {
  if (!mayEdit()) return false;
  if (!connected()) tell('Your phone isn’t connected, so that change wasn’t made.');
  return connected();
};

/** Your changes to the cards, from Leaf's own store, which the card code writes to as it does on the phone. */
function onChange(now: RootCard[], before: RootCard[]) {
  const old = new Map(before.map((card) => [card.id, card]));
  const moved = now.length !== before.length || now.some((card, i) => card.id !== before[i].id || card.group !== before[i].group || !card.deactivated !== !before[i].deactivated);
  if (moved) {
    if (canArrange()) {
      arrange(now, old);
      keepSoon();
    }
    queueMicrotask(draw);
  }
  let undo = false;
  for (const card of now) {
    const was = old.get(card.id);
    if (!was || was === card || card.data === was.data) continue;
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
  if (undo) queueMicrotask(draw);
}

export function watchEdits() {
  useRootStore.setState({
    // What archived cards held stays on the phone; it's only offered here.
    restoreArchive: (card, set) => ask({ do: 'restore', card, set }),
    forgetArchiveSet: () => tell('Archived data is deleted on your phone, in Leaf’s settings under Card data.'),
  });
  useRootStore.subscribe((state, before) => {
    if (!drawing && state.cards !== before.cards) onChange(state.cards, before.cards);
    if (!state.restoreOffer && Object.keys(state.archived).length > 0) queueMicrotask(() => useRootStore.setState({ archived: {} }));
  });
  usePinnedStore.subscribe((state, before) => {
    if (drawing) return;
    const [now, old] = [pinnedIn(state.items), pinnedIn(before.items)];
    if (now.join() === old.join()) return;
    if (!pins) tell('Update Leaf on your phone to pin cards from here.');
    else if (canArrange()) {
      const changes = [...now.filter((id) => !old.includes(id)).map((card) => ({ card, on: true })), ...old.filter((id) => !now.includes(id)).map((card) => ({ card, on: false }))];
      for (const { card, on } of changes) {
        withPin(card, on);
        ask({ do: 'pin', card, on });
      }
      keepSoon();
    }
    queueMicrotask(draw);
  });
  useRootSheetStore.subscribe((state) => {
    if (!state.androidPickerOpen) return;
    state.setAndroidPickerOpen(false);
    tell('Widgets from other apps are added on your phone. They only work there.');
  });
}
