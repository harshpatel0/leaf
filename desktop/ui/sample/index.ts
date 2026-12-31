import { markOf } from '@/desk/cards/mark';
import { sameData, type DeskApps, type DeskLook, type DeskReply, type DeskArrange, type DeskAct, type DeskAnswer, type DeskCard, type DeskNotification, type DeskPermission, DeskPins, type DeskPhoneStatus, type DeskPlayer, type DeskChangeFiles, type DeskFile, type DeskFileRef, type FromDesk, type ToDesk } from '@/desk/format';

import type { Commands, DirectState, Guard, Host, HostEvent, NearbyNow, Phone, Popped, ScreenInput, ScreenPhone, ScreenTarget, Transfer } from '../link/host';

import { ALBUMS, CARDS, FOLDERS, APPS, GLANCE, inAlbum, LOOK, NOTIFICATIONS, PHOTOS, picture, realPhotos, STATUS } from './data';
import { askedOf, KIT_CARDS, picture as cardPicture, reach, sources, straight, throughPhone } from './sources';

/**
 * A made-up phone and computer, for working on LeafDesk in a browser. It answers as Leaf does, without the parts that need
 * a phone. `samplePhone` in the browser's console plays the phone's part.
 */
const PHONE = { id: 'sample', name: 'Pixel (sample)' };
const cards = new Map([...KIT_CARDS, ...CARDS].map((card) => [card.id, card]));
let order = [...cards.keys()];
let pins: DeskPins = { cards: ['sample_countdown', 'sample_timer', 'sample_weather', 'sample_remote'], onlyThere: false };
let notifications = NOTIFICATIONS;
let look = LOOK;
let glance = GLANCE;
let may: DeskPermission[] = ['edit', 'notifications', 'clipboard', 'photos', 'files', 'organise', 'keys'];
/** Whether you've said on the phone that files may be used. */
let filesAllowed = true;
let paired = !globalThis.location?.search.includes('unpaired');
let connected = true;
let fast = true;
let heard: (event: HostEvent) => void = () => {};

/** How Bluetooth is going at each end. */
const nearby = { on: true, now: { state: 'idle', why: null } as NearbyNow, there: null as Phone['nearby'] };

/** What each side was asked to do, for checking. */
const done = { wanted: [] as string[][], media: [] as FromDesk[], copied: [] as string[], saved: [] as string[], answers: [] as DeskAnswer[], acts: [] as DeskAct[], arranged: [] as DeskArrange[], calls: [] as string[], shown: [] as string[], unshown: [] as string[], asked: [] as string[], files: [] as { get?: DeskFileRef; to?: string; from?: string }[], clipboard: '', pasted: [] as number[][], dragged: [] as { ids: number[]; picture: boolean }[], removed: [] as string[], added: [] as { photos: string[]; album: string }[], changes: [] as DeskChangeFiles[], links: [] as string[], windows: [] as string[], opened: [] as string[], glances: 0, cable: false, cableState: null as 'ready' | 'asking' | 'away' | null, sharing: false, kept: null as string | null, picture: null as string | null };

const say = (message: ToDesk) => heard({ event: 'message', phone: PHONE.id, message: JSON.parse(JSON.stringify(message)) as ToDesk });
const sayNotifications = (changed: DeskNotification[]) => say({ t: 'notifications', order: notifications.map((n) => n.key), changed });
const sayCards = (changed: DeskCard[]) => say({ t: 'cards', order, changed: changed.map((card) => ({ ...card, mark: markOf(card) })), off: [], pins });

