import { useEffect, useMemo } from 'react';
import { create } from 'zustand';

import { PageId } from '@/consts/pages';
import { useRootStore, type RootCard } from '@/data/rootStore';
import { useUiStore } from '@/data/uiStore';
import { contextOf, refreshIfOld, SHORTEST_NEWS_MS } from '@/external/answers';
import { AskError, askGlance } from '@/external/ask';
import type { GlanceAnswer, GlanceEntry, GlanceRequest } from '@/external/format';
import { openPage } from '@/external/places';
import { isAllowed, isExternal, remoteData, sourceIn, sourceOf, useRemoteStore, type CardServer } from '@/external/store';
import { toast } from '@/ui/toast';
import { newId } from '@/utils/newId';

/**
 * What external cards on Root have for At a Glance, each from its own `/{kind}/ataglance`: a handful of lines, so the card itself
 * isn't asked for just to find out. Asked only while Tiles is showing. Kept for the session only: old news isn't worth a glance.
 */
interface CardGlance {
  answer: GlanceAnswer | null;
  at: number;
  /** Not asked again before this. */
  next: number;
  /** The settings it was asked with. */
  asked: string;
  /** Whose access key it was asked with. What one key opened isn't shown once it's gone. */
  keyId: string | null;
  failures: number;
}

const FIRST_WAIT_MS = 60_000;
const LONGEST_WAIT_MS = 60 * 60_000;
/** A server that has gone quiet: what it last said is dropped this long after it was due again. */
const STALE_MS = 60 * 60_000;

const useGlanceStore = create<{ cards: Record<string, CardGlance> }>()(() => ({ cards: {} }));
const asking = new Set<string>();

const save = (cardId: string, glance: CardGlance) => useGlanceStore.setState((state) => ({ cards: { ...state.cards, [cardId]: glance } }));

/** Never throws; a tap that doesn't get through says so. */
async function ask(cardId: string, event?: GlanceRequest['event']): Promise<void> {
  const card = useRootStore.getState().cards.find((c) => c.id === cardId);
  const { server, info, gap } = card ? sourceOf(card) : { server: null, info: null, gap: null };
  if (!card || !server || !info || gap) return;
  if (asking.has(cardId)) {
    if (event) toast('Still busy with the last one. Try again in a moment.');
    return;
  }
  asking.add(cardId);
  const context = contextOf(card, info);
  const asked = JSON.stringify(context.settings);
  const keyId = server.keyId ?? null;
  try {
    const answer = await askGlance(server.url, info.kind, context, event);
    const at = Date.now();
    save(cardId, { answer, at, next: at + answer.refreshAfter * 1000, asked, keyId, failures: 0 });
    if (event && answer.message) toast(answer.message);
    refreshIfOld(server);
  } catch (e) {
    if (event) return toast('That didn’t go through. Try again in a moment.');
    const known = useGlanceStore.getState().cards[cardId];
    const failures = (known?.failures ?? 0) + 1;
    const wait = Math.max(e instanceof AskError ? e.waitMs : 0, Math.min(LONGEST_WAIT_MS, FIRST_WAIT_MS * 2 ** (failures - 1)));
    save(cardId, { answer: known?.keyId === keyId ? known.answer : null, at: known?.at ?? 0, next: Date.now() + wait, asked, keyId, failures });
  } finally {
    asking.delete(cardId);
  }
}

/** Its data was cleared: what it said before goes. */
export const forgetGlance = (cardId: string): void =>
  useGlanceStore.setState((state) => {
    const { [cardId]: _gone, ...cards } = state.cards;
    return { cards };
  });

/** An app says it has something new for a glance. */
export function markGlanceOutdated(cardId: string): void {
  const known = useGlanceStore.getState().cards[cardId];
  if (known) save(cardId, { ...known, next: Math.min(known.next, known.at + SHORTEST_NEWS_MS) });
}

/** One thing to show, and what can be done with it. */
export interface RemoteGlance {
  cardId: string;
  server: CardServer;
  entry: GlanceEntry;
  /** Goes to its card on Root. */
  open: () => void;
  press?: () => void;
}

const NOTHING: RemoteGlance[] = [];

/** To its card on Root, and the page the item is about. */
const openCard = (card: RootCard, page: string | null) => {
  if (page) openPage(card.id, page, true);
  useRootStore.getState().setFocusCard(card.id);
  useUiStore.getState().setCurrentPage(PageId.Root);
};

type Sources = Pick<ReturnType<typeof useRemoteStore.getState>, 'enabled' | 'servers' | 'allowHttp'>;
type Known = Record<string, CardGlance>;

/** The cards that may say something in At a Glance, and where each is from. */
const glanceCards = (cards: RootCard[], { enabled, servers, allowHttp }: Sources) =>
  cards.flatMap((card) => {
    if (!isExternal(card) || card.deactivated || remoteData(card).glance === false) return [];
    const { server, info, gap } = sourceIn({ servers, allowHttp }, remoteData(card));
    return server && info?.glance && !gap && isAllowed(server, enabled) ? [{ card, server, info }] : [];
  });

/** What they last said that still holds. */
const itemsOf = (sources: ReturnType<typeof glanceCards>, known: Known, now: number): RemoteGlance[] =>
  sources.flatMap(({ card, server }) => {
    const { answer, at = 0, keyId } = known[card.id] ?? {};
    if (!answer || keyId !== (server.keyId ?? null) || now > at + answer.refreshAfter * 1000 + STALE_MS) return [];
    return answer.items
      .filter((entry) => entry.until === null || entry.until > now)
      .map((entry): RemoteGlance => {
        const { button } = entry;
        return {
          cardId: card.id,
          server,
          entry,
          open: () => openCard(card, entry.open),
          press: button ? () => void ask(card.id, { id: `${newId()}${newId()}`, item: entry.id, action: button.tap.action, value: button.tap.value, inputs: {} }) : undefined,
        };
      });
  });

/** What external cards last had for a glance. Asks nobody. */
export const knownGlance = (cards: RootCard[], now: number): RemoteGlance[] => itemsOf(glanceCards(cards, useRemoteStore.getState()), useGlanceStore.getState().cards, now);

/** Everything remote cards have for a glance now; asks the ones that are due while `live`. `now`: the minute clock. */
export function useRemoteGlance(live: boolean, wanted: boolean, now: number): RemoteGlance[] {
  const enabled = useRemoteStore((state) => state.enabled);
  const allowHttp = useRemoteStore((state) => state.allowHttp);
  const servers = useRemoteStore((state) => state.servers);
  const known = useGlanceStore((state) => state.cards);
  const cards = useRootStore((state) => state.cards);

  const sources = useMemo(() => (wanted ? glanceCards(cards, { enabled, servers, allowHttp }) : []), [wanted, enabled, cards, servers, allowHttp]);

  useEffect(() => {
    if (!live) return;
    for (const { card, server, info } of sources) {
      const last = useGlanceStore.getState().cards[card.id];
      // Due, or its settings have changed since.
      if (!last || last.keyId !== (server.keyId ?? null) || Date.now() >= last.next || last.asked !== JSON.stringify(contextOf(card, info).settings)) void ask(card.id);
    }
    // `known`: an app with news is due at once.
  }, [live, sources, now, known]);

  return useMemo(() => {
    const out = itemsOf(sources, known, now);
    return out.length > 0 ? out : NOTHING;
  }, [sources, known, now]);
}
