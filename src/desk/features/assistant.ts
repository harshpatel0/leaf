import { ask, type Act, type Reply } from '@/assistant/answer';
import { useAssistantStore } from '@/assistant/store';
import { pickSuggestions } from '@/assistant/suggestions';
import { useRootStore } from '@/data/rootStore';
import { deskDid } from '@/desk/activity';
import { answering, LOOK_ONLY, type DeskFeature } from '@/desk/feature';
import type { DeskOffer, DeskReply } from '@/desk/format';
import { AskError } from '@/external/question';

/** What it lately offered to do, by the id a computer has for it. Used once. */
const offers = new Map<string, Act>();
const MOST = 60;
let made = 0;

function offer(act: Act): DeskOffer {
  const id = `offer-${++made}`;
  offers.set(id, act);
  for (const old of offers.keys()) {
    if (offers.size <= MOST) break;
    offers.delete(old);
  }
  return { id, label: act.label };
}

const words = (say: string, lines: string[] = [], acts: (Act | null | undefined)[] = []): DeskReply => ({
  say,
  lines,
  source: null,
  card: null,
  cardLabel: null,
  go: false,
  offers: acts.flatMap((act) => (act ? [offer(act)] : [])),
  also: [],
});

function forDesk(reply: Reply): DeskReply {
  // Going to the card itself would turn the phone's own pages.
  const card = reply.jump && reply.type ? useRootStore.getState().cards.find((c) => c.type === reply.type)?.id : undefined;
  return {
    ...words(reply.say, reply.lines, [reply.act]),
    source: reply.source,
    card: card ?? null,
    cardLabel: card ? reply.jumpLabel : null,
    go: !!card && reply.autoJump,
    also: reply.also.map(forDesk),
  };
}

async function run(act: Act): Promise<DeskReply> {
  // The card it brings up, if any: the computer goes to its own copy of it.
  let shown: string | null = null;
  useRootStore.getState().setFocusCard(null);
  const stop = useRootStore.subscribe(({ focusCardId }) => {
    if (focusCardId) shown = focusCardId;
  });
  try {
    const found = await act.run();
    if (!found && shown) return { ...words(act.doneSay), card: shown, cardLabel: 'Go to the card', go: true };
    return words(found?.say ?? act.doneSay, found?.lines, [found?.then, ...(found?.more ?? [])]);
  } catch {
    return words('That didn’t work - try opening the card.');
  } finally {
    stop();
  }
}

/** Leaf Assistant, asked from a computer. It answers here, where your cards and its own small model are. */
export const assistant: DeskFeature = {
  hear: {
    ask: answering({
      assistant: () => ({ on: useAssistantStore.getState().enabled, try: pickSuggestions(6, Math.random()) }),
      say: ({ question, now, keepLook }, { id: computer, may }) => {
        if (!useAssistantStore.getState().enabled) throw new AskError('Leaf Assistant is off on your phone');
        if (typeof question !== 'string') throw new AskError('Update Leaf or LeafDesk');
        const reply = ask(question.slice(0, 500));
        if (now) deskDid(computer, 'Asked Leaf Assistant');
        if (!reply) return null;
        if (keepLook && reply.intent === 'theme') return words('Change the theme on your phone. This one follows it.');
        return now && reply.act?.auto && may.includes('edit') ? run(reply.act) : forDesk(reply);
      },
      accept: ({ offer: id }, { may }) => {
        if (!may.includes('edit')) throw new AskError(LOOK_ONLY);
        const act = offers.get(id);
        offers.delete(id);
        if (!act) throw new AskError('Ask that again');
        return run(act);
      },
    }),
  },
};
