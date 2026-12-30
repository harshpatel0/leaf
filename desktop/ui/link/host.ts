import { Channel, convertFileSrc, invoke, isTauri } from '@tauri-apps/api/core';
import { LogicalSize } from '@tauri-apps/api/dpi';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';

import type { DeskFileRef, DeskLook, DeskPlayer, FromDesk, ToDesk } from '@/desk/format';

import { sampleHost } from '../sample';

export interface Phone {
  id: string;
  name: string;
  connected: boolean;
  /** Connected over the network, WiFi Direct or by cable. Otherwise it's Bluetooth, which only takes small things. */
  fast: boolean;
  /** Null when it isn't connected. */
  way: 'cable' | 'wifi' | 'direct' | 'bluetooth' | null;
  /** It can do WiFi Direct, and may. */
  direct: boolean;
  /** What it last said is in the way of Bluetooth at its end: `switch` is the one in Leaf. Null: nothing, or an older Leaf that doesn't say. */
  nearby: 'switch' | 'off' | 'permission' | 'failed' | null;
}

/** How Bluetooth is going on this computer (`NearbyNow` in core/src/nearby.rs). */
export interface NearbyNow {
  state: 'idle' | 'off' | 'missing' | 'asleep' | 'broken' | 'listening' | 'reaching';
  /** What went wrong. While `listening`: the last time your phone was found. */
  why: string | null;
}

/** `DirectState` in core/src/direct.rs. */
export type DirectState = 'opening' | 'on' | 'closing' | 'off';

/** How a file is going (`Transfer` in core/src/transfers.rs). */
export interface Transfer {
  id: number;
  phone: string;
  /** Empty until the phone has said. */
  name: string;
  size: number;
  bytes: number;
  toPhone: boolean;
  state: 'waiting' | 'moving' | 'done' | 'failed' | 'stopped';
  /** Why it failed. */
  message: string | null;
}

/** What can be locked (`Area` in src-tauri/src/locks.rs). */
export type Area = 'app' | 'photos' | 'files' | 'screen' | 'apps';

export interface Locks {
  on: Area[];
  /** On, and closed right now. */
  shut: Area[];
}

/** `Guard` in src-tauri/src/features/guard.rs. */
export interface Guard {
  locks: Locks;
  /** What you're asked with here: "Windows Hello", "Touch ID" and so on. */
  method: string;
  /** Why you can't be asked here. Null: you can. */
  unable: string | null;
  /** LeafDesk's keys are in a plain file, which you accepted. */
  unprotected: boolean;
}

/** A phone whose screen can be had, or soon (`Found` in mirror/src/adb.rs). */
export interface ScreenPhone {
  serial: string;
  /** Its serial number, whichever way it's connected. */
  hardware: string;
  name: string;
  wireless: boolean;
  /** `asking`: it's asking whether to allow this computer. */
  state: 'ready' | 'asking' | 'away';
}

/** `Target` in src-tauri/src/features/screen.rs. */
export interface ScreenTarget {
  /** The paired phone it's opened beside. */
  phone: string;
  hardware: string;
  name: string;
  /** A desktop beside the phone's own screen, instead of that. */
  desktop: boolean;
  /** Opens this app there, by its package. */
  app: string | null;
  /** It gets a window to itself, on a desktop with nothing else on it. `width` and `height`: how big, as you last had it. */
  alone: { package: string; name: string; icon: string | null; width: number; height: number } | null;
  /** The picture's longer side. 0: as it is on the phone. */
  size: number;
  /** Millions of bits a second. */
  rate: number;
  sound: boolean;
  dark: boolean;
  look: DeskLook | null;
}

/** `About` in the same file. */
export interface ScreenAbout {
  name: string;
  desktop: boolean;
  /** The package of the app that has this window to itself, whose name `name` is. */
  app: string | null;
  look: DeskLook | null;
  sound: boolean;
  dark: boolean;
  /** Its PIN is. */
  remembered: boolean;
  /** Why its PIN can't be. Null: it can. */
  unable: string | null;
  /** It's an app that's waiting to be unlocked. */
  locked: boolean;
}

