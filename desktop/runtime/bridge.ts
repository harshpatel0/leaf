/** What the window (ui/) and the phone in it (phone/) say to each other. They're one origin, so they just call each other. */
import type { CardInfo } from '@/external/format';
import type { LeafRequest, Route } from '@/external/question';
import type { SurfaceStyle, ThemeId } from '@/consts/colors';

/** What you pointed it at, as the phone needs to know it. */
export interface Mounted {
  /** A server's own address, or `pack://…` for a pack. A new one for each change, so no old picture is kept. */
  url: string;
  name: string;
  cards: CardInfo[];
  /** For a card pack. */
  pack: { code: boolean; sites: string[]; version: string | null; author: string | null; about: string | null } | null;
  /** The Playground's: what was there before it is kept, to come back to. */
  aside?: boolean;
}

/** The ways one card can be seen. */
export type View = 'pinned' | 'collapsed' | 'half' | 'open' | 'full' | 'glance' | 'settings';

export interface Look {
  theme: ThemeId;
  style: SurfaceStyle;
  /** Settings → Compact cards. */
  compact: boolean;
  /** Settings → Slim pinned cards. */
  slim: boolean;
  /** A picture's address. Null: the theme's own colour. */
  wall: string | null;
  /** Leaf's accent colour, as in its settings. */
  accent: string;
}

export interface Showing {
  /** One card by itself, or all of Leaf with your cards on Root. */
  mode: 'card' | 'leaf';
  view: View;
  /** Which card, by its kind. */
  kind: string | null;
}

/** `window.runtime` in the phone. */
export interface Phone {
  mount(source: Mounted | null): void;
  show(showing: Showing): void;
  look(look: Look): void;
  /** Asks Leaf Assistant, letter by letter. */
  ask(words: string): void;
  /** Forgets what your cards kept and were set to, and asks for them afresh. */
  reset(): void;
  refresh(): void;
}

/** `window.runtimeHost` in the window. */
export interface PhoneHost {
  /** A question for the source, and the XML it answers with. */
  carry(route: Route | null, request: LeafRequest): Promise<string>;
  /** One of the source's pictures, as an address that holds all of it. */
  picture(src: string): Promise<string | null>;
  ready(phone: Phone): void;
  /** What Leaf Assistant will answer to, from the cards. */
  phrases(phrases: string[]): void;
  /** The phone changed it itself (a full screen was closed). */
  shown(view: View): void;
}
