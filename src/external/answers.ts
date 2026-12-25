import { create } from 'zustand';

import { useRootStore, type RootCard } from '@/data/rootStore';
import { mmkvStorage } from '@/data/storage';
import { askActions, AskError, askCard, askDescription, askMore, askPage } from '@/external/ask';
import { saveKey, tryKey } from '@/external/keys';
import { LIMITS, savedValue, settingValues, type CardAnswer, type CardContext, type CardEvent, type CardInfo, type ListItem, type Part } from '@/external/format';
import { follow, forgetPlace, pageOf, placeOf } from '@/external/places';
import { isAllowed, isExternal, isTooNew, remoteData, sourceOf, useRemoteStore, type CardServer } from '@/external/store';
import { toast } from '@/ui/toast';
import { newId } from '@/utils/newId';

/**
 * What servers and apps last said about each external card, and when to ask again. Every request goes through `askFor`.
 *
 * Saved apart from the cards themselves: Leaf Assistant searches a card's data, and what a server writes is not for it to
 * read. Cards from a server with an access key aren't saved at all: that storage isn't encrypted. The names don't start with `canopy.`, which also keeps them out of backups.
 */
const SAVED = 'remote.answer.';
/** What a card's last answer is saved as. */
export const savedName = (cardId: string): string => SAVED + cardId;
/** Goes up when a saved answer from before would no longer draw: it's asked for again instead. */
const SAVED_SHAPE = 3;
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
  /** A card's `state` from a tap somewhere else, newer than the one in its answer. Gone with its next answer. */
  adopted?: string | null;
  /** Goes up with each event that worked: typed text is cleared then. */
  done: number;
}

const EMPTY: AnswerState = { at: 0, asked: '', done: 0 };

const useAnswers = create<{ cards: Record<string, AnswerState> }>()(() => ({ cards: {} }));

/** What a page's answer is kept under, beside its card's own. A card's id never has a line break in it. */
export const pageKey = (cardId: string, page: string | null): string => (page === null ? cardId : `${cardId}\n${page}`);

const savedCache = new Map<string, AnswerState>();
function readSaved(cardId: string): AnswerState {
  const cached = savedCache.get(cardId);
  if (cached) return cached;
  let state = EMPTY;
  const split = cardId.indexOf('\n');
  if (split !== -1) {
    // Pages are only saved inside their card's answer.
    const card = answerFor(cardId.slice(0, split));
    const page = card.answer?.pages?.[cardId.slice(split + 1)];
    if (page) state = { ...EMPTY, answer: page, at: card.at, asked: card.asked };
    savedCache.set(cardId, state);
    return state;
  }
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

/** Hears whenever any of them changes, with all of them (by card id, or `pageKey`). Returns how to stop. */
export const watchAnswers = (heard: (now: Record<string, AnswerState>, before: Record<string, AnswerState>) => void): (() => void) =>
  useAnswers.subscribe((now, before) => heard(now.cards, before.cards));

/** What a card's `<state>` is now: it goes with every question. */
export function stateOf(cardId: string): string | null {
  const { adopted, answer } = answerFor(cardId);
  return adopted !== undefined ? adopted : (answer?.state ?? null);
}

/** Its app has said there's something new. (After a tap somewhere else it's asked for again too, but that's not news.) */
export function hasNews(cardId: string): boolean {
  const { outdated, adopted } = answerFor(cardId);
  return !!outdated && adopted === undefined;
}

/** `keep` false: for this session only. */
function change(cardId: string, changes: Partial<AnswerState>, keep = true): void {
  const next = { ...answerFor(cardId), ...(changes.answer ? { adopted: undefined } : null), ...changes };
  useAnswers.setState((state) => ({ cards: { ...state.cards, [cardId]: next } }));
  if (changes.answer && keep) void mmkvStorage.setItem(SAVED + cardId, JSON.stringify({ answer: next.answer, at: next.at, asked: next.asked, shape: SAVED_SHAPE }));
}

/** An app says a card has something new: asked for again as soon as it can be seen. */
export const markOutdated = (cardId: string): void => change(cardId, { outdated: true });

/** Forget everything about a card that's been deleted, its pages too. */
export function forgetAnswers(cardId: string): void {
  const mine = (key: string) => key === cardId || key.startsWith(`${cardId}\n`);
  const without = <T>(all: Record<string, T>) => Object.fromEntries(Object.entries(all).filter(([key]) => !mine(key)));
  useAnswers.setState((state) => ({ cards: without(state.cards) }));
  useLonger.setState((state) => ({ lists: without(state.lists) }));
  for (const key of [...savedCache.keys()]) if (mine(key)) savedCache.delete(key);
  forgetPlace(cardId);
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
  state: stateOf(card.id),
});

const turns = new Map<string, number>();
const asking = new Map<string, string>();

