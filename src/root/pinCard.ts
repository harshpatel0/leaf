import { usePinnedStore } from '@/data/pinnedStore';
import type { RootCard } from '@/data/rootStore';
import { activateCard } from '@/root/cardActivity';
import { isNavigating } from '@/root/widgets/gps/nav/navStore';

/** Pins a card to Tiles. Gives why not, if it can't be. */
export function pinCard(card: RootCard): string | null {
  // A drive being guided stays on Root: the GPS card can't be pinned until it ends.
  if (card.type === 'gps' && isNavigating()) return 'Can’t pin the GPS card while it’s navigating';
  // Pinning a switched-off card turns it on first (a pin of an off card would draw nothing).
  if (card.deactivated) activateCard(card);
  usePinnedStore.getState().pin({ kind: 'card', cardId: card.id });
  return null;
}