async function sayAll() {
  const list = await sources();
  say({ t: 'hello', may, look });
  say({ t: 'phone', status: STATUS });
  if (may.includes('notifications')) sayNotifications(notifications);
  if (may.includes('keys')) say({ t: 'keys', keys: { tmdb: 'leafdesk-key-tmdb-sample' } });
  say({ t: 'sources', list, allowHttp: true });
  say({ t: 'cards', order, changed: [], off: [], pins, marks: Object.fromEntries([...cards.values()].map((card) => [card.id, markOf(card)])) });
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
      const { album, before } = asked;
      const all = album ? PHOTOS.filter((_, i) => inAlbum(album, i)) : PHOTOS;
      const from = before ? all.findIndex((p) => p.id === before) : 0;
      return { items: all.slice(from, from + 12), before: all[from + 12]?.id ?? null, bin: true };
    }
    case 'ready':
      return filesAllowed;
    case 'albums':
      return ALBUMS;
    case 'picture':
      return picture('photo' in asked ? asked.photo : 'p5', asked.size);
    case 'part': {
      const all = atob(picture('photo' in asked ? asked.photo : 'p5', 3000));
      // Less at a time than a phone gives, so there's something to see arriving.
      return { type: 'image/jpeg', size: all.length, data: btoa(all.slice(asked.from, asked.from + 20_000)) };
    }
    case 'image':
      return { type: 'image/jpeg', data: realPhotos.wallpaper ?? picture('p3', 1200) };
    case 'recent':
      return Object.entries(FOLDERS).flatMap(([path, items]) => items.filter((f) => !f.folder).map((f) => ({ ...f, path: `${path}/${f.name}` })));
    case 'call':
      done.calls.push(asked.name);
      if (asked.name in CALLS) return CALLS[asked.name];
      throw new Error('Not on this made-up phone');
    case 'assistant':
      return { on: true, try: ['What’s the weather?', 'Add milk to my list'] };
    case 'say':
      return asked.question.includes('weather') ? { ...SAID, say: 'It’s 31° and mostly clear in Perth.', card: 'sample_weather', cardLabel: 'Open weather' } : asked.question.includes('milk') ? { ...SAID, say: 'Add “milk” to your list?', offers: [{ id: 'milk', label: 'Add it' }] } : null;
    case 'apps':
      return APPS;
    case 'openApp':
      done.opened.push(asked.app);
      return true;
    case 'glance':
      done.glances++;
      glance = glance.filter((item) => item.id !== asked.dismiss);
      return glance;
    case 'accept':
      return { ...SAID, say: 'Added.' };
    case 'deletePhotos':
      done.removed.push(...asked.photos);
      for (const id of asked.photos) PHOTOS.splice(PHOTOS.findIndex((p) => p.id === id), 1);
      return asked.photos.length;
    case 'copies':
      return [['p0', 'p5'], ['p2', 'p7', 'p11']].map((ids) => PHOTOS.filter((p) => ids.includes(p.id)).map((p, i) => ({ ...p, name: 'IMG_1200.jpg', size: 3_100_000, album: ['Camera', 'Holiday', 'WhatsApp Images'][i] })));
    case 'addToAlbum':
      done.added.push(asked);
      return asked.photos.length;
    case 'change':
      return change(asked);
    case 'folder':
      return { items: FOLDERS[asked.path] ?? [], more: false };
    case 'card':
      return throughPhone(cardOf(asked.card), asked.question);
    case 'cardPicture':
      return cardPicture;
  }
}

/** Moves files about in the made-up phone, as DeskFolder.kt does in a real one. */
function change(asked: DeskChangeFiles): string[] {
  const split = (path: string) => ({ within: path.split('/').slice(0, -1).join('/'), name: path.split('/').at(-1) ?? '' });
  const inside = (path: string) => (FOLDERS[path] ??= []);
  const join = (to: string, name: string) => (to ? `${to}/${name}` : name);
  const take = (path: string) => inside(split(path).within).find((f) => f.name === split(path).name);
  const drop = (path: string) => void (FOLDERS[split(path).within] = inside(split(path).within).filter((f) => f.name !== split(path).name));
  const put = (to: string, name: string, like: DeskFile) => {
    const [, stem, end] = /^(.+?)(\.[^.]*)?$/.exec(name) ?? ['', name, ''];
    let free = name;
    for (let n = 1; inside(to).some((f) => f.name === free); n++) free = `${stem} (${n})${end ?? ''}`;
    FOLDERS[to] = [...inside(to), { ...like, name: free }];
    return join(to, free);
  };
  done.changes.push(asked);
  if (asked.do === 'folder' || asked.do === 'rename') {
    const within = asked.do === 'folder' ? asked.path : split(asked.path).within;
    if (inside(within).some((f) => f.name === asked.name)) throw new Error('There’s already something with that name');
    const old = asked.do === 'rename' ? take(asked.path) : undefined;
    if (old) drop(asked.path);
    return [put(within, asked.name, old ?? { name: asked.name, folder: true, size: 0, time: Date.now() })];
  }
  return asked.paths.flatMap((path) => {
    const file = take(path);
    if (!file) throw new Error('That’s no longer on your phone');
    if (asked.do !== 'copy') drop(path);
    return asked.do === 'delete' ? [] : [put(asked.to, file.name, file)];
  });
}

