import { create } from 'zustand';

import { useRootStore, type RootCard } from '@/data/rootStore';
import { mmkvStorage } from '@/data/storage';
import { askActions, AskError, askCard, askDescription } from '@/external/ask';
import { saveKey, tryKey } from '@/external/keys';
import { LIMITS, settingValues, type CardAnswer, type CardContext, type CardEvent, type CardInfo } from '@/external/format';
import { isAllowed, isExternal, remoteData, sourceOf, useRemoteStore, type CardServer } from '@/external/store';
import { toast } from '@/ui/toast';
import { newId } from '@/utils/newId';

/**
 * What servers and apps last said about each external card, and when to ask again. Every request goes through `askFor`.
 *
 * Saved apart from the cards themselves: Leaf Assistant searches a card's data, and what a server writes is not for it to
 * read. Cards from a server with an access key aren't saved at all: that storage isn't encrypted. The names don't start with `canopy.`, which also keeps them out of backups.
 */
const SAVED = 'remote.answer.';
/** Goes up when a saved answer from before would no longer draw: it's asked for again instead. */
const SAVED_SHAPE = 2;
const DESCRIBE_EVERY_MS = 24 * 60 * 60_000;
const FIRST_WAIT_MS = 60_000;
const LONGEST_WAIT_MS = 60 * 60_000;
/** However often an app says there's news, its card isn't asked for more often than this. */
export const SHORTEST_NEWS_MS = 10_000;

interface Failure {
  text: string;
  at: number;
  /** How many in a row. */
  count: number;
  /** What it was asked for: a changed setting may be tried at once. */
  asked: string;
  waitMs: number;
  /** An access key would help. */
  needsKey?: boolean;
}

export interface AnswerState {
  answer?: CardAnswer;
  /** When the answer came. */
  at: number;
  /** The settings the answer is for. */
  asked: string;
  failure?: Failure;
  /** An event that didn't get through, for Try again (sent with the same id). */
  unsent?: CardEvent;
  /** The event on its way. */
  sending?: CardEvent;
  /** Its app has said there's something new since the answer. */
  outdated?: boolean;
  /** Goes up with each event that worked: typed text is cleared then. */
  done: number;
}

const EMPTY: AnswerState = { at: 0, asked: '', done: 0 };

const useAnswers = create<{ cards: Record<string, AnswerState> }>()(() => ({ cards: {} }));

const savedCache = new Map<string, AnswerState>();
function readSaved(cardId: string): AnswerState {
  const cached = savedCache.get(cardId);
  if (cached) return cached;
  let state = EMPTY;
  try {
    const raw = mmkvStorage.getItem(SAVED + cardId) as string | null;
    const saved = raw ? (JSON.parse(raw) as { answer: CardAnswer; at: number; asked: string; shape?: number }) : null;
    if (saved?.answer && saved.shape === SAVED_SHAPE) state = { ...EMPTY, answer: saved.answer, at: saved.at, asked: saved.asked };
  } catch {
    // Asked for again instead.
  }
  savedCache.set(cardId, state);
  return state;
}

/** What's known about a card, read from storage the first time. */
export const answerFor = (cardId: string): AnswerState => useAnswers.getState().cards[cardId] ?? readSaved(cardId);

export const useAnswer = (cardId: string): AnswerState => useAnswers((state) => state.cards[cardId]) ?? readSaved(cardId);

/** `keep` false: for this session only. */
function change(cardId: string, changes: Partial<AnswerState>, keep = true): void {
  const next = { ...answerFor(cardId), ...changes };
  useAnswers.setState((state) => ({ cards: { ...state.cards, [cardId]: next } }));
  if (changes.answer && keep) void mmkvStorage.setItem(SAVED + cardId, JSON.stringify({ answer: next.answer, at: next.at, asked: next.asked, shape: SAVED_SHAPE }));
}

/** An app says a card has something new: asked for again as soon as it can be seen. */
export const markOutdated = (cardId: string): void => change(cardId, { outdated: true });

/** Forget everything about a card that's been deleted. */
export function forgetAnswers(cardId: string): void {
  useAnswers.setState((state) => {
    const { [cardId]: _gone, ...cards } = state.cards;
    return { cards };
  });
  savedCache.delete(cardId);
  void mmkvStorage.removeItem(SAVED + cardId);
}

/**
 * When to ask next (epoch ms; the past means now), or null: not until it's shown again. `justShown`: Root was just opened, so a
 * server that couldn't be reached is worth another try (you may be home again) without waiting out the longer gaps.
 */
export function nextAskAt(state: AnswerState, asked: string, now: number, justShown: boolean): number | null {
  // Someone's tap is on its way: its answer is the card.
  if (state.sending) return null;
  const { failure, answer } = state;
  if (failure) {
    if (failure.asked !== asked && !failure.waitMs) return now;
    const wait = justShown ? FIRST_WAIT_MS : Math.min(LONGEST_WAIT_MS, FIRST_WAIT_MS * 2 ** (failure.count - 1));
    return failure.at + Math.max(failure.waitMs, wait);
  }
  if (!answer || state.asked !== asked) return now;
  if (state.outdated) return state.at + SHORTEST_NEWS_MS;
  if (answer.refreshAfter !== null) return state.at + answer.refreshAfter * 1000;
  return now - state.at >= LIMITS.shortestRefresh * 1000 ? now : null;
}

