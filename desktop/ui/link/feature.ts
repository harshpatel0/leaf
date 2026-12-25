import type { ComponentType } from 'react';

import type { DeskPermission, ToDesk } from '@/desk/format';

import type { HostEvent } from './host';

/**
 * One thing LeafDesk does, on the computer's side (src/desk/feature.ts is the phone's). A new one is a folder in features/,
 * listed in features/index.ts. Each keeps its own store and knows nothing of the others; link.ts passes messages around.
 */
export interface WindowFeature {
  /** Names what it keeps between runs. Never change it. */
  name: string;
  hear?: { [T in ToDesk['t']]?: (message: Extract<ToDesk, { t: T }>) => void };
  /** From the Rust side. */
  event?: { [E in HostEvent['event']]?: (event: Extract<HostEvent, { event: E }>) => void };
  /** Once, as the window opens. */
  start?: () => void;
  /** Just connected, or permissions changed. */
  allowed?: (may: DeskPermission[]) => void;
  /** The connection ended. Anything the phone wouldn't want lying around goes. */
  gone?: () => void;
  /** Another phone will be shown: forget this one. Comes after `gone`. */
  clear?: () => void;
  /** Something to keep, encrypted, for while the phone is away: given back to `restore` the next time. */
  keep?: () => unknown;
  restore?: (kept: unknown) => void;
  /** Under the phone's name. */
  Status?: ComponentType;
  /** Above every page. */
  Above?: ComponentType;
  /** On the first page, in the order features are listed. */
  Home?: ComponentType;
  /** A page of its own, for phones that allow it. */
  page?: { label: string; permission: DeskPermission; Page: ComponentType };
}
