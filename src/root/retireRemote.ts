import { usePinnedStore } from '@/data/pinnedStore';
import { useRootStore, type RootCard } from '@/data/rootStore';
import { forgetAnswers } from '@/external/answers';
import { deleteKey } from '@/external/keys';
import { discardPack } from '@/external/packs';
import { isExternal, remoteData, useRemoteStore } from '@/external/store';

/** Deletes an external card for good. (`retireCard` does the same through the registry, which the card's own file can't import.) */
export function retireRemote(card: RootCard): void {
  usePinnedStore.getState().unpinTarget({ kind: 'card', cardId: card.id });
  forgetAnswers(card.id);
  useRootStore.getState().removeCard(card.id);
}

/** Forgets a server, an app or a card pack, with every card it has on Root. */
export function removeRemoteServer(serverId: string): void {
  for (const card of useRootStore.getState().cards) {
    if (isExternal(card) && remoteData(card).server === serverId) retireRemote(card);
  }
  void deleteKey(serverId);
  const pack = useRemoteStore.getState().servers.find((server) => server.id === serverId)?.pack;
  if (pack) discardPack(pack.folder);
  useRemoteStore.getState().removeServer(serverId);
}
