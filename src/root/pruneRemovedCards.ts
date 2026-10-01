import { SERVICES, useConnectionsStore } from '@/data/connectionsStore';
import { LIVE_CARD_ID, usePinnedStore } from '@/data/pinnedStore';
import { useRootStore } from '@/data/rootStore';
import { WIDGETS } from '@/root/registry';

/**
 * When a widget is taken out of Leaf, what was saved for it must not linger: a saved card of a
 * type this build doesn't know would crash everything that looks its widget up (the feed, the
 * pinned strip, search). So at start - before anything is drawn - this clears the leftovers:
 *   - cards of a widget that no longer exists (and their pins)
 *   - "switched off" entries, and kept data of deleted cards, for widgets that no longer exist
 *   - pins that point at a card that's gone
 *   - saved keys for a service that no longer exists
 * It runs on every start, so a backup restored from an older Leaf is cleaned the same way.
 * Nothing else is touched: cards of widgets that still exist keep their data.
 */
export function pruneRemovedCards(): void {
  const known = (type: string) => type in WIDGETS;
  const pins = usePinnedStore.getState();
  const root = useRootStore.getState();

  const gone = root.cards.filter((card) => !known(card.type));
  for (const card of gone) pins.unpinTarget({ kind: 'card', cardId: card.id });
  const staleSwitches = root.disabledWidgets.filter((type) => !known(type));
  const staleArchives = Object.keys(root.archived ?? {}).filter((type) => !known(type));
  if (gone.length > 0 || staleSwitches.length > 0 || staleArchives.length > 0) {
    useRootStore.setState((state) => ({
      cards: state.cards.filter((card) => known(card.type)),
      disabledWidgets: state.disabledWidgets.filter(known),
      archived: Object.fromEntries(Object.entries(state.archived ?? {}).filter(([type]) => known(type))),
    }));
  }

  // A pin whose card is gone (removed some other way) would draw nothing but still take a slot.
  const alive = new Set(useRootStore.getState().cards.map((card) => card.id));
  for (const item of usePinnedStore.getState().items) {
    if (item.kind === 'card' && item.cardId !== LIVE_CARD_ID && !alive.has(item.cardId)) {
      usePinnedStore.getState().unpinTarget({ kind: 'card', cardId: item.cardId });
    }
  }

  const services = new Set<string>(SERVICES.map((service) => service.id));
  const keys = useConnectionsStore.getState().keys;
  const staleKeys = Object.keys(keys).filter((id) => !services.has(id));
  if (staleKeys.length > 0) {
    useConnectionsStore.setState({ keys: Object.fromEntries(Object.entries(keys).filter(([id]) => services.has(id))) });
  }
}
