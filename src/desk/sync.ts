import { useBackgroundStore } from '@/data/backgroundStore';
import { useRootStore, type RootCard } from '@/data/rootStore';
import { useUiStore } from '@/data/uiStore';
import { applyEdit, isPhoneOnly } from '@/desk/applyEdit';
import type { DeskCard, DeskLook, DeskNotification, FromDesk, ToDesk } from '@/desk/format';
import { answer, deskNotifications } from '@/desk/notifications';
import { useDeskStore } from '@/desk/store';
import {
  copyFromDesk,
  deskStatus,
  onDeskMessage,
  onDeskPhone,
  onDeskStatus,
  onPhoneCopied,
  sendToDesk,
  shareCopies,
  watchPhone,
  type DeskMessage,
  type DeskPermission,
  type DeskPhoneStatus,
  type DeskStatus,
} from '@/native/desk';
import { onNotificationsChanged } from '@/native/notifications';
import { cardTitle, WIDGETS } from '@/root/registry';

/** What one connected computer has been told. */
interface Told {
  hello: string;
  /** Each card as it was in the store when it was sent. */
  cards: Map<string, RootCard>;
  /** Null until the first list, so an empty one is sent too. */
  order: string | null;
  phone: DeskPhoneStatus | null;
  /** Each notification as JSON, by key; null before the first list. */
  notifications: Map<string, string> | null;
}

const nothing = (): Told => ({ hello: '', cards: new Map(), order: null, phone: null, notifications: null });

const computers = new Map<string, Told>();
let queued = false;
let phone: DeskPhoneStatus | null = null;
let notifications: DeskNotification[] | null = null;
/** Stops hearing about notifications; null while no computer wants them. */
let deaf: (() => void) | null = null;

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

const may = (id: string, what: DeskPermission) => useDeskStore.getState().computers.some((c) => c.id === id && c.may.includes(what));

function tellNotifications(id: string, told: Told) {
  if (!may(id, 'notifications')) told.notifications = null;
  else if (notifications) {
    const now = new Map(notifications.map((n) => [n.key, JSON.stringify(n)]));
    const before = told.notifications;
    const changed = notifications.filter((n) => before?.get(n.key) !== now.get(n.key));
    if (before && changed.length === 0 && before.size === now.size) return;
    if (send(id, { t: 'notifications', order: [...now.keys()], changed })) told.notifications = now;
  }
}

/** Sends one computer whatever it doesn't have yet. */
function tell(id: string, told: Told) {
  const allowed = useDeskStore.getState().computers.find((c) => c.id === id)?.may ?? [];
  const hello: ToDesk = { t: 'hello', may: allowed, look: look() };
  const helloJson = JSON.stringify(hello);
  if (helloJson !== told.hello && send(id, hello)) told.hello = helloJson;
  if (phone && told.phone !== phone && send(id, { t: 'phone', status: phone })) told.phone = phone;
  tellNotifications(id, told);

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
  for (const id of connected) if (!computers.has(id)) computers.set(id, nothing());
  listen();
  tellAll();
}

/** Only while a connected computer has a use for it. */
function listen() {
  watchPhone(computers.size > 0);
  if (computers.size === 0) phone = null;
  const ids = [...computers.keys()];
  shareCopies(ids.some((id) => may(id, 'clipboard')));
  const wanted = ids.some((id) => may(id, 'notifications'));
  if (wanted && !deaf) {
    deaf = onNotificationsChanged(() => void readNotifications());
    void readNotifications();
  } else if (!wanted && deaf) {
    deaf();
    deaf = null;
    notifications = null;
  }
}

let reading = 0;

async function readNotifications() {
  const mine = ++reading;
  const now = await deskNotifications().catch(() => []);
  // Asked again since, or no longer wanted.
  if (mine !== reading || !deaf) return;
  notifications = now;
  tellAll();
}

async function act(computer: string, asked: Extract<FromDesk, { t: 'answer' }>) {
  const done = may(computer, 'notifications') && (await answer(asked).catch(() => false));
  if (!done) send(computer, { t: 'notice', message: asked.do === 'reply' ? 'Your reply wasn’t sent: that notification has gone from your phone.' : 'That notification has gone from your phone.' });
}

function hear({ computer, json }: DeskMessage) {
  let message: FromDesk | null;
  try {
    message = JSON.parse(json) as FromDesk | null;
  } catch {
    return;
  }
  if (message?.t === 'refresh') {
    // It has just started, or lost its place: everything again.
    const told = nothing();
    computers.set(computer, told);
    tell(computer, told);
  }
  if (message?.t === 'answer') void act(computer, message);
  if (message?.t === 'clip' && typeof message.text === 'string' && may(computer, 'clipboard')) copyFromDesk(message.text);
  if (message?.t === 'edit') {
    const { id } = message;
    const problem = may(computer, 'edit') ? applyEdit(message) : { clash: false, message: 'This computer can only look. You can change that in Leaf’s settings' };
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
  onDeskPhone((status) => {
    phone = status;
    tellAll();
  });
  onPhoneCopied((text) => {
    for (const id of computers.keys()) if (may(id, 'clipboard')) send(id, { t: 'clip', text });
  });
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
