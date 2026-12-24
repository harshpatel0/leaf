import { askToAct, openTransTrack, type FeedRead } from '@/native/transtrack';
import { PROBLEM_TEXT } from '@/transtrack/ask';
import { FEED_VERSION, type ActionAnswer, type FeedAction, type JourneysAnswer } from '@/transtrack/feed';
import { stopIn } from '@/transtrack/describe';
import { refreshTransTrack, useTransTrackStore } from '@/transtrack/store';
import { toast } from '@/ui/toast';
import { haptics } from '@/utils/haptics';

/** An action TransTrack has started shows up in your journeys; with nothing after this long, say so. */
const WAIT_MS = 20_000;
const AGAIN_MS = 1_500;

/** Whether an action has shown up in your journeys, given what they said before it. */
function happened(action: FeedAction, id: string, before: JourneysAnswer | null, now: JourneysAnswer | null): boolean {
  const following = (answer: JourneysAnswer | null) => answer?.journeys.some((j) => j.stops.some((s) => s.id === id && s.following)) ?? false;
  switch (action) {
    case 'board':
      return now?.rides.some((r) => !before?.rides.some((b) => b.id === r.id)) ?? false;
    case 'boarded':
      return now?.rides.find((r) => r.id === id)?.boarded ?? true;
    case 'end':
      return !now?.rides.some((r) => r.id === id);
    case 'follow':
      return following(now) !== following(before);
    case 'refresh':
      return stopIn(now, id)?.triedAt !== stopIn(before, id)?.triedAt;
    case 'leaveDone':
      // A new answer lists the plan's next time instead.
      return now?.leave.find((l) => l.id === id)?.leaveAt !== before?.leave.find((l) => l.id === id)?.leaveAt;
  }
}

function parse(json: string | null): ActionAnswer | null {
  try {
    const answer = JSON.parse(json ?? '') as ActionAnswer;
    return typeof answer?.status === 'string' ? answer : null;
  } catch {
    return null;
  }
}

/** Asks TransTrack to do something, and resolves once it shows in your journeys. Says so when it can't be done. Never throws. */
export async function act(action: FeedAction, id: string): Promise<void> {
  haptics.step();
  const before = useTransTrackStore.getState().answer;
  const { state, json } = await askToAct(action, id).catch((): FeedRead => ({ state: 'failed', json: null }));
  if (state !== 'ok') return toast(PROBLEM_TEXT[state], true);
  const answer = parse(json);
  if (!answer) return toast(PROBLEM_TEXT.failed, true);
  if (answer.version > FEED_VERSION) return toast(PROBLEM_TEXT.newer, true);
  if (answer.status === 'refused') return toast(answer.message ?? 'TransTrack can’t do that right now.', true);
  if (answer.status === 'open') {
    openTransTrack(answer.link);
    return;
  }
  await refreshTransTrack();
  if (answer.status === 'done') return;
  const until = Date.now() + WAIT_MS;
  while (!happened(action, id, before, useTransTrackStore.getState().answer)) {
    if (Date.now() >= until) return toast('TransTrack is taking a while. Open it to check.', true);
    await new Promise((resolve) => setTimeout(resolve, AGAIN_MS));
    await refreshTransTrack();
  }
  const stop = action === 'refresh' ? stopIn(useTransTrackStore.getState().answer, id) : null;
  if (stop && stop.source !== 'live') toast(`No live times for ${stop.name} right now. These are from the timetable.`);
}