/** `Desktop` in mirror/src/screen.rs: how big, in its own pixels, and how many of those are an inch to Android. */
export interface ScreenDesktop {
  width: number;
  height: number;
  dpi: number;
}

/** On the picture, and how big the picture is. */
export interface ScreenAt {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** `Input` in mirror/src/control.rs. */
export type ScreenInput =
  | { do: 'touch'; press: 'down' | 'up' | 'move'; at: ScreenAt; finger: 0 | 1 }
  | { do: 'mouse'; press: 'down' | 'up' | 'move'; at: ScreenAt; button: number; buttons: number }
  | { do: 'scroll'; at: ScreenAt; across: number; down: number }
  | { do: 'key'; press: 'down' | 'up'; code: number; repeat: number; meta: number }
  | { do: 'text' | 'paste'; text: string }
  | { do: 'back'; press: 'down' | 'up' }
  | { do: 'light'; on: boolean }
  | { do: 'size'; width: number; height: number }
  | { do: 'notifications' | 'quickSettings' | 'rotate' };

/** `Unlocked` in mirror/src/unlock.rs. */
export type Unlocked = 'open' | 'openWithPin' | 'needsPin' | 'wrong';

/** `Choices` in desktop/updates: updates.ts, as this was built. */
export interface UpdateChoices {
  on: boolean;
  /** Someone's own folder of releases. Null: Leaf's. */
  from: string | null;
}

/** `NewVersion` in src-tauri/src/features/updates.rs. */
export interface NewVersion {
  version: string;
  /** There's one for this system that LeafDesk can put in place itself. Otherwise the website says what there is. */
  able: boolean;
}

/** `Begun` in src-tauri/src/running.rs. `noKeys`: the system's keychain can't be used. */
export type Begun = { state: 'ready' } | { state: 'locked' } | { state: 'noKeys' | 'broken'; why: string };

/** `Answer` in src-tauri/src/features/servers.rs. */
export interface ServerAnswer {
  status: number;
  /** The headers that matter. */
  location: string | null;
  retryAfter: string | null;
  type: string | null;
  /** Null: there was more than `most`. */
  body: string | null;
}

/** `Question` and `Answer` in src-tauri/src/features/web.rs. */
export interface WebQuestion {
  url: string;
  method: string;
  headers: [name: string, value: string][];
  body: string | null;
}

export interface WebAnswer {
  status: number;
  /** Where it came from in the end. */
  url: string;
  headers: [name: string, value: string][];
  /** In base64. */
  body: string;
}

/** Pictures and videos at addresses of LeafDesk's own (src-tauri/src/scheme.rs): one on the internet, one of Leaf's on the phone, or part of a video on it. */
export interface Addresses {
  web: { url: string };
  /** `icon`: it's an app's, to be kept on this computer. `kept`: only if it's here already, as it's Bluetooth. */
  phone: { phone: string; uri: string; icon?: 'kept' | 'full' };
  video: { phone: string } & DeskFileRef;
}

/** One of the phone's notifications, as this computer's own (src-tauri/src/features/notify.rs). */
export interface Pop {
  phone: string;
  key: string;
  app: string;
  title: string;
  body: string;
  /** A picture on the phone. `person`: it's of who wrote. `icon`: it's the app's. */
  picture: string | null;
  icon: boolean;
  person: boolean;
  /** What to say in the empty reply box. Null: it can't be replied to. */
  reply: string | null;
  actions: { index: number; title: string }[];
}

export type Popped = { do: 'open' } | { do: 'write' } | { do: 'reply'; text: string } | { do: 'action'; index: number };

/** What the Rust side can be asked: a command of src-tauri/src, what it takes and what it gives. A feature adds its own here. */
export interface Commands {
  /** Starts everything, or says what's in the way. Can wait on the system's keychain. */
  begin: () => Begun;
  guard: () => Guard;
  /** Asks that it's you, then opens it for a while. False: you said no. */
  unlock: (args: { area: Area }) => boolean;
  /** Asks that it's you first, whichever way. */
  set_lock: (args: { area: Area; on: boolean }) => boolean;
  /** Keeps LeafDesk's keys in a plain file. `accepted`: what you typed. */
  leave_keychain: (args: { accepted: string }) => void;
  use_keychain: () => void;
  phones: () => Phone[];
  /** `qr`: an SVG. It holds a secret. */
  begin_pairing: () => { qr: string; seconds: number };
  cancel_pairing: () => void;
  /** The address Leaf shows, for networks where the phone can't be found. */
  try_address: (args: { address: string }) => void;
  /** False when that phone isn't connected. */
  send: (args: { phone: string; message: FromDesk }) => boolean;
  unpair: (args: { phone: string }) => void;
  /** What was kept of a phone, encrypted on disk. */
  cached: (args: { phone: string }) => string | null;
  keep: (args: { phone: string; json: string }) => void;
  /** The picture behind everything, which is far larger than the rest and hardly ever another. */
  kept_picture: (args: { phone: string }) => string | null;
  keep_picture: (args: { phone: string; json: string }) => void;
  /** Shows a notification of this computer's own. What's done with it comes as `popped` events. */
  notify: (args: { pop: Pop }) => void;
  /** Takes those away again. */
  unnotify: (args: { phone: string; keys: string[] }) => void;
  /** Whether to look for phones on a cable. Fails when it can't. */
  use_cable: (args: { on: boolean }) => void;
  /** How the phone on a cable is. Null: this computer sees none. */
  cable_state: () => ScreenPhone['state'] | null;
  /** Whether to listen for phones over Bluetooth. Off also ends a connection that's over it. */
  use_nearby: (args: { on: boolean }) => void;
  nearby_state: () => NearbyNow;
  /** Puts what happened to the connections lately on this computer's clipboard. */
  copy_diary: () => void;
  /** WiFi Direct with a phone that's on Bluetooth: `what` in this window needs it, or no longer does. It opens for the first and closes a little after the last, and says so as `direct` events. `always` and `session`: you want it in place of Bluetooth. */
  need_direct: (args: { phone: string; what: string; on: boolean }) => void;
  /** Now, whatever still needs it. */
  close_direct: (args: { phone: string }) => void;
  /** Why this computer can't do it. Null: it can. */
  direct_unable: () => string | null;
  /** Whether to say what's playing on this computer, as `media` events. Asked again, it says all of it again. */
  watch_media: (args: { on: boolean }) => void;
  /** One of a player's buttons. `to`: where to, in milliseconds, for `seek`. */
  media_do: (args: { key: string; command: string; to: number | null }) => void;
  /** The phone that gets what's copied here: text as `copied` events, for the window to send, and pictures by themselves. Null: none. */
  share_copies: (args: { phone: string | null }) => void;
  /** Puts text on this computer's clipboard. */
  copy: (args: { text: string }) => void;
  /** Puts the picture on this computer's clipboard on the phone's, and comes back once it's there. */
  paste_picture: () => void;
  /**
   * Asks a card's own server something (POST), or for a picture (GET, without a `body`; it comes in base64). At most `most` bytes, never
   * a redirect. Fails with why when the server couldn't be reached at all.
   */
  ask_server: (args: { url: string; accept: string; body?: string; most: number }) => ServerAnswer;
  /** Asks something on the internet, for a card. Never anything on this computer or its network. */
  web: (args: { question: WebQuestion }) => WebAnswer;
  /** Opens a web page in the browser. */
  open_link: (args: { url: string }) => void;
  /** Brings a file from the phone to Downloads/LeafDesk, or its Copied folder. Gives its number; how it goes comes as `file` events. */
  get_file: (args: { phone: string; what: DeskFileRef; copied: boolean }) => number;
  /** Puts files that came from the phone on the clipboard, by their numbers. */
  copy_files: (args: { ids: number[] }) => void;
  /** Has the system drag them, while the mouse is still held. Ends when they're dropped somewhere or not. `picture`: a PNG in base64, for beside the mouse. */
  drag_files: (args: { ids: number[]; picture?: string }) => void;
  /** Asks which files, and sends them to a folder on the phone. Without one, to its downloads. */
  send_files: (args: { phone: string; folder?: string }) => void;
  /** Sends what was last dropped on the window. */
  send_dropped: (args: { phone: string; folder?: string }) => void;
  /** Sends the files on this computer's clipboard. Fails when there are none. */
  send_copied: (args: { phone: string; folder?: string }) => void;
  /** Asks where, and saves a note there as Markdown. Gives where in words, or null if you backed out. */
  save_note: (args: { name: string; text: string }) => string | null;
  /** The same as a PDF of a page of HTML, printed by the computer's own Chromium browser. */
  save_note_pdf: (args: { name: string; page: string }) => string | null;
  stop_file: (args: { id: number }) => void;
  /** Asks GitHub for the newest LeafDesk. Null: this is it. */
  update_choices: () => UpdateChoices;
  look_for_update: () => NewVersion | null;
  /** Downloads and installs the one that was found, then starts it. How far along it is comes as `update` events. */
  update: () => void;
  /** Shows a file that came from the phone, in the file manager. */
  show_file: (args: { id: number }) => void;
  /** Starts adb if it isn't running. */
  screen_phones: () => ScreenPhone[];
  /** For the phone to scan in its wireless debugging settings: an SVG. It holds a secret. */
  screen_code: () => string;
  /** Waits until that code is scanned. False: there's another by now. */
  screen_scanned: () => boolean;
  /** With the numbers the phone shows, and its address if it can't be found. */
  screen_pair: (args: { code: string; address?: string }) => void;
  open_screen: (args: { target: ScreenTarget }) => void;
  /** These are for the window with the screen in it, along with `watchScreen`. */
  /** Asks that it's you, for the app in this window. False: you said no. */
  unlock_app: () => boolean;
  screen_about: () => ScreenAbout;
  screen_input: (args: { inputs: ScreenInput[] }) => void;
  /** Opens an app on the desktop, by its name. */
  screen_app: (args: { name: string }) => void;
  /** Whether the app this window is for is still in it. It could be closed by now, or on the phone's own screen. */
  screen_has_app: () => boolean;
  /** Opens it here again. */
  screen_app_again: () => void;
  /** Whether the phone's lock screen is in the way. */
  screen_locked: () => boolean;
  /** Without a `pin`, the one that's remembered is used. `remember`: once it has worked. `check`: locks the phone first, to try it. */
  unlock_screen: (args: { pin?: string; remember: boolean; check?: boolean }) => Unlocked;
  forget_pin: () => void;
  /** Whether this window can be seen. After that, `shown` events say. */
  is_shown: () => boolean;
  /** Which tray window a click brings up: it's shaped for it, and pinned apps in the taskbar go to its Drawer page. */
  tray_style: (args: { leaf: boolean }) => void;
  password_answer: (args: { password: string | null }) => void;
  /** These are for the tray's windows: puts them away, opens the other, or ends LeafDesk altogether. */
  hide_tray: () => void;
  open_main: () => void;
  quit: () => void;
  /** Whether the phone's apps have an icon of their own there. */
  show_apps_icon: (args: { on: boolean }) => void;
  show_apps_taskbar: (args: { on: boolean }) => void;
}

/** What the Rust side says by itself. A feature adds its own here. */
export interface PasswordAsked {
  why: string;
  wrong: string | null;
}

export type HostEvent =
  | { event: 'paired' | 'connected'; phone: string; name: string }
  | { event: 'disconnected' | 'unpaired' | 'able'; phone: string }
  /** `why`: it's off because it didn't work. */
  | { event: 'direct'; phone: string; state: DirectState; why: string | null }
  /** What's moving over it right now, in bytes a second. `down`: from the phone. */
  | { event: 'directSpeed'; phone: string; down: number; up: number }
  | { event: 'message'; phone: string; message: ToDesk }
  | { event: 'copied'; text: string }
  /** Everything playing or paused on this computer. `art` is a `data:` address. */
  | { event: 'media'; players: DeskPlayer[] }
  | { event: 'locks'; locks: Locks }
  | { event: 'file'; file: Transfer }
  /** A notification of the phone's was clicked or answered, where this computer shows its own. `write`: you want to type a reply here. */
  | { event: 'popped'; phone: string; key: string; did: Popped }
  /** Files were dropped on the window. */
  | { event: 'dropped' }
  /** How much of a new LeafDesk has downloaded. */
  | { event: 'update'; percent: number }
  /** This window came up, or was put away. */
  | { event: 'shown'; on: boolean }
  /** Three fingers on the touchpad while the tray's window is up (src-tauri/src/touchpad.rs, Windows only). */
  | { event: 'swipe'; way: 'up' | 'down' }
  /** Fingers came down to scroll or swipe (src-tauri/src/fingers.rs, Mac only). */
  | { event: 'fingers' }
  /** The tray's Leaf was asked for its apps, from the taskbar. */
  | { event: 'page'; page: 'drawer' };

export interface Host {
  call<C extends keyof Commands>(command: C, ...args: Parameters<Commands[C]>): Promise<ReturnType<Commands[C]>>;
  listen(heard: (event: HostEvent) => void): Promise<unknown>;
  /** The system has no way to ask that it's you, so this window does (parts/PasswordPrompt.tsx). */
  passwords(heard: (asked: PasswordAsked) => void): Promise<() => void>;
  /** For `source` and `src`. */
  address<K extends keyof Addresses>(kind: K, what: Addresses[K]): string;
  /** The window's own buttons. Null where the system draws them. */
  frame: { minimise: () => void; maximise: () => void; close: () => void } | null;
  /** Which this is: LeafDesk itself, the phone's screen, or what comes up from either icon in the tray. */
  window: 'main' | 'screen' | 'tray' | 'apps';
  /** Windows, which has a taskbar. */
  windows: boolean;
  /** Shows the phone's screen: each piece as it comes (ui/screen/pieces.ts), and in the end why it stopped. `desktop`: how big to make it, if it's one. */
  watchScreen(piece: (bytes: ArrayBuffer) => void, ended: (why: string) => void, desktop: ScreenDesktop | null): Promise<void>;
  /** Makes this window that big. */
  fit(width: number, height: number): void;
  fullScreen(on: boolean): void;
}

/** A few at a time come as something a text is made of, not as bytes. */
const bytesOf = (piece: ArrayBuffer | number[]): ArrayBuffer => (Array.isArray(piece) ? new Uint8Array(piece).buffer : piece);

const nameOf = (label: string): Host['window'] => (label === 'tray' || label === 'apps' ? label : label === 'screen' || label.startsWith('app-') ? 'screen' : 'main');

const mac = navigator.userAgent.includes('Mac OS');

const tauriHost: Host = {
  call: (command, ...args) => invoke(command, args[0]),
  listen: (heard) => listen<HostEvent>('desk', ({ payload }) => heard(payload)),
  passwords: (heard) => listen<PasswordAsked>('password', ({ payload }) => heard(payload)),
  address: (kind, what) => `${convertFileSrc(kind, 'leaf')}?${new URLSearchParams({ ...what }).toString()}`,
  frame: mac
    ? null
    : {
        minimise: () => void getCurrentWindow().minimize(),
        maximise: () => void getCurrentWindow().toggleMaximize(),
        close: () => void getCurrentWindow().close(),
      },
  window: isTauri() ? nameOf(getCurrentWindow().label) : 'main',
  windows: navigator.userAgent.includes('Windows'),
  watchScreen: (piece, ended, desktop) => {
    const to = new Channel<ArrayBuffer | number[] | { ended: string }>((said) => ('ended' in said ? ended(said.ended) : piece(bytesOf(said))));
    return invoke('start_screen', { to, desktop });
  },
  fit: (width, height) => void getCurrentWindow().setSize(new LogicalSize(width, height)),
  fullScreen: (on) => void getCurrentWindow().setFullscreen(on),
};

/** In a plain browser there is no Rust side, so a made-up phone answers: for working on the look of things. */
export const host: Host = isTauri() ? tauriHost : sampleHost;

/** Each window hears everything. What's to happen once, such as showing a notification, is up to the main one, which is always there. */
export const leads = host.window === 'main';
