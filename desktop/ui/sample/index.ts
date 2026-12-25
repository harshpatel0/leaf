import { sameData, type DeskAct, type DeskAnswer, type DeskCard, type DeskNotification, type DeskPermission, type FromDesk, type ToDesk } from '@/desk/format';

import type { Commands, Host, HostEvent } from '../link/host';

import { CARDS, LOOK, NOTIFICATIONS, STATUS } from './data';

/**
 * A made-up phone and computer, for working on LeafDesk in a browser. It answers as Leaf does, without the parts that need
 * a phone. `samplePhone` in the browser's console plays the phone's part.
 */
const PHONE = { id: 'sample', name: 'Pixel (sample)' };
const cards = new Map(CARDS.map((card) => [card.id, card]));
let notifications = NOTIFICATIONS;
let may: DeskPermission[] = ['edit', 'notifications', 'clipboard'];
let paired = !globalThis.location?.search.includes('unpaired');
let connected = true;
let heard: (event: HostEvent) => void = () => {};

/** What each side was asked to do, for checking. */
const done = { copied: [] as string[], answers: [] as DeskAnswer[], acts: [] as DeskAct[], shown: [] as string[], clipboard: '', sharing: false, kept: null as string | null };

const say = (message: ToDesk) => heard({ event: 'message', phone: PHONE.id, message: JSON.parse(JSON.stringify(message)) as ToDesk });
const sayNotifications = (changed: DeskNotification[]) => say({ t: 'notifications', order: notifications.map((n) => n.key), changed });
const sayCards = (changed: DeskCard[]) => say({ t: 'cards', order: [...cards.keys()], changed });

function sayAll() {
  say({ t: 'hello', may, look: LOOK });
  say({ t: 'phone', status: STATUS });
  if (may.includes('notifications')) sayNotifications(notifications);
  sayCards([...cards.values()]);
}

function put(id: string, data: Record<string, unknown>) {
  const old = cards.get(id);
  if (!old) return;
  const card = { ...old, data: { ...old.data, ...data }, updatedAt: Math.max(Date.now(), old.updatedAt + 1) };
  cards.set(id, card);
  if (connected) sayCards([card]);
}

/** How the phone answers each kind of message. */
const answers: { [T in FromDesk['t']]: (message: Extract<FromDesk, { t: T }>) => void } = {
  refresh: sayAll,
  clip: ({ text }) => void done.copied.push(text),
  answer: (asked) => {
    done.answers.push(asked);
    if (asked.do !== 'action') notifications = notifications.filter((n) => n.key !== asked.key);
    sayNotifications([]);
  },
  act: (asked) => {
    done.acts.push(asked);
    say({ t: 'result', id: asked.id, ok: true });
  },
  edit: ({ id, card: cardId, set, unset, base, was }) => {
    const card = cards.get(cardId);
    if (!card) return say({ t: 'result', id, ok: false, clash: false, message: 'That card is no longer on your phone' });
    if (card.updatedAt !== base && [...Object.keys(set), ...unset].some((f) => !sameData(card.data[f], was[f]))) {
      return say({ t: 'result', id, ok: false, clash: true, message: 'This card changed on your phone too' });
    }
    put(cardId, { ...set, ...Object.fromEntries(unset.map((f) => [f, undefined])) });
    say({ t: 'result', id, ok: true });
  },
};

/** What the Rust side would do. */
const commands: { [C in keyof Commands]: (...args: Parameters<Commands[C]>) => ReturnType<Commands[C]> } = {
  phones: () => (paired ? [{ ...PHONE, connected }] : []),
  begin_pairing: () => ({ qr: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 4"><path d="M0 0h2v2H0zM3 3h1v1H3z"/></svg>', seconds: 300 }),
  cancel_pairing: () => {},
  try_address: () => {
    paired = true;
    heard({ event: 'paired', phone: PHONE.id, name: PHONE.name });
  },
  send: ({ message }) => {
    if (connected) setTimeout(() => (answers[message.t] as (said: FromDesk) => void)(message), 50);
    return connected;
  },
  unpair: () => {
    paired = false;
    heard({ event: 'unpaired', phone: PHONE.id });
  },
  cached: () => done.kept,
  keep: ({ json }) => void (done.kept = json),
  notify: ({ title, body }) => void done.shown.push(`${title}: ${body}`),
  share_copies: ({ on }) => void (done.sharing = on),
  copy: ({ text }) => void (done.clipboard = text),
};

const samplePhone = {
  cards,
  done,
  put,
  connect: (on: boolean) => {
    connected = on;
    heard(on ? { event: 'connected', phone: PHONE.id, name: PHONE.name } : { event: 'disconnected', phone: PHONE.id });
    if (on) sayAll();
  },
  allow: (permissions: DeskPermission[]) => {
    may = permissions;
    sayAll();
  },
  post: (n: DeskNotification) => {
    notifications = [n, ...notifications.filter((o) => o.key !== n.key)];
    sayNotifications([n]);
  },
  clip: (text: string) => say({ t: 'clip', text }),
  copy: (text: string) => done.sharing && heard({ event: 'copied', text }),
};

export const sampleHost: Host = {
  call: async (command, ...args) => commands[command](...args),
  listen: async (listener) => {
    heard = listener;
    Object.assign(globalThis, { samplePhone });
  },
};
