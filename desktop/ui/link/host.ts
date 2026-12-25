import { convertFileSrc, invoke, isTauri } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';

import type { DeskFileRef, FromDesk, ToDesk } from '@/desk/format';

import { sampleHost } from '../sample';

export interface Phone {
  id: string;
  name: string;
  connected: boolean;
  /** Connected over the network. Otherwise it's Bluetooth, which only takes small things. */
  fast: boolean;
}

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

/** What can be locked with Windows Hello (`Area` in src-tauri/src/locks.rs). */
export type Area = 'app' | 'photos' | 'files' | 'screen';

export interface Locks {
  on: Area[];
  /** On, and closed right now. */
  shut: Area[];
}

/** `Guard` in src-tauri/src/features/guard.rs. */
export interface Guard {
  locks: Locks;
  /** Why Windows Hello can't be used here. Null: it can. */
  unable: string | null;
  /** LeafDesk's keys are in a plain file, which you accepted. */
  unprotected: boolean;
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
  phone: { phone: string; uri: string };
  video: { phone: string } & DeskFileRef;
}

/** What the Rust side can be asked: a command of src-tauri/src, what it takes and what it gives. A feature adds its own here. */
export interface Commands {
  /** Starts everything, or says what's in the way. Can wait on the system's keychain. */
  begin: () => Begun;
  guard: () => Guard;
  /** Asks Windows Hello, then opens it for a while. False: you said no. */
  unlock: (args: { area: Area }) => boolean;
  /** Asks Windows Hello first, whichever way. */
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
  /** Shows a notification of this computer's own. */
  notify: (args: { title: string; body: string }) => void;
  /** Whether to say what's copied here, as `copied` events. */
  share_copies: (args: { on: boolean }) => void;
  /** Puts text on this computer's clipboard. */
  copy: (args: { text: string }) => void;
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
  /** Asks which files, and sends them to a folder on the phone. Without one, to its downloads. */
  send_files: (args: { phone: string; folder?: string }) => void;
  /** Sends what was last dropped on the window. */
  send_dropped: (args: { phone: string; folder?: string }) => void;
  /** Sends the files on this computer's clipboard. Fails when there are none. */
  send_copied: (args: { phone: string; folder?: string }) => void;
  stop_file: (args: { id: number }) => void;
  /** Shows a file that came from the phone, in the file manager. */
  show_file: (args: { id: number }) => void;
}

/** What the Rust side says by itself. A feature adds its own here. */
export type HostEvent =
  | { event: 'paired' | 'connected'; phone: string; name: string }
  | { event: 'disconnected' | 'unpaired'; phone: string }
  | { event: 'message'; phone: string; message: ToDesk }
  | { event: 'copied'; text: string }
  | { event: 'locks'; locks: Locks }
  | { event: 'file'; file: Transfer }
  /** Files were dropped on the window. */
  | { event: 'dropped' };

export interface Host {
  call<C extends keyof Commands>(command: C, ...args: Parameters<Commands[C]>): Promise<ReturnType<Commands[C]>>;
  listen(heard: (event: HostEvent) => void): Promise<unknown>;
  /** For `source` and `src`. */
  address<K extends keyof Addresses>(kind: K, what: Addresses[K]): string;
  /** The window's own buttons. Null where the system draws them. */
  frame: { minimise: () => void; maximise: () => void; close: () => void } | null;
}

const mac = navigator.userAgent.includes('Mac OS');

const tauriHost: Host = {
  call: (command, ...args) => invoke(command, args[0]),
  listen: (heard) => listen<HostEvent>('desk', ({ payload }) => heard(payload)),
  address: (kind, what) => `${convertFileSrc(kind, 'leaf')}?${new URLSearchParams({ ...what }).toString()}`,
  frame: mac
    ? null
    : {
        minimise: () => void getCurrentWindow().minimize(),
        maximise: () => void getCurrentWindow().toggleMaximize(),
        close: () => void getCurrentWindow().close(),
      },
};

/** In a plain browser there is no Rust side, so a made-up phone answers: for working on the look of things. */
export const host: Host = isTauri() ? tauriHost : sampleHost;
