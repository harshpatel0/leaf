import { serviceKey } from '@/data/connectionsStore';
import { useRootStore, type RootCard } from '@/data/rootStore';
import { DEFAULT_REGION, onList, type ListKey, type PopcornData, type SavedTitle } from '@/root/widgets/PopcornWidget';
import { fetchDetails, searchTitles } from '@/root/widgets/popcorn/tmdb';
import { REMINDERS_LIST_NAME } from '@/root/migrateReminders';
import { cancelAlarms, todoLists, withItem, type TodoItem, type TodoList } from '@/root/widgets/TodoWidget';
import { cancelTimerAlarm, scheduleReminderAlarm, scheduleTimerAlarm } from '@/utils/timerAlarm';

/**
 * What Leaf Assistant actually changes in a card, kept apart from how it talks about it (answer.ts). Each helper
 * does exactly what the card's own buttons do, written the way the card writes it, and nothing here runs until the
 * assistant is asked to do it (the question being submitted, or a tap).
 */

const freshCard = (id: string): RootCard | null => useRootStore.getState().cards.find((c) => c.id === id) ?? null;
const write = (id: string, patch: Record<string, unknown>) => useRootStore.getState().updateCardData(id, patch);

// ------------------------------------------------------------------ tasks

const FILLER = new Set(['the', 'a', 'an', 'my', 'some', 'of', 'to', 'for', 'and', 'task', 'item']);
const wordsOf = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w && !FILLER.has(w));

interface TaskHit {
  list: number;
  id: string;
  text: string;
  done: boolean;
}

/** How well a task's words fit what was said, 0 to 1 (a whole match, one inside the other, or shared words). */
function fit(text: string, query: string): number {
  const a = wordsOf(text);
  const b = wordsOf(query);
  if (a.length === 0 || b.length === 0) return 0;
  const joinedA = a.join(' ');
  const joinedB = b.join(' ');
  if (joinedA === joinedB) return 1;
  if (joinedA.includes(joinedB) || joinedB.includes(joinedA)) return 0.85;
  const shared = b.filter((w) => a.some((x) => x === w || (w.length > 3 && x.length > 3 && (x.startsWith(w) || w.startsWith(x))))).length;
  return shared / Math.max(a.length, b.length);
}

/**
 * The task a request means, on one list or on any of them. Ties go to a task still in the state the request wants to
 * change (a tick-off prefers one not done yet), then to the list showing.
 */
export function findTask(lists: TodoList[], query: string, want: 'open' | 'done', showing: number, only: number | null): TaskHit | null {
  let best: { hit: TaskHit; score: number } | null = null;
  lists.forEach((list, li) => {
    if (only !== null && li !== only) return;
    for (const item of list.items) {
      let score = fit(item.text, query);
      if (score < 0.5) continue;
      if (item.done === (want === 'done')) score += 0.1;
      if (li === showing) score += 0.02;
      if (!best || score > best.score) best = { hit: { list: li, id: item.id, text: item.text, done: item.done }, score };
    }
  });
  return best ? (best as { hit: TaskHit }).hit : null;
}

function writeLists(cardId: string, lists: TodoList[]) {
  write(cardId, { lists, items: undefined });
}

/** A task ticked or unticked; a timed one stops ringing once it's done (and rings again, if still to come, when unticked). */
function withDone(it: TodoItem, done: boolean): TodoItem {
  if (it.at === undefined) return { ...it, done };
  cancelAlarms([it]);
  if (done || it.at <= Date.now()) return { ...it, done, alarmId: null };
  void scheduleReminderAlarm(it.at, it.text).then((alarmId) => {
    for (const card of useRootStore.getState().cards) {
      if (card.type !== 'todo') continue;
      const lists = todoLists(card.data as Parameters<typeof todoLists>[0]);
      // Still there and still to do; ticked or removed while it was being scheduled, it must not ring.
      if (lists.some((l) => l.items.some((i) => i.id === it.id && !i.done))) return writeLists(card.id, lists.map((l) => ({ ...l, items: l.items.map((i) => (i.id === it.id ? { ...i, alarmId } : i)) })));
    }
    void cancelTimerAlarm(alarmId);
  });
  return { ...it, done };
}

export function setTaskDone(cardId: string, hit: TaskHit, done: boolean) {
  const card = freshCard(cardId);
  if (!card) return;
  const lists = todoLists(card.data as Parameters<typeof todoLists>[0]);
  writeLists(cardId, lists.map((l, i) => (i === hit.list ? { ...l, items: l.items.map((it) => (it.id === hit.id ? withDone(it, done) : it)) } : l)));
}

export function removeTask(cardId: string, hit: TaskHit) {
  const card = freshCard(cardId);
  if (!card) return;
  const lists = todoLists(card.data as Parameters<typeof todoLists>[0]);
  writeLists(cardId, lists.map((l, i) => (i === hit.list ? { ...l, items: l.items.filter((it) => it.id !== hit.id) } : l)));
  cancelAlarms(lists[hit.list]?.items.filter((it) => it.id === hit.id) ?? []);
}

