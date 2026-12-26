import { Channel, invoke, isTauri } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';

import type { ScreenPhone } from '../../ui/link/host';

import { sample } from './sample';

/** `Phone` in src-tauri/src/main.rs. */
export interface Phone extends ScreenPhone {
  /** The Leaf on it. Null: it has none, or can't be asked yet. */
  leaf: { version: string } | null;
}

/** What the Rust side does (src-tauri/src/main.rs). */
export interface Host {
  /** The Leaf that comes with this. */
  bundled(): Promise<{ version: string }>;
  phones(): Promise<Phone[]>;
  code(): Promise<string>;
  scanned(): Promise<boolean>;
  pair(code: string, address?: string): Promise<void>;
  /** `sent`: how much of it is on the phone, out of 1. */
  install(serial: string, sent: (part: number) => void): Promise<void>;
  /** Opens Leaf on the phone. */
  open(serial: string): Promise<void>;
}

const tauriHost: Host = {
  bundled: () => invoke('bundled'),
  phones: () => invoke('phones'),
  code: () => invoke('code'),
  scanned: () => invoke('scanned'),
  pair: (code, address) => invoke('pair', { code, address }),
  install: (serial, sent) => invoke('install', { serial, sent: new Channel<number>(sent) }),
  open: (serial) => invoke('open', { serial }),
};

export const host = isTauri() ? tauriHost : sample;

/** The window's own buttons. Null where the system draws them. */
export const frame = navigator.userAgent.includes('Mac OS') ? null : { minimise: () => void getCurrentWindow().minimize(), close: () => void getCurrentWindow().close() };
