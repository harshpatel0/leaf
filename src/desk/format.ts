import type { AccentTone, SurfaceStyle, ThemeId } from '@/consts/colors';
import type { FontFamilyId } from '@/consts/fonts';
import type { RootCard } from '@/data/rootStore';
import type { DeskPermission, DeskPhoneStatus } from '@/native/desk';

export type { DeskPermission, DeskPhoneStatus };

/** What Leaf and LeafDesk say to each other (docs/LEAFDESK_PROTOCOL.md). Both apps import this file. */

/** A card on LeafDesk. */
export interface DeskCard extends Omit<RootCard, 'type'> {
  /** Not always one the computer knows: either side can be newer than the other. */
  type: string;
  /** Has all it needs to be drawn with the card's own code. Otherwise `data` is empty, and there's only its title and summary. */
  full: boolean;
  title: string;
  /** One line about it. */
  summary: string;
  /** What it draws from besides `data` (src/desk/cards/kind.ts). */
  extra?: unknown;
}

/** Leaf's look, so LeafDesk's is the same. */
export interface DeskLook {
  theme: ThemeId;
  accent: string;
  accentTone: AccentTone;
  surfaceStyle: SurfaceStyle;
  fontFamily: FontFamilyId;
  /** The Material You colour. */
  seed: string | null;
}

export interface DeskNotification {
  key: string;
  app: string;
  title: string;
  text: string;
  time: number;
  /** A chat's latest messages. No sender: it was you. */
  messages?: { sender: string | null; text: string; time: number }[];
  canReply: boolean;
  /** The app's own buttons. */
  actions: { index: number; title: string }[];
}

export interface DeskPhoto {
  id: string;
  time: number;
  video: boolean;
  name: string;
  size: number;
}

export interface DeskFile {
  name: string;
  folder: boolean;
  size: number;
  time: number;
}

/**
 * What a computer can ask: what goes with each question, and what comes back. These are answered by
 * modules/desk-module (DeskShare.kt), not in JS.
 */
export interface DeskQuestions {
  /** Newest first, a page at a time. `before`: from the last page; null when that was all. */
  photos: { with: { before?: string }; gives: { items: DeskPhoto[]; before: string | null } };
  /** A photo, or a still from a video, no larger than `size` each way: a JPEG in base64. */
  picture: { with: { photo: string; size: number }; gives: string };
  /** What's in a folder, by its path in the phone's shared storage (`''` for the top). `more`: there's too much to list. */
  folder: { with: { path: string }; gives: { items: DeskFile[]; more: boolean } };
}

/** A file on the phone. */
export type DeskFileRef = { photo: string } | { path: string };

export type ToDesk =
  /** `may`: what this computer is allowed to do. The phone checks again each time. */
  | { t: 'hello'; may: DeskPermission[]; look: DeskLook }
  | { t: 'phone'; status: DeskPhoneStatus }
  /** As `cards`, newest first. Only with the `notifications` permission. */
  | { t: 'notifications'; order: string[]; changed: DeskNotification[] }
  /** Copied on the phone. Only with the `clipboard` permission, as is the same from the computer. */
  | { t: 'clip'; text: string }
  /** Something to tell the person at the computer. */
  | { t: 'notice'; message: string }
  /** `order`: every card, top to bottom; one not in it is gone. `changed`: those the computer doesn't have as they are now. */
  | { t: 'cards'; order: string[]; changed: DeskCard[] }
  | { t: 'reply'; id: string; ok: true; value: unknown }
  | { t: 'reply'; id: string; ok: false; message: string }
  /** You've said on the phone whether this computer may use photos and files for now. */
  | { t: 'files'; allowed: boolean }
  | { t: 'result'; id: string; ok: true }
  /** `clash`: changed on the phone meanwhile. The card as it is now has been sent just before. */
  | { t: 'result'; id: string; ok: false; clash: boolean; message: string };

/** A change to one card's data, made on LeafDesk. */
export interface DeskEdit {
  t: 'edit';
  id: string;
  card: string;
  set: Record<string, unknown>;
  unset: string[];
  /** The card's `updatedAt` that this was made on top of, and what the changed fields held in it. */
  base: number;
  was: Record<string, unknown>;
}

/** Something done on a card that isn't a change to its data. What `action` and `value` mean is up to its type. */
export interface DeskAct {
  t: 'act';
  id: string;
  card: string;
  action: string;
  value?: unknown;
}

/** What to do with a notification. */
export type DeskAnswer = { t: 'answer'; key: string } & ({ do: 'dismiss' } | { do: 'reply'; text: string } | { do: 'action'; index: number });

export type DeskAsk = { [Q in keyof DeskQuestions]: { t: 'ask'; id: string; what: Q } & DeskQuestions[Q]['with'] }[keyof DeskQuestions];

export type FromDesk = DeskAsk | DeskEdit | DeskAct | DeskAnswer | { t: 'clip'; text: string } | { t: 'refresh' };

/** Whether two saved values are the same to a person. Alarm ids aren't: they're this phone's own, and come and go by themselves. */
export function sameData(a: unknown, b: unknown): boolean {
  return a === b || bare(a) === bare(b);
}

const bare = (value: unknown) => JSON.stringify(value, (key, inner: unknown) => (key === 'alarmId' || inner === null ? undefined : inner));
