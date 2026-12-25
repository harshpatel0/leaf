import type { DeskCardKind } from '@/desk/cards/kind';
import { cancelAlarms, todoLists, type TodoData, type TodoItem } from '@/root/widgets/TodoWidget';

/** Alarms are the phone's: what a computer says about them is ignored, and those of changed tasks are cancelled. */
export const todo: DeskCardKind = {
  editing: (card, patch) => {
    const before = new Map(todoLists(card.data as TodoData).flatMap((l) => l.items).map((item) => [item.id, item]));
    const lists = todoLists({ ...card.data, ...patch } as TodoData).map((list) => ({
      ...list,
      items: list.items.map((item): TodoItem => {
        const old = before.get(item.id);
        // The same words at the same time: its alarm still stands. Any other timed task has none yet, and the card sets one.
        const stands = old && old.at === item.at && old.text === item.text && old.done === item.done;
        return { ...item, alarmId: stands ? old.alarmId : null };
      }),
    }));
    const kept = new Set(lists.flatMap((l) => l.items).map((item) => item.alarmId));
    cancelAlarms([...before.values()].filter((item) => item.alarmId && !kept.has(item.alarmId)));
    return { ...patch, lists, items: undefined };
  },
};