/** Where to ask about a card, or null while it can't be asked. */
function reach(cardId: string) {
  const card = useRootStore.getState().cards.find((c) => c.id === cardId);
  if (!card || card.deactivated) return null;
  const { server, info, gap } = sourceOf(card);
  if (!server || !info || gap || !isAllowed(server, useRemoteStore.getState().enabled)) return null;
  const context = contextOf(card, info);
  return { server, info, context, asked: JSON.stringify(context.settings) };
}

/**
 * Asks a card's server how it (or one of its pages) should look, or passes on an event, and keeps the answer. Never throws.
 * A card open full screen is drawn twice and both ask on time: the second finds the first's question already on its way.
 */
export async function askFor(cardId: string, page: string | null = null, event?: CardEvent): Promise<void> {
  const to = reach(cardId);
  if (!to) return;
  const { server, info, context, asked } = to;
  const key = pageKey(cardId, page);
  // One tap at a time, and nothing else while it's on its way; the same question isn't asked twice at once.
  if (answerFor(key).sending || (!event && asking.get(key) === asked)) return;

  const turn = (turns.get(key) ?? 0) + 1;
  turns.set(key, turn);
  asking.set(key, asked);
  // News from here on is about something this answer may not have in it.
  if (event) change(key, { sending: event, unsent: undefined, failure: undefined, outdated: false });
  else if (answerFor(key).outdated) change(key, { outdated: false });
  // Overtaken by a newer request, or the card was deleted meanwhile: this answer is old news.
  const stale = () => turns.get(key) !== turn || !useRootStore.getState().cards.some((c) => c.id === cardId);

  try {
    const { answer: before } = answerFor(key);
    const answer = page === null ? await askCard(server.url, info.kind, context, event) : await askPage(server.url, info.kind, context, page, event);
    if (stale()) return;
    const now = Date.now();
    const done = answerFor(key).done;
    if (answer.status === 'error') {
      // It did answer, so there's nothing to send again; the last good card stays up.
      const count = (answerFor(key).failure?.count ?? 0) + 1;
      change(key, { sending: undefined, unsent: undefined, failure: { text: answer.message ?? 'It says something went wrong.', at: now, count, asked, waitMs: (answer.refreshAfter ?? 0) * 1000 } });
      return;
    }
    const keep = page === null && !server.keyId;
    // "Delete" and back: there's no page left to show, so what it showed isn't kept either.
    const gone = page !== null && !!answer.go && !answer.views.expanded;
    change(key, { answer: gone ? undefined : answer, at: now, asked, failure: undefined, sending: undefined, unsent: undefined, done: event ? done + 1 : done }, keep);
    keepPages(cardId, page, answer, now, asked);
    if (event) {
      outdateOthers(cardId, key);
      if (answer.message) toast(answer.message);
      saveSettings(cardId, answer, asked);
      // Only if you're still where you tapped.
      if (answer.go && pageOf(placeOf(cardId)) === page) follow(cardId, answer.go);
    }
    void reloadLonger(cardId, page, answer, !!event);
    // The card's stamp says when what it shows last changed; this also redraws its title and pinned line.
    if (page === null && JSON.stringify(answer) !== JSON.stringify(before)) useRootStore.getState().updateCardData(cardId, {});
    refreshIfOld(server);
  } catch (e) {
    if (stale()) return;
    const count = (answerFor(key).failure?.count ?? 0) + 1;
    change(key, {
      sending: undefined,
      unsent: event ?? answerFor(key).unsent,
      failure: { text: e instanceof Error ? e.message : 'It couldn’t be reached.', at: Date.now(), count, asked, waitMs: e instanceof AskError ? e.waitMs : 0, needsKey: e instanceof AskError && e.needsKey },
    });
  } finally {
    if (turns.get(key) === turn) asking.delete(key);
  }
}

/** Settings a tap in the card changed. Only its own, and only to something they can be. */
function saveSettings(cardId: string, { save = {} }: CardAnswer, sentWith: string): void {
  const card = useRootStore.getState().cards.find((c) => c.id === cardId);
  const info = card && sourceOf(card).info;
  if (!info) return;
  const data = remoteData(card);
  const settings = { ...data.settings };
  const goneBy = JSON.stringify(settingValues(info.settings, settings));
  const labels = { ...data.labels };
  let changed = false;
  for (const field of info.settings) {
    const value = Object.hasOwn(save, field.key) ? savedValue(field, save[field.key]) : undefined;
    if (value === undefined) continue;
    settings[field.key] = value;
    labels[field.key] = Object.fromEntries(save[field.key].map((option) => [option.value, option.label]));
    changed = true;
  }
  if (!changed) return;
  useRootStore.getState().updateCardData(cardId, { settings, labels });
  // The answer this came with already goes by them, so nothing has to be asked again. Unless you changed one meanwhile.
  if (goneBy !== sentWith) return;
  const asked = JSON.stringify(settingValues(info.settings, settings));
  const start = `${cardId}\n`;
  for (const key of Object.keys(useAnswers.getState().cards)) if (key === cardId || key.startsWith(start)) change(key, { asked }, false);
}

