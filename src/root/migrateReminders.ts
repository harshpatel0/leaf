import { useRootStore, type ArchiveSet, type RootCard, type WidgetType } from '@/data/rootStore';
import type { TodoList } from '@/root/widgets/TodoWidget';
import { todoLists } from '@/root/widgets/TodoWidget';

/** The page the old Reminders card's tasks land on. */
export const REMINDERS_LIST_NAME = 'Reminders';

type Saved = { items?: { id: string; text: string; at: number; done: boolean; alarmId?: string | null }[] };

const asList = (data: Record<string, unknown> | undefined, id: string): TodoList => ({
  id,
  name: REMINDERS_LIST_NAME,
  items: ((data as Saved | undefined)?.items ?? []).map(({ id: itemId, text, at, done, alarmId }) => ({ id: itemId, text, at, done, alarmId })),
});

/** A to-do card's lists with `extra` added - replacing the card's one empty unnamed list, which is only a placeholder. */
function withList(data: Record<string, unknown>, extra: TodoList): Record<string, unknown> {
  const lists = todoLists(data as Parameters<typeof todoLists>[0]);
  const blank = lists.length === 1 && !lists[0].name.trim() && lists[0].items.length === 0;
  const existing = lists.find((l) => l.name === REMINDERS_LIST_NAME);
  if (existing) return { ...data, lists: lists.map((l) => (l === existing ? { ...l, items: [...l.items, ...extra.items] } : l)), items: undefined };
  return { ...data, lists: blank ? [extra] : [...lists, extra], list: blank ? 0 : lists.length, items: undefined };
}

/**
 * Reminders became a page of the To do card (a task can have a time). A saved Reminders card - or the data kept from a
 * deleted one - is moved there: the first To do card gets a "Reminders" page, or, with no To do card, the Reminders card
 * itself turns into one. Their system alarms are left as they are. Runs at start, before cards are drawn, so a backup
 * restored from an older Leaf is moved too.
 */
export function migrateReminders(): void {
  const old = (card: RootCard) => (card.type as string) === 'reminders';
  const state = useRootStore.getState();
  const archived = (state.archived as Record<string, unknown>).reminders;
  if (!state.cards.some(old) && !archived && !state.disabledWidgets.some((t) => (t as string) === 'reminders')) return;

  useRootStore.setState((s) => {
    let cards = s.cards;
    for (const card of cards.filter(old)) {
      const extra = asList(card.data, `rem_${card.id}`);
      const target = cards.find((c) => c.type === 'todo');
      if (target) {
        cards = cards.filter((c) => c.id !== card.id).map((c) => (c.id === target.id ? { ...c, data: withList(c.data, extra) } : c));
      } else {
        // Same id, so its pin and place on Root stay.
        cards = cards.map((c) => (c.id === card.id ? { ...c, type: 'todo' as WidgetType, data: { lists: [extra], list: 0 } } : c));
      }
    }
    const { reminders, ...rest } = s.archived as Record<string, unknown>;
    // Every kept set of the old card becomes a kept To do set, under the ones already there.
    const sets = (Array.isArray(reminders) ? reminders : reminders ? [{ id: 'rem_kept', at: 0, data: reminders }] : []) as ArchiveSet[];
    const moved = sets.map((set) => ({ ...set, id: `rem_${set.id}`, data: withList({}, asList(set.data, 'rem_kept')) }));
    const archivedOut = moved.length > 0 ? { ...rest, todo: [...((rest.todo as ArchiveSet[] | undefined) ?? []), ...moved] } : rest;
    return {
      cards,
      archived: archivedOut as typeof s.archived,
      disabledWidgets: s.disabledWidgets.filter((t) => (t as string) !== 'reminders'),
    };
  });
}
