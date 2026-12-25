import { invoke, isTauri } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';

import type { FromDesk, ToDesk } from '@/desk/format';

import { sampleHost } from '../sample';

export interface Phone {
  id: string;
  name: string;
  connected: boolean;
}

/** What the Rust side can be asked: a command of src-tauri/src, what it takes and what it gives. A feature adds its own here. */
export interface Commands {
  /** Fails when LeafDesk couldn't start, with why. */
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
}

/** What the Rust side says by itself. A feature adds its own here. */
export type HostEvent =
  | { event: 'paired' | 'connected'; phone: string; name: string }
  | { event: 'disconnected' | 'unpaired'; phone: string }
  | { event: 'message'; phone: string; message: ToDesk }
  | { event: 'copied'; text: string };

export interface Host {
  call<C extends keyof Commands>(command: C, ...args: Parameters<Commands[C]>): Promise<ReturnType<Commands[C]>>;
  listen(heard: (event: HostEvent) => void): Promise<unknown>;
}

const tauriHost: Host = {
  call: (command, ...args) => invoke(command, args[0]),
  listen: (heard) => listen<HostEvent>('desk', ({ payload }) => heard(payload)),
};

/** In a plain browser there is no Rust side, so a made-up phone answers: for working on the look of things. */
export const host: Host = isTauri() ? tauriHost : sampleHost;
