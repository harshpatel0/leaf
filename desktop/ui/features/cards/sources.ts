import { useRootStore } from '@/data/rootStore';
import { mmkvStorage } from '@/data/storage';
import type { DeskCard, DeskKitExtra, DeskSource, ToDesk } from '@/desk/format';
import { adoptState, answerFor, askFor, forgetAnswers, markOutdated, savedName, startAfresh, stateOf, watchAnswers } from '@/external/answers';
import { pageOf, placeOf } from '@/external/places';
import { isExternal, sourceOf, thisPhone, useRemoteStore, type CardServer } from '@/external/store';

import { isShown } from '../shown';

import { setDirect } from './direct';
import { act } from './sync';

/** What the phone said about where `kit` cards come from. */
let heard: Pick<Extract<ToDesk, { t: 'sources' }>, 'list' | 'allowHttp'> = { list: [], allowHttp: false };

/** As Leaf's own store has them, so its code for cards from outside Leaf works here as it is. */
const forLeaf = ({ app, pack, private: secret, direct: _direct, ...source }: DeskSource): CardServer => ({
  ...source,
  app: app && { packageName: app.packageName, label: app.label, certificate: '', trustedOn: app.trusted ? thisPhone() : null },
  // Leaf keeps no answers from a server with a key. The key itself never comes here.
  keyId: secret ? 'on-phone' : null,
  // Its files and its code stay on the phone, which runs it. What it may do is shown here as it is there.
  pack: pack && { folder: '', phone: pack.here ? thisPhone() : '', code: pack.code, allowed: pack.allowed, sites: pack.sites, online: pack.online, version: null, author: null, about: null },
  actions: {},
  // Asking what they offer is up to the phone.
  describedAt: Infinity,
});

/** What each pack may do, by its id. */
const allowedIn = (list: DeskSource[]) => new Map(list.flatMap(({ id, pack }) => (pack ? [[id, `${pack.allowed} ${pack.online}`] as const] : [])));

export function hearSources(sources: typeof heard): void {
  const before = allowedIn(heard.list);
  heard = sources;
  setDirect(sources.list.filter((source) => source.direct).map((source) => source.url));
  useRemoteStore.setState({ enabled: true, allowHttp: sources.allowHttp, servers: sources.list.map(forLeaf) });
  // As on the phone: what a pack's cards showed goes when what it may do changes.
  for (const [id, now] of allowedIn(sources.list)) if (before.has(id) && before.get(id) !== now) startAfresh(id);
}

/** The phone sent a kit card again: finds out whether it looks different now. */
export function refreshKit(card: DeskCard, before: DeskCard | undefined): void {
  const known = answerFor(card.id);
  const now = card.extra as DeskKitExtra | undefined;
  const last = before?.extra as DeskKitExtra | undefined;
  // Only if it's new from the phone: a tap here can be ahead of it.
  if (now && now.state !== last?.state && now.state !== stateOf(card.id)) {
    adoptState(card.id, now.state);
    // Things have moved on from whatever failed, so it isn't waited out.
    if (known.failure) lookAgain(card.id);
  } else if (now?.news && !last?.news) {
    markOutdated(card.id);
  } else if (known.failure && !known.unsent) {
    // It may have only been the phone that was missing.
    lookAgain(card.id);
  }
}

function lookAgain(id: string): void {
  if (isShown()) void askFor(id, pageOf(placeOf(id)));
  else markOutdated(id);
}

/** After a tap here, the phone goes on from the same place. Settings it changed go as any change to a card does. */
export function watchTaps(): void {
  watchAnswers((now, before) => {
    for (const [key, { done }] of Object.entries(now)) {
      if (done <= (before[key]?.done ?? 0)) continue;
      const id = key.split('\n')[0];
      const card = useRootStore.getState().cards.find((c) => c.id === id);
      const { server } = card && isExternal(card) ? sourceOf(card) : {};
      // Once all of the answer is in.
      if (server) queueMicrotask(() => void act(id, 'tapped', stateOf(id)));
    }
  });
}

export const forgetCard = forgetAnswers;

export interface KeptSources {
  heard: typeof heard;
  /** Cards' last answers, by id. */
  answers: Record<string, string>;
}

export function keepSources(cards: DeskCard[]): KeptSources {
  const secret = new Set(heard.list.filter((source) => source.private).map((source) => source.id));
  const answers = cards.flatMap(({ id, by, data }) => {
    const saved = by === 'kit' && !secret.has(String(data.server)) ? (mmkvStorage.getItem(savedName(id)) as string | null) : null;
    return saved ? [[id, saved]] : [];
  });
  return { heard, answers: Object.fromEntries(answers) as Record<string, string> };
}

export function restoreSources(kept: KeptSources): void {
  hearSources(kept.heard);
  for (const [id, answer] of Object.entries(kept.answers)) void mmkvStorage.setItem(savedName(id), answer);
}