export function clearDoneTasks(cardId: string, list: number) {
  const card = freshCard(cardId);
  if (!card) return;
  const lists = todoLists(card.data as Parameters<typeof todoLists>[0]);
  writeLists(cardId, lists.map((l, i) => (i === list ? { ...l, items: l.items.filter((it) => !it.done) } : l)));
}

// ------------------------------------------------------------------ reminders

/** A task with a time that rings at `at` (a system alarm, like the card's own), on the To do card's "Reminders" page. The card and page are made if they aren't there. */
export async function addReminder(text: string, at: number): Promise<void> {
  const alarmId = await scheduleReminderAlarm(at, text);
  const item: TodoItem = { id: `rem_${Date.now()}_${Math.floor(at % 1000)}`, text, at, done: false, alarmId };
  // A new card can bring back the lists a deleted one kept: added empty first, then written to, so they stay.
  const card = useRootStore.getState().cards.find((c) => c.type === 'todo') ?? freshCard(useRootStore.getState().addCard('todo'));
  if (!card) return;
  const lists = todoLists(card.data as Parameters<typeof todoLists>[0]);
  const at0 = lists.findIndex((l) => l.name.trim().toLowerCase() === REMINDERS_LIST_NAME.toLowerCase());
  if (at0 >= 0) return writeLists(card.id, lists.map((l, i) => (i === at0 ? { ...l, items: withItem(l.items, item) } : l)));
  const blank = lists.length === 1 && !lists[0].name.trim() && lists[0].items.length === 0;
  const page: TodoList = { id: `l_rem_${Date.now()}`, name: REMINDERS_LIST_NAME, items: [item] };
  write(card.id, { lists: blank ? [page] : [...lists, page], items: undefined });
}

// ------------------------------------------------------------------ timer and stopwatch

interface TimerData {
  endsAt?: number | null;
  remainingMs?: number | null;
  alarmId?: string | null;
}

export const timerState = (card: RootCard): 'running' | 'paused' | 'idle' => {
  const d = card.data as TimerData;
  return typeof d.endsAt === 'number' ? 'running' : typeof d.remainingMs === 'number' ? 'paused' : 'idle';
};

export async function timerAction(cardId: string, op: 'pause' | 'resume' | 'reset'): Promise<void> {
  const card = freshCard(cardId);
  if (!card) return;
  const d = card.data as TimerData;
  if (op === 'pause' && typeof d.endsAt === 'number') {
    void cancelTimerAlarm(d.alarmId);
    write(cardId, { endsAt: null, remainingMs: Math.max(0, d.endsAt - Date.now()), alarmId: null });
  } else if (op === 'resume' && typeof d.remainingMs === 'number') {
    const endsAt = Date.now() + d.remainingMs;
    write(cardId, { endsAt, remainingMs: null });
    const alarmId = await scheduleTimerAlarm(endsAt, 'Timer');
    // Paused, reset or deleted while it was being scheduled: it must not ring.
    if ((freshCard(cardId)?.data as TimerData | undefined)?.endsAt !== endsAt) return void cancelTimerAlarm(alarmId);
    write(cardId, { alarmId });
  } else if (op === 'reset') {
    void cancelTimerAlarm(d.alarmId);
    write(cardId, { endsAt: null, remainingMs: null, alarmId: null });
  }
}

interface StopwatchData {
  startedAt?: number | null;
  accumulatedMs?: number;
  laps?: number[];
}

export const stopwatchRunning = (card: RootCard) => typeof (card.data as StopwatchData).startedAt === 'number';

export function stopwatchAction(cardId: string, op: 'stop' | 'lap' | 'reset') {
  const card = freshCard(cardId);
  if (!card) return;
  const d = card.data as StopwatchData;
  const banked = d.accumulatedMs ?? 0;
  if (typeof d.startedAt === 'number') {
    if (op === 'stop') write(cardId, { startedAt: null, accumulatedMs: banked + (Date.now() - d.startedAt) });
    else if (op === 'lap') write(cardId, { laps: [...(d.laps ?? []), banked + (Date.now() - d.startedAt)] });
  }
  if (op === 'reset') write(cardId, { startedAt: null, accumulatedMs: 0, laps: [], lapNames: [] });
}

// ------------------------------------------------------------------ days until

/** Dates that come round every year, for "how many days until Christmas" with no Countdown card needed. */
const YEARLY: { names: string[]; label: string; month: number; day: number }[] = [
  { names: ['christmas', 'christmas day', 'xmas'], label: 'Christmas Day', month: 12, day: 25 },
  { names: ['christmas eve'], label: 'Christmas Eve', month: 12, day: 24 },
  { names: ['boxing day'], label: 'Boxing Day', month: 12, day: 26 },
  { names: ['new year', 'new years', 'new years day', 'new year day'], label: 'New Year’s Day', month: 1, day: 1 },
  { names: ['new years eve', 'new year eve'], label: 'New Year’s Eve', month: 12, day: 31 },
  { names: ['halloween'], label: 'Halloween', month: 10, day: 31 },
  { names: ['valentines', 'valentines day', 'valentine'], label: 'Valentine’s Day', month: 2, day: 14 },
  { names: ['australia day'], label: 'Australia Day', month: 1, day: 26 },
  { names: ['anzac day', 'anzac'], label: 'Anzac Day', month: 4, day: 25 },
];

