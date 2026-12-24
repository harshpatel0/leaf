import { useRootStore } from '@/data/rootStore';
import { REMINDERS_LIST_NAME } from '@/root/migrateReminders';
import { makeId, todoLists, withItem, type TodoItem, type TodoList } from '@/root/widgets/TodoWidget';
import { scheduleReminderAlarm } from '@/utils/timerAlarm';

/** One thing shared to Leaf, kept in the Pocket until it is sent on. */
export interface PocketItem {
  id: string;
  text: string;
  /** When it was put in (epoch ms). */
  at: number;
}

export interface PocketData {
  items?: PocketItem[];
}

export const pocketItems = (data: PocketData): PocketItem[] => data.items ?? [];

/** `text` put at the top of the pocket - made in event handlers (it reads the clock). */
export function withPocketItem(data: PocketData, text: string): Partial<PocketData> {
  const item: PocketItem = { id: makeId('pocket'), text: text.trim().slice(0, 4000), at: Date.now() };
  return { items: [item, ...pocketItems(data)] };
}

/** The first line of an item, for a task or reminder (long shares stay readable). */
export function firstLine(text: string): string {
  return (text.split('\n').find((l) => l.trim()) ?? text).trim().slice(0, 200);
}

/** The To do card to write to: the first one that is on, else a new one (a switched-off type is turned back on first). */
function todoCardId(): string {
  const store = useRootStore.getState();
  const found = store.cards.find((c) => c.type === 'todo' && !c.deactivated);
  if (found) return found.id;
  if (store.disabledWidgets.includes('todo')) store.setWidgetEnabled('todo', true);
  return store.addCard('todo', {});
}

/** `item` added to the To do card: onto its "Reminders" page (made if need be) or onto its first other page. */
function addTask(item: TodoItem, reminder: boolean): void {
  const id = todoCardId();
  const card = useRootStore.getState().cards.find((c) => c.id === id);
  if (!card) return;
  const lists = todoLists(card.data as Parameters<typeof todoLists>[0]);
  const isReminders = (l: TodoList) => l.name === REMINDERS_LIST_NAME;
  const at = lists.findIndex((l) => (reminder ? isReminders(l) : !isReminders(l)));
  let next: TodoList[];
  if (at >= 0) {
    next = lists.map((l, i) => (i === at ? { ...l, items: withItem(l.items, item) } : l));
  } else {
    const made: TodoList = { id: makeId('l'), name: reminder ? REMINDERS_LIST_NAME : '', items: [item] };
    // A card's one empty unnamed page is only a placeholder: the new page takes its place.
    const blank = lists.length === 1 && !lists[0].name.trim() && lists[0].items.length === 0;
    next = blank ? [made] : [...lists, made];
  }
  useRootStore.getState().updateCardData(id, { lists: next, items: undefined });
}

/** A reminder: a task with a time on the To do card's Reminders page, with a system alarm that rings it. False if it won't ring (notifications are off). */
export async function sendReminder(text: string, at: number): Promise<boolean> {
  const line = firstLine(text);
  const alarmId = await scheduleReminderAlarm(at, line);
  addTask({ id: makeId('todo'), text: line, done: false, at, alarmId }, true);
  return alarmId !== null;
}

/** A task with a due date (a day, no time, no alarm) on the To do card. */
export function sendTodo(text: string, due: number): void {
  addTask({ id: makeId('todo'), text: firstLine(text), done: false, due }, false);
}
