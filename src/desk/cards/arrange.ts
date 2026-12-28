import { usePinnedStore } from '@/data/pinnedStore';
import { useRootStore, type ArchiveSet, type RootCard, type WidgetType } from '@/data/rootStore';
import type { DeskArrange } from '@/desk/format';
import { isAllowed, useRemoteStore } from '@/external/store';
import { activateCard, deactivateCard } from '@/root/cardActivity';
import { pinCard } from '@/root/pinCard';
import { isWidgetEnabled, WIDGETS } from '@/root/registry';
import { retireCard } from '@/root/retireCard';

import { kindOf } from './kinds';

import type { Refusal } from './edit';

const no = (message: string): Refusal => ({ clash: false, message });

const ID = /^[\w-]{1,60}$/;

/** Whether a card from outside Leaf comes from somewhere that was let onto this phone. */
function isKnown({ server: id, kind }: Record<string, unknown>): boolean {
  const { servers, enabled } = useRemoteStore.getState();
  const server = servers.find((s) => s.id === id);
  return !!server && isAllowed(server, enabled) && server.on.includes(String(kind));
}

function add({ card: id, type, data }: Extract<DeskArrange, { do: 'add' }>): Refusal | ArchiveSet[] | null {
  const external = type === 'remote' || type === 'app' || type === 'pack';
  if (!Object.hasOwn(WIDGETS, type) || !kindOf(type) || typeof data !== 'object' || data === null || Array.isArray(data) || !ID.test(id)) return no('Add that card on your phone');
  if (external ? !isKnown(data) : WIDGETS[type as WidgetType].hiddenFromPicker || !isWidgetEnabled(type as WidgetType)) return no('That card is switched off on your phone');
  const store = useRootStore.getState();
  if (store.cards.some((card) => card.id === id)) return null;
  store.addCard(type as WidgetType, data, id);
  const { restoreOffer, archived, dismissRestoreOffer } = useRootStore.getState();
  if (restoreOffer?.cardId !== id) return null;
  // You're at the computer, so it asks.
  dismissRestoreOffer();
  return archived[restoreOffer.type] ?? null;
}

/** Puts the named cards in this order, in the places they have between them. */
export function inOrder<T extends { id: string }>(cards: T[], order: string[]): T[] {
  const named = new Set(order);
  const moved = order.flatMap((id) => cards.find((card) => card.id === id) ?? []);
  let next = 0;
  return cards.map((card) => (named.has(card.id) ? moved[next++] : card));
}

/** Changes which cards are on Root, or where, for a computer. Gives why not, or the archived data to choose from after adding one. */
export function arrange(asked: DeskArrange): Refusal | ArchiveSet[] | null {
  if (asked.do === 'add') return add(asked);
  const store = useRootStore.getState();
  if (asked.do === 'order') {
    if (!Array.isArray(asked.order) || new Set(asked.order).size !== asked.order.length) return no('Update Leaf or LeafDesk');
    useRootStore.setState({ cards: inOrder(store.cards, asked.order) });
    return null;
  }
  const card: RootCard | undefined = store.cards.find((c) => c.id === asked.card);
  if (!card) return asked.do === 'archive' ? null : no('That card is no longer on your phone');
  switch (asked.do) {
    case 'archive':
      retireCard(card);
      return null;
    case 'group':
      store.setGroup(card.id, typeof asked.group === 'string' ? asked.group.slice(0, 60) : undefined);
      return null;
    case 'power':
      if (asked.on) activateCard(card);
      else deactivateCard(card);
      return null;
    case 'pin': {
      const refused = asked.on ? pinCard(card) : null;
      if (!asked.on) usePinnedStore.getState().unpinTarget({ kind: 'card', cardId: card.id });
      return refused ? no(refused) : null;
    }
    case 'restore':
      store.restoreArchive(card.id, asked.set);
      return null;
    default:
      return no('Update Leaf or LeafDesk');
  }
}
