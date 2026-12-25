import { create } from 'zustand';

import { useRootStore } from '@/data/rootStore';
import { mmkvStorage } from '@/data/storage';
import { AskError, askCard, askDescription } from '@/external/ask';
import { LIMITS, settingValues, type CardAnswer, type CardEvent, type CardView } from '@/external/format';
import { remoteData, sourceOf, useRemoteStore } from '@/external/store';
import { toast } from '@/ui/toast';
import { newId } from '@/utils/newId';

/**
 * What the servers last said about each remote card, and when to ask again. Every request goes through `askFor`.
 *
 * Saved apart from the cards themselves: Leaf Assistant searches a card's data, and what a server writes is not for it to
 * read. The names don't start with `canopy.`, which also keeps them out of backups.
 */
const SAVED = 'remote.answer.';
const DESCRIBE_EVERY_MS = 24 * 60 * 60_000;
const FIRST_WAIT_MS = 60_000;
const LONGEST_WAIT_MS = 60 * 60_000;

/** A card is drawn twice while it's full screen, and each is asked for on its own. */
export type Slot = 'root' | 'full';

export interface Shape {
  view: CardView;
  width: 'full' | 'half';
}

interface Failure {
  text: string;
  at: number;
  /** How many in a row. */
  count: number;
  /** What it was asked for: a different view or setting may be tried at once. */
  asked: string;
  waitMs: number;
}

export interface SlotState {
  answer?: CardAnswer;
  /** When the answer came. */
  at: number;
  /** What the answer is for: the view, width and settings. */
  asked: string;
  failure?: Failure;
  /** An event that didn't get through, for Try again (sent with the same id). */
  unsent?: CardEvent;
  /** The event on its way. */
  sending?: CardEvent;
  /** Goes up with each event that worked: typed text is cleared then. */
  done: number;
}

const EMPTY: SlotState = { at: 0, asked: '', done: 0 };

interface AnswersState {
  slots: Record<string, SlotState>;
  /** Cards open full screen: their copy on Root doesn't ask meanwhile. */
  full: string[];
}

export const useAnswers = create<AnswersState>()(() => ({ slots: {}, full: [] }));

const slotKey = (cardId: string, slot: Slot) => `${cardId}:${slot}`;

/** The last answer for a card, read from storage the first time (only the one on Root is saved). */
export function loadSlot(cardId: string, slot: Slot): SlotState {
  const known = useAnswers.getState().slots[slotKey(cardId, slot)];
  if (known) return known;
  if (slot === 'full') return EMPTY;
  return readSaved(cardId);
}

const savedCache = new Map<string, SlotState>();
function readSaved(cardId: string): SlotState {
  const cached = savedCache.get(cardId);
  if (cached) return cached;
  let state = EMPTY;
  try {
    const raw = mmkvStorage.getItem(SAVED + cardId) as string | null;
    const saved = raw ? (JSON.parse(raw) as { answer: CardAnswer; at: number; asked: string }) : null;
    if (saved?.answer) state = { ...EMPTY, ...saved };
  } catch {
    // Asked for again instead.
  }
  savedCache.set(cardId, state);
  return state;
}

export const useSlot = (cardId: string, slot: Slot): SlotState => useAnswers((state) => state.slots[slotKey(cardId, slot)]) ?? loadSlot(cardId, slot);

function setSlot(cardId: string, slot: Slot, change: Partial<SlotState>): void {
  const next = { ...loadSlot(cardId, slot), ...change };
  useAnswers.setState((state) => ({ slots: { ...state.slots, [slotKey(cardId, slot)]: next } }));
  if (slot === 'root' && change.answer) {
    void mmkvStorage.setItem(SAVED + cardId, JSON.stringify({ answer: next.answer, at: next.at, asked: next.asked }));
  }
}

/** Forget everything about a card that's been deleted. */
export function forgetAnswers(cardId: string): void {
  useAnswers.setState((state) => {
    const { [slotKey(cardId, 'root')]: _root, [slotKey(cardId, 'full')]: _full, ...slots } = state.slots;
    return { slots };
  });
  savedCache.delete(cardId);
  void mmkvStorage.removeItem(SAVED + cardId);
}

/** A card opened or left full screen. Leaving it, the copy on Root catches up with whatever was done there. */
export function setFullOpen(cardId: string, open: boolean): void {
  if (open) return useAnswers.setState((state) => ({ full: [...state.full, cardId] }));
  const full = loadSlot(cardId, 'full');
  const root = loadSlot(cardId, 'root');
  // Its `state` goes on being used, and the rest is asked for again at Root's size.
  if (full.answer && full.at > root.at && root.answer) setSlot(cardId, 'root', { asked: '', answer: { ...root.answer, state: full.answer.state } });
  useAnswers.setState((state) => {
    const { [slotKey(cardId, 'full')]: _full, ...slots } = state.slots;
    return { slots, full: state.full.filter((id) => id !== cardId) };
  });
}

