import { Channel, invoke, isTauri } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';

import type { NewVersion, ScreenPhone, UpdateChoices } from '../../ui/link/host';

import { sample } from './sample';

/** `Phone` in src-tauri/src/main.rs. */
export interface Phone extends ScreenPhone {
  /** The Leaf on it. Null: it has none, or can't be asked yet. */
  leaf: { version: string } | null;
}

/** How far along an install is. It's downloaded, then copied to the phone. */
export interface Progress {
  copying: boolean;
  /** Out of 1. */
  part: number;
}

/** What the Rust side does (src-tauri/src/main.rs). */
export interface Host {
  /** The newest Leaf there is, from its releases on GitHub. `size` is in bytes. */
  newest(): Promise<{ version: string; size: number }>;
  phones(): Promise<Phone[]>;
  code(): Promise<string>;
  scanned(): Promise<boolean>;
  pair(code: string, address?: string): Promise<void>;
  /** Gets the newest Leaf, unless it's here already, and puts it on the phone. */
  install(serial: string, progress: (now: Progress) => void): Promise<void>;
  /** Opens Leaf on the phone. */
  open(serial: string): Promise<void>;
  updateChoices(): Promise<UpdateChoices>;
  /** A newer Leaf Installer. Null: this is the newest. */
  lookForUpdate(): Promise<NewVersion | null>;
  /** Puts it in place. This closes, and the new one opens. */
  update(percent: (now: number) => void): Promise<void>;
}

const tauriHost: Host = {
  newest: () => invoke('newest'),
  phones: () => invoke('phones'),
  code: () => invoke('code'),
  scanned: () => invoke('scanned'),
  pair: (code, address) => invoke('pair', { code, address }),
  install: (serial, progress) => invoke('install', { serial, progress: new Channel<Progress>(progress) }),
  open: (serial) => invoke('open', { serial }),
  updateChoices: () => invoke('update_choices'),
  lookForUpdate: () => invoke('look_for_update'),
  update: (percent) => invoke('update', { percent: new Channel<number>(percent) }),
};

export const host = isTauri() ? tauriHost : sample;

/** The window's own buttons. Null where the system draws them. */
export const frame = navigator.userAgent.includes('Mac OS') ? null : { minimise: () => void getCurrentWindow().minimize(), close: () => void getCurrentWindow().close() };
