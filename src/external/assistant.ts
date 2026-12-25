import { useRootStore } from '@/data/rootStore';
import { hostOf } from '@/external/address';
import { contextOf, refreshIfOld } from '@/external/answers';
import { askRun } from '@/external/ask';
import type { AssistantAction, AssistantReply } from '@/external/format';
import { matchPhrase } from '@/external/phrases';
import { remoteData, sourceOf, useRemoteStore } from '@/external/store';
import { newId } from '@/utils/newId';

/** Something said to Leaf Assistant that a remote card answers to. */
export interface RemoteAction {
  action: AssistantAction;
  host: string;
  /** Sends which phrase it was and what filled its blanks, never anything else that was said. */
  run: () => Promise<AssistantReply>;
}

/** What `question` asks a remote card on Root to do, if anything. Phrases are matched on the phone: nothing is sent until `run`. */
export function remoteActionFor(question: string): RemoteAction | null {
  if (!useRemoteStore.getState().enabled) return null;
  for (const card of useRootStore.getState().cards) {
    if (card.type !== 'remote' || card.deactivated || remoteData(card).assistant === false) continue;
    const { server, info, gap } = sourceOf(card);
    if (!server || !info?.assistant || gap) continue;
    for (const action of server.actions[info.kind] ?? []) {
      for (const phrase of action.phrases) {
        const inputs = matchPhrase(phrase, question);
        if (!inputs) continue;
        return {
          action,
          host: hostOf(server.url),
          run: async () => {
            const reply = await askRun(server.url, info.kind, contextOf(card, info), { id: `${newId()}${newId()}`, action: action.id, inputs });
            refreshIfOld(server);
            return reply;
          },
        };
      }
    }
  }
  return null;
}
