import { Channel, invoke, isTauri } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { getCurrentWindow } from '@tauri-apps/api/window';

import type { UpdateChoices } from '../../ui/link/host';

/** `Source` in src-tauri/src/source.rs. */
export type Read = { type: 'xml'; text: string } | { type: 'pack'; names: string[]; files: Record<string, string>; pictures: Record<string, string> };

/** `Answered` in src-tauri/src/web.rs. `body` is in base64; null: it's bigger than was asked for. */
export interface Answered {
  status: number;
  location: string | null;
  retryAfter: string | null;
  contentType: string | null;
  body: string | null;
}

export type { UpdateChoices };

/** `NewVersion` in ../../updates. `able`: it can put itself in place. */
export interface NewVersion {
  version: string;
  able: boolean;
}

/** What the Rust side does (src-tauri/src/main.rs). */
export interface Host {
  /** What it was started with. */
  initial(): Promise<string | null>;
  pick(folder: boolean): Promise<string | null>;
  read(path: string): Promise<Read>;
  /** `changed` is heard when it's saved. */
  watch(path: string | null): Promise<void>;
  ask(url: string, method: string, headers: Record<string, string>, body: string | null, most: number): Promise<Answered>;
  runCode(script: string, most: number): Promise<{ output: string; logged: string[] }>;
  onChanged(changed: () => void): void;
  /** Something dropped on the window, and whether anything is being held over it. */
  onDropped(dropped: (path: string) => void, over: (held: boolean) => void): void;
  updateChoices(): Promise<UpdateChoices>;
  /** A newer Leaf Runtime. Null: this is the newest. */
  lookForUpdate(): Promise<NewVersion | null>;
  /** Puts it in this one's place and starts it. */
  update(percent: (now: number) => void): Promise<void>;
}

const tauriHost: Host = {
  initial: () => invoke('initial'),
  pick: (folder) => invoke('pick', { folder }),
  read: (path) => invoke('read', { path }),
  watch: (path) => invoke('watch', { path }),
  ask: (url, method, headers, body, most) => invoke('ask', { url, method, headers, body, most }),
  runCode: (script, most) => invoke('run_code', { script, most }),
  onChanged: (changed) => void listen('changed', changed),
  onDropped: (dropped, over) =>
    void getCurrentWebview().onDragDropEvent(({ payload }) => {
      if (payload.type === 'over') return;
      over(payload.type === 'enter' && payload.paths.length > 0);
      if (payload.type === 'drop' && payload.paths[0]) dropped(payload.paths[0]);
    }),
  updateChoices: () => invoke('update_choices'),
  lookForUpdate: () => invoke('look_for_update'),
  update: (percent) => invoke('update', { percent: new Channel<number>(percent) }),
};

const onlyApp = () => Promise.reject(new Error('That needs the app, not a browser.'));
/** In a browser, while working on the window: XML pasted in works, and nothing that needs the computer. */
const browserHost: Host = {
  initial: async () => null,
  pick: onlyApp,
  read: onlyApp,
  watch: async () => {},
  ask: onlyApp,
  runCode: onlyApp,
  onChanged: () => {},
  onDropped: () => {},
  updateChoices: async () => ({ on: true, from: null }),
  lookForUpdate: async () => null,
  update: onlyApp,
};

export const host = isTauri() ? tauriHost : browserHost;

/** The window's own buttons. Null where the system draws them. */
export const frame = navigator.userAgent.includes('Mac OS')
  ? null
  : { minimise: () => void getCurrentWindow().minimize(), maximise: () => void getCurrentWindow().toggleMaximize(), close: () => void getCurrentWindow().close() };
