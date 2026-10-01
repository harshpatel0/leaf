import { useRootStore, type RootCard } from '@/data/rootStore';
import { stopCard } from '@/root/cardActivity';
import { WIDGETS } from '@/root/registry';

/**
 * Deletes a card - its pin, anything it hosts, the card itself - but keeps what it held (notes, lists,
 * what you've watched) set aside, inert, so adding the widget again brings it back. The card is gone,
 * so nothing of it runs, polls or notifies while it is. (Same first step as switching a card off.)
 */
export function retireCard(card: RootCard): void {
  const def = WIDGETS[card.type];
  stopCard(card);
  def?.onRemove?.(card);
  const keep = def?.archive ? def.archive(card.data) : card.data;
  useRootStore.getState().removeCard(card.id, keep);
}
