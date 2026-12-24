/**
 * Pages (or lists) with no two sharing an id: the first page of every card starts out with the same id, so one spun off onto
 * another card can clash, and an edit to one would then land on both. A later copy is read under a new id - always the same
 * one for the same data.
 */
export function uniqueIds<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set(items.map((item) => item.id));
  if (seen.size === items.length) return items;
  const used = new Set<string>();
  return items.map((item) => {
    if (!used.has(item.id)) {
      used.add(item.id);
      return item;
    }
    let n = 2;
    while (seen.has(`${item.id}_${n}`)) n += 1;
    const id = `${item.id}_${n}`;
    seen.add(id);
    used.add(id);
    return { ...item, id };
  });
}
