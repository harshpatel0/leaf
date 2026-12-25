import { useBackgroundStore } from '@/data/backgroundStore';
import { useRootStore, type RootCard } from '@/data/rootStore';
import { useUiStore } from '@/data/uiStore';
import { applyEdit, isPhoneOnly } from '@/desk/applyEdit';
import type { DeskCard, DeskLook, FromDesk, ToDesk } from '@/desk/format';
import { useDeskStore } from '@/desk/store';
import { deskStatus, onDeskMessage, onDeskStatus, sendToDesk, type DeskMessage, type DeskStatus } from '@/native/desk';
import { cardTitle, WIDGETS } from '@/root/registry';

/** What one connected computer has been told. */
interface Told {
  hello: string;
  /** Each card as it was in the store when it was sent. */
  cards: Map<string, RootCard>;
  /** Null until the first list, so an empty one is sent too. */
  order: string | null;
}

const computers = new Map<string, Told>();
let queued = false;

const send = (id: string, message: ToDesk) => sendToDesk(id, JSON.stringify(message));

function look(): DeskLook {
  const { theme, accent, accentTone, surfaceStyle, fontFamily } = useUiStore.getState();
  return { theme, accent, accentTone, surfaceStyle, fontFamily, seed: useBackgroundStore.getState().seed ?? null };
}

function forDesk(card: RootCard): DeskCard {
  if (!isPhoneOnly(card.type)) return card;
  let summary = '';
  try {
    summary = WIDGETS[card.type].summary(card);
  } catch {
    // Odd data from long ago, say: it goes without.
  }
  return { ...card, data: {}, phoneOnly: { title: cardTitle(card), summary } };
}

/** Sends one computer whatever it doesn't have yet. */
function tell(id: string, told: Told) {
  const canEdit = useDeskStore.getState().computers.find((c) => c.id === id)?.canEdit ?? false;
  const hello: ToDesk = { t: 'hello', canEdit, look: look() };
  const helloJson = JSON.stringify(hello);
  if (helloJson !== told.hello && send(id, hello)) told.hello = helloJson;

  const { cards: all, disabledWidgets } = useRootStore.getState();
  const cards = all.filter((card) => !disabledWidgets.includes(card.type));
  const order = cards.map((card) => card.id);
  const changed = cards.filter((card) => told.cards.get(card.id) !== card);
  if (changed.length === 0 && told.order === order.join()) return;
  if (!send(id, { t: 'cards', order, changed: changed.map(forDesk) })) return;
  told.cards = new Map(cards.map((card) => [card.id, card]));
  told.order = order.join();
}

const tellAll = () => computers.forEach((told, id) => tell(id, told));

/** Several changes in one go are one message. A microtask, not a timer: Android pauses those while Leaf is behind another app. */
function tellSoon() {
  if (queued || computers.size === 0) return;
  queued = true;
  queueMicrotask(() => {
    queued = false;
    tellAll();
  });
}

function setStatus(status: DeskStatus) {
  useDeskStore.setState(status);
  const connected = new Set(status.computers.filter((c) => c.connected).map((c) => c.id));
  for (const id of computers.keys()) if (!connected.has(id)) computers.delete(id);
  for (const id of connected) if (!computers.has(id)) computers.set(id, { hello: '', cards: new Map(), order: null });
  tellAll();
}

function hear({ computer, canEdit, json }: DeskMessage) {
  let message: FromDesk | null;
  try {
    message = JSON.parse(json) as FromDesk | null;
  } catch {
    return;
  }
  if (message?.t === 'refresh') {
    // It has just started, or lost its place: everything again.
    const told: Told = { hello: '', cards: new Map(), order: null };
    computers.set(computer, told);
    tell(computer, told);
  }
  if (message?.t === 'edit') {
    const { id } = message;
    const problem = canEdit ? applyEdit(message) : { clash: false, message: 'This computer can only look. You can change that in Leaf’s settings' };
    // The card first, so by the time it hears how it went, the computer has the phone's version.
    tellAll();
    send(computer, problem ? { t: 'result', id, ok: false, ...problem } : { t: 'result', id, ok: true });
  }
}

let started = false;

/** Keeps connected computers up to date. Costs nothing while there are none; the server itself is off until asked for. */
export function startDeskSync(): void {
  if (started) return;
  started = true;
  onDeskStatus(setStatus);
  onDeskMessage(hear);
  useRootStore.subscribe((state, before) => {
    if (state.cards !== before.cards || state.disabledWidgets !== before.disabledWidgets) tellSoon();
  });
  useUiStore.subscribe((state, before) => {
    if (
      state.theme !== before.theme ||
      state.accent !== before.accent ||
      state.accentTone !== before.accentTone ||
      state.surfaceStyle !== before.surfaceStyle ||
      state.fontFamily !== before.fontFamily
    ) {
      tellSoon();
    }
  });
  useBackgroundStore.subscribe((state, before) => {
    if (state.seed !== before.seed) tellSoon();
  });
  setStatus(deskStatus());
}
