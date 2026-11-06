import { create } from 'zustand';

import type { RootCard } from '@/data/rootStore';

/** Space between the two halves of a row. */
export const PAIR_GAP = 8;

type Row = RootCard | { header: string; count: number };

/** Set to half width (switched-off cards keep their full width). */
export const isHalf = (card: RootCard) => card.data.half === true && !card.deactivated;

export type RootItem =
  | { kind: 'header'; header: string; count: number }
  | { kind: 'card'; card: RootCard }
  | { kind: 'pair'; a: RootCard; b: RootCard }
  /** Alone in its row: `pull` is the full-width card above it that could join it (tap the empty half). */
  | { kind: 'half'; card: RootCard; pull: RootCard | null };

/** Root's rows as they're laid out: two half-width widgets in a row share it. */
export function layoutRows(rows: Row[], fits: (card: RootCard) => boolean): RootItem[] {
  const out: RootItem[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if ('header' in row) {
      out.push({ kind: 'header', header: row.header, count: row.count });
    } else if (isHalf(row)) {
      const next = rows[i + 1];
      if (next && !('header' in next) && isHalf(next)) {
        out.push({ kind: 'pair', a: row, b: next });
        i++;
      } else {
        const prev = out[out.length - 1];
        out.push({ kind: 'half', card: row, pull: prev?.kind === 'card' && fits(prev.card) ? prev.card : null });
      }
    } else {
      out.push({ kind: 'card', card: row });
    }
  }
  return out;
}

/**
 * `partner`: who each half-width card shares its row with (for Swap sides, and offering full width when it has none).
 * `settingsFor`: the card whose settings were opened last. Its row is laid out full width while they're open (settings
 * need the room), and the card is remounted on the way - so it reads this to open straight back on its settings.
 */
export const usePairStore = create<{ partner: Record<string, string>; settingsFor: string | null }>(() => ({ partner: {}, settingsFor: null }));

/** The rows as shown: the card whose settings are open takes a full row; the one it shared with waits alone beside nothing. */
export function expandForSettings(items: RootItem[], id: string | null): RootItem[] {
  if (!id) return items;
  return items.flatMap((item): RootItem[] => {
    if (item.kind === 'pair' && (item.a.id === id || item.b.id === id)) {
      const first = item.a.id === id;
      const open: RootItem = { kind: 'card', card: first ? item.a : item.b };
      const alone: RootItem = { kind: 'half', card: first ? item.b : item.a, pull: null };
      return first ? [open, alone] : [alone, open];
    }
    if (item.kind === 'half' && item.card.id === id) return [{ kind: 'card', card: item.card }];
    return [item];
  });
}

export function publishPairs(items: RootItem[]): void {
  const partner: Record<string, string> = {};
  for (const item of items) {
    if (item.kind !== 'pair') continue;
    partner[item.a.id] = item.b.id;
    partner[item.b.id] = item.a.id;
  }
  if (JSON.stringify(partner) !== JSON.stringify(usePairStore.getState().partner)) usePairStore.setState({ partner });
}

/** Room a card has around an Android widget's own height: its title, padding and resize handle. */
const WIDGET_CHROME_DP = 96;

/**
 * The tallest a row may be when an Android widget is in it: the widget's highest height plus that room. A card
 * beside it that needs more scrolls inside the row instead of making it taller. (Rows with no Android widget have
 * no limit.)
 */
export function rowMaxHeight(a: RootCard, b: RootCard): number | undefined {
  const caps = [a, b]
    .filter((card) => card.type === 'android')
    .map((card) => (typeof card.data.maxHeightDp === 'number' ? card.data.maxHeightDp : 640));
  return caps.length === 0 ? undefined : Math.min(...caps) + WIDGET_CHROME_DP;
}