/** The pages sent along with a card, and the state a page sent for its card. */
function keepPages(cardId: string, page: string | null, answer: CardAnswer, at: number, asked: string): void {
  for (const [name, sent] of Object.entries(answer.pages ?? {})) {
    const key = pageKey(cardId, name);
    // One with a tap on its way gets a newer answer in a moment.
    if (!answerFor(key).sending) change(key, { answer: sent, at, asked, failure: undefined, outdated: false }, false);
  }
  const card = answerFor(cardId).answer;
  if (page !== null && answer.state !== null && card) change(cardId, { answer: { ...card, state: answer.state } }, false);
}

/** The card was tapped on the phone or on LeafDesk, whichever this isn't: go on from the state it has there, and ask again. */
export function adoptState(cardId: string, state: string | null): void {
  change(cardId, { adopted: state, outdated: true });
  outdateOthers(cardId, cardId);
}

/** A tap may have changed what the card's other pages show, so each is asked for again when it's next on screen. */
function outdateOthers(cardId: string, but: string): void {
  for (const [key, state] of Object.entries(useAnswers.getState().cards)) {
    if (key !== but && state.answer && (key === cardId || key.startsWith(`${cardId}\n`))) markOutdated(key);
  }
}

// ------------------------------------------------------------------ lists that go on

/** What was loaded after a list's first answer. */
export interface Longer {
  items: ListItem[];
  next: string | null;
  /** The `more` its list ended with then. */
  first: string;
  loading: boolean;
  failed: boolean;
}

const useLonger = create<{ lists: Record<string, Longer> }>()(() => ({ lists: {} }));

const listKey = (cardId: string, page: string | null, list: string) => `${pageKey(cardId, page)}\n\n${list}`;
const setLonger = (key: string, next: Longer | null) =>
  useLonger.setState(({ lists: { [key]: _old, ...lists } }) => ({ lists: next ? { ...lists, [key]: next } : lists }));

export const useLongerList = (cardId: string, page: string | null, list: string): Longer | undefined => useLonger((state) => state.lists[listKey(cardId, page, list)]);
export const longerList = (cardId: string, page: string | null, list: string): Longer | undefined => useLonger.getState().lists[listKey(cardId, page, list)];

/** Loads what comes next in a list. `first`: the `more` in the answer it's from. */
export async function loadMore(cardId: string, page: string | null, list: string, first: string): Promise<void> {
  const to = reach(cardId);
  const key = listKey(cardId, page, list);
  const now = useLonger.getState().lists[key];
  const from = now ? now.next : first;
  if (!to || now?.loading || from === null) return;
  const start: Longer = { ...(now ?? { items: [], next: first, first }), loading: true, failed: false };
  setLonger(key, start);
  const got = await askMore(to.server.url, to.info.kind, to.context, { page, list, from }).catch(() => null);
  // Something newer took its place, or the card is gone.
  if (useLonger.getState().lists[key] !== start) return;
  setLonger(key, got ? { ...start, items: [...start.items, ...got.items].slice(0, LIMITS.listItems), next: got.next === from ? null : got.next, loading: false } : { ...start, loading: false, failed: true });
}

const RELOADED_AT_ONCE = 5;

/** What was loaded after a list may have changed too, after a tap or when the list ends somewhere else: had again, then swapped in one go. */
async function reloadLonger(cardId: string, page: string | null, answer: CardAnswer, tapped: boolean): Promise<void> {
  const start = `${pageKey(cardId, page)}\n\n`;
  for (const [key, old] of Object.entries(useLonger.getState().lists)) {
    if (!key.startsWith(start)) continue;
    const list = key.slice(start.length);
    const first = moreIn(Object.values(answer.views), list);
    if (first === null) setLonger(key, null);
    if (first === null || (first === old.first && !tapped)) continue;
    const to = reach(cardId);
    const mine: Longer = { ...old, loading: true, failed: false };
    setLonger(key, mine);
    const items: ListItem[] = [];
    let next: string | null = first;
    let failed = false;
    for (let i = 0; to && next !== null && i < RELOADED_AT_ONCE && items.length < old.items.length; i++) {
      const from: string = next;
      const got = await askMore(to.server.url, to.info.kind, to.context, { page, list, from }).catch(() => null);
      failed = !got;
      if (!got) break;
      items.push(...got.items);
      next = got.next === from ? null : got.next;
    }
    if (useLonger.getState().lists[key] === mine) setLonger(key, { items: items.slice(0, LIMITS.listItems), next, first, loading: false, failed });
  }
}

/** Where a list in an answer says it goes on. */
function moreIn(parts: (Part | null | undefined)[], list: string): string | null {
  for (const part of parts) {
    if (!part) continue;
    // One view may show only the start of a list that goes on in another.
    if (part.type === 'list' && part.id === list && part.more !== null) return part.more;
    const more = 'children' in part ? moreIn(part.children, list) : null;
    if (more !== null) return more;
  }
  return null;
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
    if (!server || !info.assistant || isTooNew(server, info)) continue;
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
