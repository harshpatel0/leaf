import type { RootCard } from '@/data/rootStore';
import type { layoutRows } from '@/root/halfPairs';

type Item = ReturnType<typeof layoutRows>[number];

const cardsOf = (item: Item): RootCard[] => (item.kind === 'header' ? [] : item.kind === 'pair' ? [item.a, item.b] : [item.card]);

/** Root's rows from the last to the first. Two that share a row keep their sides, and a group's name stays above its cards. */
export function lastFirst(items: Item[]): Item[] {
  const out: Item[] = [];
  for (const item of [...items].reverse()) {
    const at = item.kind === 'header' ? out.findIndex((below) => cardsOf(below).some((card) => card.group === item.header)) : -1;
    if (at < 0) out.push(item);
    else out.splice(at, 0, item);
  }
  return out;
}
