import { usePinnedStore } from '@/data/pinnedStore';
import { useRootStore, type RootCard } from '@/data/rootStore';
import { forgetAnswers } from '@/external/answers';
import { remoteData, useRemoteStore } from '@/external/store';

/** Deletes a remote card for good. (`retireCard` does the same through the registry, which the card's own file can't import.) */
export function retireRemote(card: RootCard): void {
  usePinnedStore.getState().unpinTarget({ kind: 'card', cardId: card.id });
  forgetAnswers(card.id);
  useRootStore.getState().removeCard(card.id);
}

/** Forgets a server, with every card it has on Root. */
export function removeRemoteServer(serverId: string): void {
  for (const card of useRootStore.getState().cards) {
    if (card.type === 'remote' && remoteData(card).server === serverId) retireRemote(card);
  }
  useRemoteStore.getState().removeServer(serverId);
}