let transfers = 0;

/** A file that takes a second or so. */
function move(file: Pick<Transfer, 'name' | 'size' | 'toPhone'>) {
  const id = ++transfers;
  const tell = (more: Pick<Transfer, 'state' | 'bytes'>) => heard({ event: 'file', file: { ...file, id, phone: PHONE.id, message: null, ...more } });
  tell({ state: 'waiting', bytes: 0 });
  for (const part of [1, 2, 3, 4]) setTimeout(() => tell({ state: 'moving', bytes: (file.size * part) / 5 }), part * 250);
  setTimeout(() => tell({ state: 'done', bytes: file.size }), 1300);
  return id;
}

const SAID: DeskReply = { say: '', lines: [], source: null, card: null, cardLabel: null, go: false, offers: [], also: [] };

/** Playing on this computer. */
let PLAYERS: DeskPlayer[] = [
  { key: 'chrome#0', app: 'Google Chrome', title: 'Building a cabin in the Tasmanian bush', artist: 'Slow Hands', album: null, state: 'playing', positionMs: 412_000, durationMs: 1_460_000, speed: 1, canPrevious: false, canNext: true, canSeek: true, art: null },
  { key: 'vlc#0', app: 'VLC media player', title: 'Holiday 2025', artist: null, album: null, state: 'paused', positionMs: 5000, durationMs: 90_000, speed: 1, canPrevious: true, canNext: true, canSeek: true, art: null },
];

/** What the phone's own modules say. */
const CALLS: Record<string, unknown> = {
  'apps.list': [],
  'usage.access': true,
  'usage.minutes': {},
  'notifications.access': true,
  'media.sessions': [
    { key: 'com.spotify.music:1', packageName: 'com.spotify.music', appLabel: 'Spotify', title: 'Tidal River', artist: 'The Paper Kites', album: 'On the Corner', artUri: null, durationMs: 214_000, positionMs: 61_000, capturedAt: 0, speed: 1, state: 'playing', canPrevious: true, canNext: true, canSeek: true, customActions: [] },
  ],
  'media.notes': [],
  'calendar.permission': { granted: true },
  'calendar.list': [],
  'calendar.events': [],
  'location.permission': { granted: true, canAskAgain: true },
  'location.fix': { lat: -31.95, lon: 115.86, speed: 0, heading: null, accuracy: 8, altitude: 20, at: Date.now() },
  'location.name': [{ street: 'Hay St', city: 'Perth' }],
  'dictionary.packs': [],
};

const nameOf = (what: DeskFileRef) => ('photo' in what ? (PHOTOS.find((p) => p.id === what.photo)?.name ?? '') : (what.path.split('/').at(-1) ?? ''));

