import type { LucideIcon } from 'lucide-react-native';
import type { ComponentType } from 'react';

import type { DeskPermission, ToDesk } from '@/desk/format';

import type { Area, HostEvent } from './host';

/** Where on the first page: across the top, beside the cards on a wide window, and above them or left out on a narrow one. */
export type Place = 'top' | 'left' | 'middle' | 'right';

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
  /** Beside the phone's name, while it's connected. */
  Status?: ComponentType;
  /** At the end of the title bar, while it's connected. */
  Tool?: ComponentType;
  /** Its part of LeafDesk's own settings, phone or no phone. */
  Settings?: ComponentType;
  /** Something to say in passing: a `Toast` (parts/Toast.tsx) or null. It goes in the corner with the others, while it's connected. */
  Toast?: ComponentType;
  /** Over whatever page is open, while it's connected. It places itself. */
  Over?: ComponentType;
  /** On the first page, in the order features are listed. `permission`: only for phones that allow it. `wifi`: too much for Bluetooth. `lock`: what it's behind when that's locked. `roomy`: not in a narrow window. */
  home?: { place: Place; roomy?: boolean; wifi?: boolean; lock?: Area; permission?: DeskPermission; Panel: ComponentType };
  /** A page of its own. `permission`: only for phones that allow it. It fills the window and scrolls itself. `wifi` and `lock`: as for `home`. */
  page?: { label: string; wifi?: boolean; lock?: Area; Icon: LucideIcon; permission?: DeskPermission; Page: ComponentType };
}
