import { sameData, type DeskAct, type DeskAnswer, type DeskCard, type DeskNotification, type DeskPermission, type DeskFileRef, type FromDesk, type ToDesk } from '@/desk/format';

import type { Commands, Host, HostEvent, Transfer } from '../link/host';

import { CARDS, FOLDERS, LOOK, NOTIFICATIONS, PHOTOS, picture, STATUS } from './data';
import { askedOf, KIT_CARDS, picture as cardPicture, reach, sources, straight, throughPhone } from './sources';

/**
 * A made-up phone and computer, for working on LeafDesk in a browser. It answers as Leaf does, without the parts that need
 * a phone. `samplePhone` in the browser's console plays the phone's part.
 */
const PHONE = { id: 'sample', name: 'Pixel (sample)' };
const cards = new Map([...KIT_CARDS, ...CARDS].map((card) => [card.id, card]));
let notifications = NOTIFICATIONS;
let may: DeskPermission[] = ['edit', 'notifications', 'clipboard', 'photos', 'files'];
/** Whether you've said on the phone that files may be used. */
let filesAllowed = true;
let paired = !globalThis.location?.search.includes('unpaired');
let connected = true;
let heard: (event: HostEvent) => void = () => {};

/** What each side was asked to do, for checking. */
const done = { copied: [] as string[], answers: [] as DeskAnswer[], acts: [] as DeskAct[], shown: [] as string[], files: [] as { get?: DeskFileRef; to?: string; from?: string }[], clipboard: '', links: [] as string[], sharing: false, kept: null as string | null };

const say = (message: ToDesk) => heard({ event: 'message', phone: PHONE.id, message: JSON.parse(JSON.stringify(message)) as ToDesk });
const sayNotifications = (changed: DeskNotification[]) => say({ t: 'notifications', order: notifications.map((n) => n.key), changed });
const sayCards = (changed: DeskCard[]) => say({ t: 'cards', order: [...cards.keys()], changed });

async function sayAll() {
  const list = await sources();
  say({ t: 'hello', may, look: LOOK });
  say({ t: 'phone', status: STATUS });
  if (may.includes('notifications')) sayNotifications(notifications);
  say({ t: 'sources', list, allowHttp: true });
  sayCards([...cards.values()]);
}

function put(id: string, data: Record<string, unknown>) {
  const old = cards.get(id);
  if (!old) return;
  const card = { ...old, data: { ...old.data, ...data }, updatedAt: Math.max(Date.now(), old.updatedAt + 1) };
  cards.set(id, card);
  if (connected) sayCards([card]);
}

type Ask = Extract<FromDesk, { t: 'ask' }>;

function cardOf(id: string): DeskCard {
  const card = cards.get(id);
  if (!card) throw new Error('That card is no longer on your phone.');
  return card;
}

function answerTo(asked: Ask): unknown {
  switch (asked.what) {
    case 'photos': {
      const from = asked.before ? PHOTOS.findIndex((p) => p.id === asked.before) : 0;
      return { items: PHOTOS.slice(from, from + 12), before: PHOTOS[from + 12]?.id ?? null };
    }
    case 'picture':
      return picture(asked.photo, asked.size);
    case 'folder':
      return { items: FOLDERS[asked.path] ?? [], more: false };
    case 'card':
      return throughPhone(cardOf(asked.card), asked.question);
    case 'cardPicture':
      return cardPicture;
  }
}

let transfers = 0;

/** A file that takes a second or so. */
function move(file: Pick<Transfer, 'name' | 'size' | 'toPhone'>) {
  const id = ++transfers;
  const tell = (more: Pick<Transfer, 'state' | 'bytes'>) => heard({ event: 'file', file: { ...file, id, phone: PHONE.id, message: null, ...more } });
  tell({ state: 'waiting', bytes: 0 });
  for (const part of [1, 2, 3, 4]) setTimeout(() => tell({ state: 'moving', bytes: (file.size * part) / 5 }), part * 250);
  setTimeout(() => tell({ state: 'done', bytes: file.size }), 1300);
}

const nameOf = (what: DeskFileRef) => ('photo' in what ? (PHOTOS.find((p) => p.id === what.photo)?.name ?? '') : (what.path.split('/').at(-1) ?? ''));

/** How the phone answers each kind of message. */
const answers: { [T in FromDesk['t']]: (message: Extract<FromDesk, { t: T }>) => unknown } = {
  refresh: sayAll,
  ask: async (asked) => {
    if (!filesAllowed && ['photos', 'picture', 'folder'].includes(asked.what)) {
      return say({ t: 'reply', id: asked.id, ok: false, message: 'Allow this on your phone. It’s in Leaf’s settings, under LeafDesk' });
    }
    try {
      say({ t: 'reply', id: asked.id, ok: true, value: await answerTo(asked) });
    } catch (e) {
      say({ t: 'reply', id: asked.id, ok: false, message: (e as Error).message });
    }
  },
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
const commands: { [C in keyof Commands]: (...args: Parameters<Commands[C]>) => ReturnType<Commands[C]> | Promise<ReturnType<Commands[C]>> } = {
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
  ask_server: async ({ url, body }) => {
    const answer = await straight(url, body);
    return { status: answer === null ? 404 : 200, location: null, retryAfter: null, type: null, body: answer };
  },
  open_link: ({ url }) => void done.links.push(url),
  get_file: ({ what }) => {
    done.files.push({ get: what });
    move({ name: nameOf(what), size: 4_200_000, toPhone: false });
  },
  send_files: ({ folder }) => {
    done.files.push({ from: 'chosen', to: folder });
    move({ name: 'Itinerary.pdf', size: 310_000, toPhone: true });
  },
  send_dropped: ({ folder }) => {
    done.files.push({ from: 'dropped', to: folder });
    move({ name: 'Playlist.m3u', size: 9_000, toPhone: true });
  },
  stop_file: () => {},
  show_file: () => {},
};

const samplePhone = {
  reach,
  askedOf,
  cards,
  done,
  put,
  connect: (on: boolean) => {
    connected = on;
    heard(on ? { event: 'connected', phone: PHONE.id, name: PHONE.name } : { event: 'disconnected', phone: PHONE.id });
    if (on) void sayAll();
  },
  allow: (permissions: DeskPermission[]) => {
    may = permissions;
    void sayAll();
  },
  /** You answer, on the phone, whether files may be used. */
  allowFiles: (allowed: boolean) => {
    filesAllowed = allowed;
    say({ t: 'files', allowed });
  },
  askForFiles: () => void (filesAllowed = false),
  drop: () => heard({ event: 'dropped' }),
  file: (file: Transfer) => heard({ event: 'file', file }),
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