/** What goes with every question to a card. */
export const contextOf = (card: RootCard, info: CardInfo): CardContext => ({
  card: remoteData(card).ref ?? card.id,
  settings: settingValues(info.settings, remoteData(card).settings ?? {}),
  state: answerFor(card.id).answer?.state ?? null,
});

const turns = new Map<string, number>();
const asking = new Map<string, string>();

/**
 * Asks a card's server how it should look (or passes on an event) and keeps the answer, which holds every view. Never throws.
 * A card open full screen is drawn twice and both ask on time: the second finds the first's question already on its way.
 */
export async function askFor(cardId: string, event?: CardEvent): Promise<void> {
  const card = useRootStore.getState().cards.find((c) => c.id === cardId);
  if (!card || card.deactivated) return;
  const { server, info, gap } = sourceOf(card);
  if (!server || !info || gap || !isAllowed(server, useRemoteStore.getState().enabled)) return;
  const context = contextOf(card, info);
  const asked = JSON.stringify(context.settings);
  // One tap at a time, and nothing else while it's on its way; the same question isn't asked twice at once.
  if (answerFor(cardId).sending || (!event && asking.get(cardId) === asked)) return;

  const turn = (turns.get(cardId) ?? 0) + 1;
  turns.set(cardId, turn);
  asking.set(cardId, asked);
  // News from here on is about something this answer may not have in it.
  if (event) change(cardId, { sending: event, unsent: undefined, failure: undefined, outdated: false });
  else if (answerFor(cardId).outdated) change(cardId, { outdated: false });
  // Overtaken by a newer request, or the card was deleted meanwhile: this answer is old news.
  const stale = () => turns.get(cardId) !== turn || !useRootStore.getState().cards.some((c) => c.id === cardId);

  try {
    const { answer: before } = answerFor(cardId);
    const answer = await askCard(server.url, info.kind, context, event);
    if (stale()) return;
    const now = Date.now();
    const done = answerFor(cardId).done;
    if (answer.status === 'error') {
      // It did answer, so there's nothing to send again; the last good card stays up.
      const count = (answerFor(cardId).failure?.count ?? 0) + 1;
      change(cardId, { sending: undefined, unsent: undefined, failure: { text: answer.message ?? 'It says something went wrong.', at: now, count, asked, waitMs: (answer.refreshAfter ?? 0) * 1000 } });
      return;
    }
    change(cardId, { answer, at: now, asked, failure: undefined, sending: undefined, unsent: undefined, done: event ? done + 1 : done }, !info.login && !server.keyId);
    if (event && answer.message) toast(answer.message);
    // The card's stamp says when what it shows last changed; this also redraws its title and pinned line.
    if (JSON.stringify(answer) !== JSON.stringify(before)) useRootStore.getState().updateCardData(cardId, {});
    refreshIfOld(server);
  } catch (e) {
    if (stale()) return;
    const count = (answerFor(cardId).failure?.count ?? 0) + 1;
    change(cardId, {
      sending: undefined,
      unsent: event ?? answerFor(cardId).unsent,
      failure: { text: e instanceof Error ? e.message : 'It couldn’t be reached.', at: Date.now(), count, asked, waitMs: e instanceof AskError ? e.waitMs : 0, needsKey: e instanceof AskError && e.needsKey },
    });
  } finally {
    if (turns.get(cardId) === turn) asking.delete(cardId);
  }
}

/** A server has a new access key, or none any more: what its cards showed with the old one goes, and they're asked for again. */
export function startAfresh(serverId: string): void {
  for (const card of useRootStore.getState().cards) if (isExternal(card) && remoteData(card).server === serverId) forgetAnswers(card.id);
}

export const newEvent = (action: string, value: CardEvent['value'], inputs: Record<string, string>): CardEvent => ({
  id: `${newId()}${newId()}`,
  action,
  value,
  inputs,
});

const describing = new Set<string>();

const HOUR_MS = 60 * 60_000;

/** Once a day, a server that's answering is also asked whether what it offers has changed; within the hour if its phrases didn't come. */
export function refreshIfOld(server: CardServer): void {
  const incomplete = server.cards.some((info) => info.assistant && !server.actions[info.kind]);
  if (Date.now() - server.describedAt > (incomplete ? HOUR_MS : DESCRIBE_EVERY_MS)) void refreshDescription(server.id);
}

/** Asks a server's cards for the phrases they answer to, one card at a time. Any that can't be had just now stay as they were. */
export async function loadActions(serverId: string): Promise<void> {
  const server = useRemoteStore.getState().servers.find((s) => s.id === serverId);
  for (const info of server?.cards ?? []) {
    if (!server || !info.assistant) continue;
    const actions = await askActions(server.url, info.kind).catch(() => null);
    if (actions) useRemoteStore.getState().setActions(serverId, info.kind, actions);
  }
}

/** Asks a server again what it offers. Quietly keeps what's known if it doesn't answer. */
export async function refreshDescription(serverId: string): Promise<void> {
  const server = useRemoteStore.getState().servers.find((s) => s.id === serverId);
  if (!server || describing.has(serverId)) return;
  describing.add(serverId);
  try {
    useRemoteStore.getState().redescribe(serverId, await askDescription(server.url));
    await loadActions(serverId);
  } catch {
    // Tried again after the next card that does arrive.
  } finally {
    describing.delete(serverId);
  }
}

/** Saves an access key the server has just taken, and asks its cards again with it. */
export async function giveKey(serverId: string, url: string, key: string): Promise<void> {
  await saveKey(serverId, key);
  tryKey(url, null);
  startAfresh(serverId);
  void refreshDescription(serverId);
}
