import { useRootStore, type RootCard, type WidgetType } from '@/data/rootStore';
import { sameData, type DeskEdit } from '@/desk/format';
import type { TimerData } from '@/root/widgets/TimerWidget';
import { cancelAlarms, todoLists, type TodoData, type TodoItem } from '@/root/widgets/TodoWidget';
import { cancelTimerAlarm, scheduleTimerAlarm } from '@/utils/timerAlarm';

/**
 * Cards that need the phone itself, or whose contents aren't in the card (they come from other apps, or notifications).
 * LeafDesk shows their summary, and is never sent their data.
 */
const PHONE_ONLY: ReadonlySet<WidgetType> = new Set<WidgetType>(['android', 'gps', 'screentime', 'messagereminders', 'media', 'pocket', 'transtrack', 'dictionary', 'calendar']);

export const isPhoneOnly = (type: WidgetType): boolean => PHONE_ONLY.has(type);

export type EditProblem = { clash: boolean; message: string };

/** Makes a change asked for by LeafDesk, or says why not. The phone decides: nothing here is ever merged or overwritten silently. */
export function applyEdit(edit: DeskEdit): EditProblem | null {
  const card = useRootStore.getState().cards.find((c) => c.id === edit.card);
  if (!card || isPhoneOnly(card.type)) return { clash: false, message: 'That card is no longer on your phone' };
  if (card.deactivated) return { clash: false, message: 'That card is switched off on your phone' };
  if (!isRecord(edit.set) || !isRecord(edit.was) || !Array.isArray(edit.unset)) return { clash: false, message: 'Update Leaf or LeafDesk' };

  const fields = [...Object.keys(edit.set), ...edit.unset.map(String)];
  // Something else in the card may well have changed (a new forecast, say). Only these fields matter.
  if (card.updatedAt !== edit.base && fields.some((field) => !sameData(card.data[field], edit.was[field]))) {
    return { clash: true, message: 'This card changed on your phone too' };
  }
  const patch: Record<string, unknown> = { ...edit.set };
  for (const field of edit.unset) patch[String(field)] = undefined;
  useRootStore.getState().updateCardData(card.id, withAlarms(card, patch));
  return null;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** A computer can't set the phone's alarms, so what it says about them is ignored, and they're made to fit the change. */
function withAlarms(card: RootCard, patch: Record<string, unknown>): Record<string, unknown> {
  if (card.type === 'timer') {
    const before = card.data as TimerData;
    const after = { ...before, ...patch } as TimerData;
    if (after.endsAt === before.endsAt) return { ...patch, alarmId: before.alarmId };
    void cancelTimerAlarm(before.alarmId);
    if (typeof after.endsAt === 'number') void ringTimer(card.id, after.endsAt);
    return { ...patch, alarmId: null };
  }
  if (card.type === 'todo') {
    const before = new Map(todoLists(card.data as TodoData).flatMap((l) => l.items).map((item) => [item.id, item]));
    const after = todoLists({ ...card.data, ...patch } as TodoData).map((list) => ({
      ...list,
      items: list.items.map((item): TodoItem => {
        const old = before.get(item.id);
        // The same words at the same time: its alarm still stands. Any other timed task has none yet, and the card sets one.
        const stands = old && old.at === item.at && old.text === item.text && old.done === item.done;
        return { ...item, alarmId: stands ? old.alarmId : null };
      }),
    }));
    const kept = new Set(after.flatMap((l) => l.items).map((item) => item.alarmId));
    cancelAlarms([...before.values()].filter((item) => item.alarmId && !kept.has(item.alarmId)));
    return { ...patch, lists: after, items: undefined };
  }
  return patch;
}

async function ringTimer(cardId: string, endsAt: number): Promise<void> {
  const alarmId = await scheduleTimerAlarm(endsAt, 'Timer');
  // Paused, reset or deleted while it was being scheduled: it must not ring.
  const now = useRootStore.getState().cards.find((c) => c.id === cardId)?.data as TimerData | undefined;
  if (now?.endsAt === endsAt) useRootStore.getState().updateCardData(cardId, { alarmId });
  else void cancelTimerAlarm(alarmId);
}
