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

/** Who each half-width card shares its row with, for the Swap button in its settings. */
export const usePairStore = create<{ partner: Record<string, string> }>(() => ({ partner: {} }));

export function publishPairs(items: RootItem[]): void {
  const partner: Record<string, string> = {};
  for (const item of items) {
    if (item.kind !== 'pair') continue;
    partner[item.a.id] = item.b.id;
    partner[item.b.id] = item.a.id;
  }
  if (JSON.stringify(partner) !== JSON.stringify(usePairStore.getState().partner)) usePairStore.setState({ partner });
}
