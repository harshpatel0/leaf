import { useRootStore } from '@/data/rootStore';
import type { DeskCardKind } from '@/desk/cards/kind';
import type { TimerData } from '@/root/widgets/TimerWidget';
import { cancelTimerAlarm, scheduleTimerAlarm } from '@/utils/timerAlarm';

/** A computer can't set the phone's alarm, so it's made to fit what the timer was changed to. */
export const timer: DeskCardKind = {
  editing: (card, patch) => {
    const before = card.data as TimerData;
    const after = { ...before, ...patch } as TimerData;
    if (after.endsAt === before.endsAt) return { ...patch, alarmId: before.alarmId };
    void cancelTimerAlarm(before.alarmId);
    if (typeof after.endsAt === 'number') void ring(card.id, after.endsAt);
    return { ...patch, alarmId: null };
  },
};

async function ring(cardId: string, endsAt: number): Promise<void> {
  const alarmId = await scheduleTimerAlarm(endsAt, 'Timer');
  // Paused, reset or deleted while it was being scheduled: it must not ring.
  const now = useRootStore.getState().cards.find((c) => c.id === cardId)?.data as TimerData | undefined;
  if (now?.endsAt === endsAt) useRootStore.getState().updateCardData(cardId, { alarmId });
  else void cancelTimerAlarm(alarmId);
}
