import { serviceKey } from '@/data/connectionsStore';
import { useRootStore, type WidgetType } from '@/data/rootStore';
import { cardTitle } from '@/root/registry';
import { DEFAULT_REGION, onList, type PopcornData, type SavedTitle } from '@/root/widgets/PopcornWidget';
import { withNewPage } from '@/root/widgets/NotesWidget';
import { withPocketItem } from '@/root/widgets/pocket/model';
import { withNewTask } from '@/root/widgets/TodoWidget';
import { fetchDetails, type TitleHit } from '@/root/widgets/popcorn/tmdb';

/** Where a share can go: a card that is on now, or a new one (undefined id). */
export interface Destination {
  id: string | null;
  label: string;
}

/** The cards of `type` that are switched on: a share can go into any of them. */
export function activeCards(type: WidgetType): Destination[] {
  const store = useRootStore.getState();
  if (store.disabledWidgets.includes(type)) return [];
  return store.cards.filter((card) => card.type === type && !card.deactivated).map((card) => ({ id: card.id, label: cardTitle(card) }));
}

/** The card to write to: the one asked for, else a new card. A type that is switched off is turned back on, or the share would go in unseen. */
function target(type: WidgetType, id: string | null): { id: string; data: Record<string, unknown> } {
  const store = useRootStore.getState();
  if (store.disabledWidgets.includes(type)) store.setWidgetEnabled(type, true);
  const to = id && store.cards.some((c) => c.id === id) ? id : store.addCard(type, {});
  // Read back: a new card comes with what a deleted one of its kind had kept, which the share must add to, not replace.
  return { id: to, data: useRootStore.getState().cards.find((c) => c.id === to)?.data ?? {} };
}

/** Into the Pocket: its one card, made (or switched back on) if there isn't one yet. */
export function saveToPocket(text: string): void {
  const existing = useRootStore.getState().cards.find((card) => card.type === 'pocket');
  const t = target('pocket', existing?.id ?? null);
  useRootStore.getState().updateCardData(t.id, withPocketItem(t.data as Parameters<typeof withPocketItem>[0], text));
}

/** A new page in a Notes card (`id`), or in a new one. */
export function saveToNotes(text: string, id: string | null): void {
  const t = target('notes', id);
  useRootStore.getState().updateCardData(t.id, withNewPage(t.data as Parameters<typeof withNewPage>[0], text));
}

/** A new task (the first line of the share) in a Todo card (`id`), or in a new one. */
export function saveToTodo(text: string, id: string | null): void {
  const line = text.split('\n').find((l) => l.trim()) ?? text;
  const t = target('todo', id);
  useRootStore.getState().updateCardData(t.id, withNewTask(t.data as Parameters<typeof withNewTask>[0], line.trim().slice(0, 200)));
}

/**
 * Onto Popcorn's watchlist. Popcorn is a solo card: its one card, made (or switched back on) if there isn't one yet.
 * Details are fetched once for it. Rejects if TMDB cannot be reached.
 */
export async function saveToPopcorn(hit: TitleHit): Promise<void> {
  const apiKey = serviceKey('tmdb');
  if (!apiKey) throw new Error('no key');
  const existing = useRootStore.getState().cards.find((card) => card.type === 'popcorn');
  const region = ((existing?.data ?? {}) as PopcornData).region || DEFAULT_REGION;
  const details = await fetchDetails(apiKey, hit.type, hit.id, region);
  const t = target('popcorn', existing?.id ?? null);
  // Read again after the wait: the card may have changed meanwhile.
  const latest = (useRootStore.getState().cards.find((card) => card.id === t.id)?.data ?? {}) as PopcornData;
  const titles = latest.titles ?? [];
  const saved: SavedTitle | null = titles.find((x) => x.key === details.key) ?? null;
  const next = onList(details, saved, saved?.list ?? 'watchlist', Date.now());
  useRootStore.getState().updateCardData(t.id, { titles: [next, ...titles.filter((x) => x.key !== next.key)] });
}