/** How the phone answers each kind of message. */
const answers: { [T in FromDesk['t']]: (message: Extract<FromDesk, { t: T }>) => unknown } = {
  refresh: sayAll,
  want: ({ cards: ids }) => {
    done.wanted.push(ids);
    sayCards([...cards.values()].filter((card) => ids.includes(card.id)));
  },
  media: (said) => done.media.push(said),
  cover: (said) => done.media.push(said),
  ask: async (asked) => {
    if (!filesAllowed && ['photos', 'albums', 'recent', 'picture', 'folder'].includes(asked.what)) {
      return say({ t: 'reply', id: asked.id, ok: false, message: 'Allow this on your phone. It’s in Leaf’s settings, under LeafDesk' });
    }
    try {
      say({ t: 'reply', id: asked.id, ok: true, value: await answerTo(asked) });
    } catch (e) {
      say({ t: 'reply', id: asked.id, ok: false, message: (e as Error).message });
    }
  },
  clip: ({ text }) => void done.copied.push(text),
  // Only Leaf's At a Glance shows it.
  screen: () => {},
  // As if you said yes there.
  wifi: () => void setTimeout(() => samplePhone.wifi(true), 1500),
  answer: (asked) => {
    done.answers.push(asked);
    if (asked.do === 'dismiss') notifications = notifications.filter((n) => n.key !== asked.key);
    // As messaging apps do: the conversation stays, with what you said in it.
    if (asked.do === 'reply') notifications = notifications.map((n) => (n.key === asked.key ? { ...n, messages: [...(n.messages ?? []), { sender: null, text: asked.text, time: Date.now() }] } : n));
    sayNotifications(notifications.filter((n) => n.key === asked.key));
  },
  arrange: (asked) => {
    done.arranged.push(asked);
    const card = 'card' in asked ? cards.get(asked.card) : undefined;
    if (asked.do === 'add') {
      cards.set(asked.card, { id: asked.card, type: asked.type, title: asked.type, summary: '', by: asked.type === 'app' || asked.type === 'pack' || asked.type === 'remote' ? 'kit' : 'data', collapsed: false, updatedAt: Date.now(), data: asked.data });
      order = [...order, asked.card];
    } else if (asked.do === 'archive') {
      cards.delete(asked.card);
      order = order.filter((id) => id !== asked.card);
    } else if (asked.do === 'order') {
      const named = new Set(asked.order);
      const next = [...asked.order];
      order = order.map((id) => (named.has(id) ? (next.shift() ?? id) : id));
    } else if (card && asked.do === 'group') {
      cards.set(card.id, { ...card, group: asked.group ?? undefined });
    } else if (card && asked.do === 'power') {
      cards.set(card.id, { ...card, deactivated: asked.on ? undefined : { at: Date.now(), auto: false, pinned: false } });
    }
    if (asked.do === 'pin') pins = { ...pins, cards: [...pins.cards.filter((id) => id !== asked.card), ...(asked.on ? [asked.card] : [])] };
    const now = 'card' in asked ? cards.get(asked.card) : undefined;
    sayCards(now ? [now] : []);
    say({ t: 'result', id: asked.id, ok: true });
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

let guard: Guard = { locks: { on: [], shut: [] }, method: 'Windows Hello', unable: null, unprotected: false };
if (globalThis.location?.search.includes('locked')) guard.locks = { on: ['app'], shut: ['app'] };

function lock(more: Partial<Guard['locks']>) {
  guard = { ...guard, locks: { ...guard.locks, ...more } };
  heard({ event: 'locks', locks: guard.locks });
}

/** What the Rust side would do. */
const commands: { [C in keyof Commands]: (...args: Parameters<Commands[C]>) => ReturnType<Commands[C]> | Promise<ReturnType<Commands[C]>> } = {
  begin: () => (guard.locks.shut.includes('app') ? { state: 'locked' } : globalThis.location.search.includes('nokeys') && !guard.unprotected ? { state: 'noKeys', why: 'No keychain in the sample' } : { state: 'ready' }),
  guard: () => guard,
  unlock: ({ area }) => {
    lock({ shut: guard.locks.shut.filter((a) => a !== area) });
    return true;
  },
  set_lock: ({ area, on }) => {
    const rest = guard.locks.on.filter((a) => a !== area);
    lock({ on: on ? [...rest, area] : rest });
    return true;
  },
  leave_keychain: ({ accepted }) => {
    if (accepted.trim() !== 'I accept the risks') throw new Error('Type “I accept the risks” first');
    guard = { ...guard, unprotected: true };
  },
  use_keychain: () => void (guard = { ...guard, unprotected: false }),
  phones: () => (paired ? [{ ...PHONE, connected, fast: connected && (fast || direct.on), way: !connected ? null : done.cableState === 'ready' ? 'cable' : fast ? 'wifi' : direct.on ? 'direct' : 'bluetooth', direct: direct.can, nearby: nearby.there }] : []),
  begin_pairing: () => ({ qr: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 4"><path d="M0 0h2v2H0zM3 3h1v1H3z"/></svg>', seconds: 300 }),
  cancel_pairing: () => {},
  try_address: () => {
    paired = true;
    heard({ event: 'paired', phone: PHONE.id, name: PHONE.name });
  },
  send: ({ message }) => {
    if (connected) setTimeout(() => (answers[message.t] as (said: FromDesk) => void)(message), fast ? 50 : 900);
    return connected;
  },
  unpair: () => {
    paired = false;
    heard({ event: 'unpaired', phone: PHONE.id });
  },
  cached: () => done.kept,
  keep: ({ json }) => void (done.kept = json),
  kept_picture: () => done.picture,
  keep_picture: ({ json }) => void (done.picture = json),
  notify: ({ pop }) => void done.shown.push(`${pop.title}: ${pop.body}`),
  unnotify: ({ keys }) => void (done.unshown = [...done.unshown, ...keys]),
  cable_state: () => done.cableState,
  use_cable: ({ on }) => void (done.cable = on),
  use_nearby: ({ on }) => void (nearby.on = on),
  nearby_state: () => (nearby.on ? nearby.now : { state: 'off', why: null }),
  copy_diary: () => {},
  need_direct: ({ what, on }) => {
    if (on) direct.needs.add(what);
    else direct.needs.delete(what);
    direct.look();
  },
  close_direct: () => {
    direct.needs.clear();
    direct.look();
  },
  direct_unable: () => direct.unable,
  watch_media: ({ on }) => void (on && heard({ event: 'media', players: PLAYERS })),
  media_do: ({ key, command, to }) => {
    PLAYERS = PLAYERS.map((player) => {
      if (player.key !== key) return player;
      const state = command === 'pause' || (command === 'toggle' && player.state === 'playing') ? 'paused' : command === 'seek' ? player.state : 'playing';
      return { ...player, state, positionMs: to ?? player.positionMs };
    });
    heard({ event: 'media', players: PLAYERS });
  },
  share_copies: ({ phone }) => void (done.sharing = phone !== null),
  paste_picture: () => new Promise((resolve) => setTimeout(resolve, 900)),
  copy: ({ text }) => void (done.clipboard = text),
  ask_server: async ({ url, body }) => {
    const answer = await straight(url, body);
    return { status: answer === null ? 404 : 200, location: null, retryAfter: null, type: null, body: answer };
  },
  web: ({ question }) => {
    done.asked.push(question.url);
    throw new Error('There’s no internet in the sample.');
  },
  open_link: ({ url }) => void done.links.push(url),
  get_file: ({ what }) => {
    done.files.push({ get: what });
    return move({ name: nameOf(what), size: 4_200_000, toPhone: false });
  },
  copy_files: ({ ids }) => void done.pasted.push(ids),
  drag_files: ({ ids, picture }) => void done.dragged.push({ ids, picture: !!picture }),
  send_files: ({ folder }) => {
    done.files.push({ from: 'chosen', to: folder });
    move({ name: 'Itinerary.pdf', size: 310_000, toPhone: true });
  },
  send_dropped: ({ folder }) => {
    done.files.push({ from: 'dropped', to: folder });
    move({ name: 'Playlist.m3u', size: 9_000, toPhone: true });
  },
  send_copied: ({ folder }) => {
    done.files.push({ from: 'copied', to: folder });
    move({ name: 'From the computer.docx', size: 40_000, toPhone: true });
  },
  stop_file: () => {},
  update_choices: () => ({ on: true, from: null }),
  look_for_update: () => {
    if (newer.fails) throw new Error('Couldn’t look for updates. Try again later');
    return newer.version ? { version: newer.version, able: newer.able } : null;
  },
  update: async () => {
    for (let percent = 10; percent <= 100; percent += 10) {
      await new Promise((resolve) => setTimeout(resolve, 200));
      heard({ event: 'update', percent });
    }
  },
  show_file: () => {},
  screen_phones: () => screen.phones,
  screen_code: () => '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 4"><path d="M0 0h2v2H0zM3 3h1v1H3z"/></svg>',
  screen_scanned: () => new Promise((done) => (screen.scanned = done)),
  screen_pair: ({ code }) => {
    if (code !== '123456') throw new Error('That didn’t pair. Check the code, which changes each time, and that the phone still shows it');
    screen.phones = [SCREEN];
  },
  open_screen: ({ target }) => void screen.opened.push(target),
  screen_has_app: () => !screen.away,
  screen_app_again: () => void (screen.away = false),
  unlock_app: () => screen.hello,
  screen_about: () => ({ locked: globalThis.location.search.includes('hello'), name: globalThis.location.search.includes('alone') ? new URLSearchParams(globalThis.location.search).get('alone') || 'Spotify' : SCREEN.name, desktop: /desktop|alone/.test(globalThis.location.search), app: globalThis.location.search.includes('alone') ? 'com.spotify.music' : null, look: LOOK, sound: false, dark: false, remembered: screen.remembered, unable: guard.unprotected ? 'LeafDesk’s keys are in a plain file here, so it won’t remember your PIN' : null }),
  screen_input: ({ inputs }) => void screen.inputs.push(...inputs),
  screen_app: ({ name }) => {
    if (name !== 'Clock') throw `Your phone has no app called “${name}”`;
  },
  screen_locked: () => screen.locked,
  unlock_screen: ({ pin, remember, check }) => {
    if (check) screen.locked = true;
    if (!screen.locked) return 'open';
    if (!pin && !screen.remembered) return 'needsPin';
    if (pin && pin !== '2580') return 'wrong';
    screen.remembered ||= remember;
    screen.locked = false;
    return 'openWithPin';
  },
  save_note: ({ name, text }) => (done.saved.push(text), `Downloads/${name}.md`),
  save_note_pdf: ({ name, page }) => (done.saved.push(page), `Downloads/${name}.pdf`),
  forget_pin: () => void (screen.remembered = false),
  is_shown: () => true,
  hide_tray: () => void done.windows.push('tray away'),
  open_main: () => void done.windows.push('main'),
  quit: () => void done.windows.push('quit'),
  show_apps_taskbar: ({ on }) => void done.windows.push(`apps in the taskbar ${on ? 'on' : 'off'}`),
  password_answer: () => {},
  tray_style: () => {},
  show_apps_icon: ({ on }) => void done.windows.push(`apps icon ${on ? 'on' : 'off'}`),
};

/** A LeafDesk to update to: `?update` in the address has one. */
const newer = { version: globalThis.location?.search.includes('update') ? '9.9.9' : null, able: !globalThis.location?.search.includes('byhand'), fails: false };

const SCREEN: ScreenPhone = { serial: 'SERIAL1', hardware: 'SERIAL1', name: PHONE.name, wireless: true, state: 'ready' };
/** Its screen, as adb would have it. */
const screen = { away: false, phones: [] as ScreenPhone[], scanned: (_: boolean) => {}, opened: [] as ScreenTarget[], inputs: [] as ScreenInput[], remembered: false, hello: false, locked: globalThis.location?.search.includes('locked') ?? false, piece: (_: ArrayBuffer) => {}, end: (_: string) => {} };

/** WiFi Direct, as the Rust side would open and close it, only quicker. */
const direct = {
  on: false,
  can: true,
  unable: null as string | null,
  fails: null as string | null,
  needs: new Set<string>(),
  going: undefined as ReturnType<typeof setTimeout> | undefined,
  say: (state: DirectState, why: string | null = null) => heard({ event: 'direct', phone: PHONE.id, state, why }),
  /** As if photos were coming in. */
  speeds: () => {
    if (!direct.on) return;
    heard({ event: 'directSpeed', phone: PHONE.id, down: 12_400_000, up: 86_000 });
    setTimeout(direct.speeds, 1000);
  },
  look: () => {
    const wanted = direct.needs.size > 0;
    if (direct.going || fast || wanted === direct.on) return;
    direct.say(wanted ? 'opening' : 'closing');
    direct.going = setTimeout(() => {
      direct.going = undefined;
      if (wanted && direct.needs.size > 0 && !direct.fails) {
        direct.on = true;
        heard({ event: 'connected', phone: PHONE.id, name: PHONE.name });
        direct.say('on');
        direct.speeds();
      } else {
        if (direct.on) heard({ event: 'connected', phone: PHONE.id, name: PHONE.name });
        direct.on = false;
        if (wanted) direct.needs.clear();
        direct.say('off', wanted ? direct.fails : null);
      }
      direct.look();
    }, 1500);
  },
};

const samplePhone = {
  nearby,
  screen,
  direct,
  ready: SCREEN,
  /** As if the window was closed. */
  shut: () => lock({ shut: guard.locks.on }),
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
  /** Tidies the phone up for a picture of LeafDesk: only these cards, in this order. Real photos are `samplePhotos` (data.ts). */
  pose: (as: { name: string; cards: DeskCard[]; pinned: string[]; glance: typeof GLANCE; notifications: DeskNotification[]; apps?: Partial<DeskApps> }) => {
    PHONE.name = as.name;
    cards.clear();
    for (const card of as.cards) cards.set(card.id, card);
    order = as.cards.map((card) => card.id);
    pins = { cards: as.pinned, onlyThere: false };
    Object.assign(APPS, as.apps);
    glance = as.glance;
    notifications = as.notifications;
    look = { ...look, wallpaper: 'file:///posed.jpg' };
    heard({ event: 'connected', phone: PHONE.id, name: PHONE.name });
    void sayAll();
  },
  /** What's in At a Glance now. */
  glance: (list: typeof GLANCE) => {
    glance = list;
    sayCards([]);
  },
  /** Moves over to WiFi, or from it to Bluetooth. */
  wifi: (on: boolean) => {
    fast = on;
    heard({ event: 'connected', phone: PHONE.id, name: PHONE.name });
  },
  /** Changes how Leaf looks, as in its settings. */
  wear: (more: Partial<DeskLook>) => {
    look = { ...look, ...more };
    void sayAll();
  },
  /** You answer, on the phone, whether files may be used. */
  allowFiles: (allowed: boolean) => {
    filesAllowed = allowed;
    say({ t: 'files', allowed });
  },
  askForFiles: () => void (filesAllowed = false),
  drop: () => heard({ event: 'dropped' }),
  pinsOnlyThere: (onlyThere: boolean) => {
    pins = { ...pins, onlyThere };
    sayCards([]);
  },
  /** As if you'd answered one of the computer's own notifications. */
  popped: (key: string, did: Popped) => heard({ event: 'popped', phone: PHONE.id, key, did }),
  /** As if this window was put away, or came back. */
  show: (on: boolean) => heard({ event: 'shown', on }),
  file: (file: Transfer) => heard({ event: 'file', file }),
  post: (n: DeskNotification) => {
    notifications = [n, ...notifications.filter((o) => o.key !== n.key)];
    sayNotifications([n]);
  },
  status: (more: Partial<DeskPhoneStatus>) => say({ t: 'phone', status: { ...STATUS, ...more } }),
  notice: (message: string) => say({ t: 'notice', message }),
  clip: (text: string) => say({ t: 'clip', text }),
  copy: (text: string) => done.sharing && heard({ event: 'copied', text }),
};

export const sampleHost: Host = {
  call: async (command, ...args) => commands[command](...args),
  passwords: async () => () => {},
  listen: async (listener) => {
    heard = listener;
    Object.assign(globalThis, { samplePhone });
  },
  address: (kind, what) => {
    if (kind === 'video') return 'data:video/mp4,none';
    // "file:///mia.jpg" is the real photo called "mia", when it has one.
    const name = 'uri' in what ? /([^/]+)\.\w+$/.exec(String(what.uri))?.[1] : undefined;
    return `data:image/jpeg;base64,${(name && realPhotos[name]) || picture('p2', 300)}`;
  },
  frame: { minimise: () => {}, maximise: () => {}, close: () => {} },
  // `?screen`, `?tray` or `?apps` in the address: the other windows.
  window: (['screen', 'tray', 'apps'] as const).find((name) => globalThis.location?.search.includes(name)) ?? 'main',
  windows: true,
  watchScreen: async (piece, end, desktop) => {
    Object.assign(globalThis, { samplePhone });
    Object.assign(screen, { piece, end, desktop });
  },
  fit: () => {},
  fullScreen: () => {},
};