/** What a request would be for, to tell whether the answer in hand still fits. */
export const askedFor = (shape: Shape, settings: unknown): string => `${shape.view}|${shape.width}|${JSON.stringify(settings)}`;

/** When to ask next (epoch ms; the past means now), or null: not until it's shown again. */
export function nextAskAt(state: SlotState, asked: string, now: number): number | null {
  // Someone's tap is on its way: its answer is the card.
  if (state.sending) return null;
  const { failure, answer } = state;
  if (failure) return failure.asked !== asked && !failure.waitMs ? now : failure.at + Math.max(failure.waitMs, Math.min(LONGEST_WAIT_MS, FIRST_WAIT_MS * 2 ** (failure.count - 1)));
  if (!answer || state.asked !== asked) return now;
  if (answer.refreshAfter !== null) return state.at + answer.refreshAfter * 1000;
  return now - state.at >= LIMITS.shortestRefresh * 1000 ? now : null;
}

const turns = new Map<string, number>();
const asking = new Map<string, string>();

/** Asks a card's server how it should look (or passes on an event) and keeps the answer. Never throws. */
export async function askFor(cardId: string, slot: Slot, shape: Shape, event?: CardEvent): Promise<void> {
  const card = useRootStore.getState().cards.find((c) => c.id === cardId);
  if (!card || card.deactivated || !useRemoteStore.getState().enabled) return;
  const { server, info, gap } = sourceOf(card);
  if (!server || !info || gap) return;
  const data = remoteData(card);
  const settings = settingValues(info.settings, data.settings ?? {});
  const asked = askedFor(shape, settings);
  const key = slotKey(cardId, slot);
  // One tap at a time, and nothing else while it's on its way; the same question isn't asked twice at once.
  if (loadSlot(cardId, slot).sending || (!event && asking.get(key) === asked)) return;

  const turn = (turns.get(key) ?? 0) + 1;
  turns.set(key, turn);
  asking.set(key, asked);
  if (event) setSlot(cardId, slot, { sending: event, unsent: undefined, failure: undefined });
  // Overtaken by a newer request, or the card was deleted meanwhile: this answer is old news.
  const stale = () => turns.get(key) !== turn || !useRootStore.getState().cards.some((c) => c.id === cardId);

  try {
    const { answer: before } = loadSlot(cardId, slot);
    const answer = await askCard(server.url, {
      ask: event ? 'event' : 'render',
      card: data.ref ?? cardId,
      kind: info.kind,
      ...shape,
      settings,
      state: (before ?? loadSlot(cardId, 'root').answer)?.state ?? null,
      ...(event ? { event } : null),
    });
    if (stale()) return;
    const now = Date.now();
    const done = loadSlot(cardId, slot).done;
    if (answer.status === 'error') {
      // It did answer, so there's nothing to send again; the last good card stays up.
      const count = (loadSlot(cardId, slot).failure?.count ?? 0) + 1;
      setSlot(cardId, slot, { sending: undefined, unsent: undefined, failure: { text: answer.message ?? 'The server says something went wrong.', at: now, count, asked, waitMs: (answer.refreshAfter ?? 0) * 1000 } });
      return;
    }
    setSlot(cardId, slot, { answer, at: now, asked, failure: undefined, sending: undefined, unsent: undefined, done: event ? done + 1 : done });
    if (event && answer.message) toast(answer.message);
    // The card's stamp says when what it shows last changed; this also redraws its title and pinned line.
    if (JSON.stringify(answer) !== JSON.stringify(before)) useRootStore.getState().updateCardData(cardId, {});
    if (now - server.describedAt > DESCRIBE_EVERY_MS) void refreshDescription(server.id);
  } catch (e) {
    if (stale()) return;
    const count = (loadSlot(cardId, slot).failure?.count ?? 0) + 1;
    setSlot(cardId, slot, {
      sending: undefined,
      unsent: event ?? loadSlot(cardId, slot).unsent,
      failure: { text: e instanceof Error ? e.message : 'Couldn’t reach the server.', at: Date.now(), count, asked, waitMs: e instanceof AskError ? e.waitMs : 0 },
    });
  } finally {
    if (turns.get(key) === turn) asking.delete(key);
  }
}

export const newEvent = (action: string, value: CardEvent['value'], inputs: Record<string, string>): CardEvent => ({
  id: `${newId()}${newId()}`,
  action,
  value,
  inputs,
});

const describing = new Set<string>();

/** Asks a server again what it offers. Quietly keeps what's known if it doesn't answer. */
export async function refreshDescription(serverId: string): Promise<void> {
  const server = useRemoteStore.getState().servers.find((s) => s.id === serverId);
  if (!server || describing.has(serverId)) return;
  describing.add(serverId);
  try {
    useRemoteStore.getState().redescribe(serverId, await askDescription(server.url));
  } catch {
    // Tried again after the next card that does arrive.
  } finally {
    describing.delete(serverId);
  }
}