interface UntilResult {
  name: string;
  days: number;
  date: Date;
  /** From a Countdown card (so the card can be named), else a yearly date. */
  card: RootCard | null;
}

const midnight = (t: number) => {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
};

/** How many days to something the question named: one of the Countdown card's events, or a yearly date. Null when unknown. */
export function daysUntil(target: string, now: number): UntilResult | null {
  const today = midnight(now);
  let best: { result: UntilResult; score: number } | null = null;
  for (const card of useRootStore.getState().cards) {
    if (card.type !== 'countdown') continue;
    for (const event of ((card.data as { events?: { name: string; date: string }[] }).events ?? [])) {
      const score = fit(event.name, target);
      const [y, m, d] = event.date.split('-').map(Number);
      const date = new Date(y, (m ?? 1) - 1, d ?? 1);
      if (score >= 0.5 && date >= today && (!best || score > best.score)) {
        best = { result: { name: event.name, days: Math.round((date.getTime() - today.getTime()) / 86_400_000), date, card }, score };
      }
    }
  }
  if (best) return best.result;
  const wanted = wordsOf(target.replace(/['’]/g, '')).join(' ');
  for (const day of YEARLY) {
    if (!day.names.includes(wanted)) continue;
    let date = new Date(today.getFullYear(), day.month - 1, day.day);
    if (date < today) date = new Date(today.getFullYear() + 1, day.month - 1, day.day);
    return { name: day.label, days: Math.round((date.getTime() - today.getTime()) / 86_400_000), date, card: null };
  }
  return null;
}

// ------------------------------------------------------------------ Popcorn

/** The titles saved in a Popcorn card. */
export const popcornTitles = (card: RootCard): SavedTitle[] => (card.data as PopcornData).titles ?? [];

/**
 * The saved title a request means: by name, best fit above `min`. Ties go to a title on the list the request is about
 * (a show being watched for "next episode", the watchlist for "start watching").
 */
export function findTitle(titles: SavedTitle[], query: string, prefer?: ListKey, min = 0.5): SavedTitle | null {
  let best: { title: SavedTitle; score: number } | null = null;
  for (const title of titles) {
    let score = fit(title.name, query);
    if (score < min) continue;
    if (prefer && title.list === prefer) score += 0.1;
    if (!best || score > best.score) best = { title, score };
  }
  return best ? (best as { title: SavedTitle }).title : null;
}

function writeTitles(cardId: string, change: (titles: SavedTitle[]) => SavedTitle[]) {
  const card = freshCard(cardId);
  if (!card) return;
  write(cardId, { titles: change(popcornTitles(card)) });
}

/** A title put on another list, keeping what's recorded (progress, stars) - the card's own list buttons. */
export function moveTitle(cardId: string, key: string, list: ListKey) {
  writeTitles(cardId, (titles) => titles.map((t) => (t.key === key ? onList(t, t, list, Date.now()) : t)));
}

/** "I'm on this episode": the show goes on Watching (if it wasn't) at `progress`. */
export function setProgress(cardId: string, key: string, progress: { season: number; episode: number }) {
  const now = Date.now();
  writeTitles(cardId, (titles) => titles.map((t) => (t.key === key ? { ...onList(t, t, 'watching', now), progress, touchedAt: now } : t)));
}

export function removeTitle(cardId: string, key: string) {
  writeTitles(cardId, (titles) => titles.filter((t) => t.key !== key));
}

/**
 * Adds a title by name: TMDB's best match for it, put on `list` (moved there if it's already saved). It goes online, so it's only
 * ever run from a tap. Resolves to what was saved, or why it couldn't be.
 */
export async function addTitle(cardId: string, query: string, list: ListKey): Promise<{ ok: true; title: SavedTitle } | { ok: false; reason: string }> {
  const apiKey = serviceKey('tmdb');
  if (!apiKey) return { ok: false, reason: 'Add your TMDB key in Settings → Cards & data → Connections first.' };
  try {
    const [hit] = await searchTitles(apiKey, query);
    if (!hit) return { ok: false, reason: `Nothing on TMDB called “${query}”.` };
    const card = freshCard(cardId);
    if (!card) return { ok: false, reason: 'The Popcorn card has gone.' };
    const region = (card.data as PopcornData).region || DEFAULT_REGION;
    const details = await fetchDetails(apiKey, hit.type, hit.id, region);
    // From the store, not from before the fetch: the card may have changed meanwhile.
    const now = freshCard(cardId);
    const titles = now ? popcornTitles(now) : [];
    const saved = titles.find((t) => t.key === details.key) ?? null;
    const title = onList(details, saved, list, Date.now());
    write(cardId, { titles: [title, ...titles.filter((t) => t.key !== title.key)] });
    return { ok: true, title };
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : 'TMDB didn’t answer.' };
  }
}
