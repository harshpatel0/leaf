import type { AccentTone, SurfaceStyle, ThemeId } from '@/consts/colors';
import type { FontFamilyId } from '@/consts/fonts';
import type { RootCard } from '@/data/rootStore';

/** What Leaf and LeafDesk say to each other (docs/LEAFDESK_PROTOCOL.md). Both apps import this file. */

/** A card on LeafDesk, which draws it with the same code as the phone. */
export interface DeskCard extends RootCard {
  /** Only works on the phone, so none of its data is sent: its title and one line about it. */
  phoneOnly?: { title: string; summary: string };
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

export type ToDesk =
  | { t: 'hello'; canEdit: boolean; look: DeskLook }
  /** `order`: every card, top to bottom; one not in it is gone. `changed`: those the computer doesn't have as they are now. */
  | { t: 'cards'; order: string[]; changed: DeskCard[] }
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

export type FromDesk = DeskEdit | { t: 'refresh' };

/** Whether two saved values are the same to a person. Alarm ids aren't: they're this phone's own, and come and go by themselves. */
export function sameData(a: unknown, b: unknown): boolean {
  return a === b || bare(a) === bare(b);
}

const bare = (value: unknown) => JSON.stringify(value, (key, inner: unknown) => (key === 'alarmId' || inner === null ? undefined : inner));
