import { invoke, isTauri } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';

import type { FromDesk, ToDesk } from '@/desk/format';

import { sampleHost } from './sample';

export interface Phone {
  id: string;
  name: string;
  connected: boolean;
}

export type DeskEvent =
  | { event: 'paired' | 'connected'; phone: string; name: string }
  | { event: 'disconnected' | 'unpaired'; phone: string }
  /** On this computer, while its clipboard is shared. */
  | { event: 'copied'; text: string }
  | { event: 'message'; phone: string; message: ToDesk };

/** What the Rust side does for the window (src-tauri/src/main.rs). */
export interface Host {
  /** Fails when LeafDesk couldn't start, with why. */
  phones(): Promise<Phone[]>;
  /** `qr`: an SVG. It holds a secret. */
  beginPairing(): Promise<{ qr: string; seconds: number }>;
  cancelPairing(): Promise<void>;
  /** The address Leaf shows, for networks where the phone can't be found. */
  tryAddress(address: string): Promise<void>;
  send(phone: string, message: FromDesk): Promise<boolean>;
  unpair(phone: string): Promise<void>;
  /** What was kept of a phone's cards, encrypted on disk. */
  cached(phone: string): Promise<string | null>;
  keep(phone: string, json: string): Promise<void>;
  /** Shows a notification of this computer's own. */
  notify(title: string, body: string): Promise<void>;
  /** Whether to say what's copied here, as events. */
  shareCopies(on: boolean): Promise<void>;
  /** Puts text on this computer's clipboard. */
  copy(text: string): Promise<void>;
  listen(heard: (event: DeskEvent) => void): Promise<unknown>;
}

const tauriHost: Host = {
  phones: () => invoke('phones'),
  beginPairing: () => invoke('begin_pairing'),
  cancelPairing: () => invoke('cancel_pairing'),
  tryAddress: (address) => invoke('try_address', { address }),
  send: (phone, message) => invoke('send', { phone, message }),
  unpair: (phone) => invoke('unpair', { phone }),
  cached: (phone) => invoke('cached', { phone }),
  keep: (phone, json) => invoke('keep', { phone, json }),
  notify: (title, body) => invoke('notify', { title, body }),
  shareCopies: (on) => invoke('share_copies', { on }),
  copy: (text) => invoke('copy', { text }),
  listen: (heard) => listen<DeskEvent>('desk', ({ payload }) => heard(payload)),
};

/** In a plain browser there is no Rust side, so a made-up phone answers: for working on the look of things. */
export const host: Host = isTauri() ? tauriHost : sampleHost;
