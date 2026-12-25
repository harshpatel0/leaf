import { useRootStore, type RootCard } from '@/data/rootStore';
import { kindOf } from '@/desk/cards/kinds';
import type { DeskFeature } from '@/desk/feature';
import type { DeskCardQuestion, DeskSource, ToDesk } from '@/desk/format';
import { AskError } from '@/external/ask';
import { LIMITS } from '@/external/format';
import { useRemoteStore } from '@/external/store';

const onRoot = (): RootCard[] => {
  const { cards, disabledWidgets } = useRootStore.getState();
  return cards.filter((card) => !disabledWidgets.includes(card.type));
};

function sources(): DeskSource[] {
  const all = new Map<string, DeskSource>();
  for (const card of onRoot()) {
    const source = kindOf(card.type)?.kit?.source(card);
    if (source) all.set(source.id, source);
  }
  return [...all.values()];
}

const isText = (value: unknown): value is string => typeof value === 'string' && value.length <= LIMITS.text;
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** A question with nothing in it but what it should have. Null: this Leaf doesn't know it. */
function readQuestion(q: DeskCardQuestion): DeskCardQuestion | null {
  if (!isRecord(q) || !isRecord(q.settings)) return null;
  const about = { settings: q.settings, state: typeof q.state === 'string' ? q.state.slice(0, LIMITS.state) : null };
  switch (q.ask) {
    case 'render':
      return { ask: 'render', ...about };
    case 'page':
      return isText(q.page) ? { ask: 'page', page: q.page, ...about } : null;
    case 'more':
      return isText(q.list) && isText(q.from) && (q.page === null || isText(q.page)) ? { ask: 'more', page: q.page, list: q.list, from: q.from, ...about } : null;
    case 'options':
      return isText(q.key) && isText(q.query) ? { ask: 'options', key: q.key, query: q.query, ...about } : null;
    case 'event': {
      if (!isRecord(q.event)) return null;
      const { id, action, value, inputs } = q.event;
      if (!isText(id) || !isText(action) || !isRecord(inputs) || !Object.values(inputs).every(isText)) return null;
      return { ask: 'event', event: { id, action, value: isText(value) || typeof value === 'number' || typeof value === 'boolean' ? value : null, inputs }, ...(isText(q.page) ? { page: q.page } : null), ...about };
    }
    default:
      return null;
  }
}

function kitOf(id: string) {
  const card = onRoot().find((c) => c.id === id);
  const kit = card && kindOf(card.type)?.kit;
  if (!card || !kit) throw new AskError('That card is no longer on your phone.');
  if (card.deactivated) throw new AskError('That card is switched off on your phone.');
  return { card, kit };
}

async function reply(id: string, answer: () => Promise<unknown>): Promise<ToDesk> {
  try {
    return { t: 'reply', id, ok: true, value: await answer() };
  } catch (e) {
    return { t: 'reply', id, ok: false, ...(e instanceof AskError ? { message: e.message, waitMs: e.waitMs || undefined } : { message: 'Your phone couldn’t do that.' }) };
  }
}

/** Where cards drawn from CardKit come from, and asking there for a computer that can't by itself. */
export const cardSources: DeskFeature = {
  watch: (changed) => {
    const stops = [useRootStore.subscribe((now, before) => now.cards !== before.cards && changed()), useRemoteStore.subscribe(changed)];
    return () => stops.forEach((stop) => stop());
  },
  join: (send) => {
    let told = '';
    return () => {
      const message: ToDesk = { t: 'sources', list: sources(), allowHttp: useRemoteStore.getState().allowHttp };
      const now = JSON.stringify(message);
      if (now !== told && send(message)) told = now;
    };
  },
  hear: {
    ask: async (asked, { send, may, flush }) => {
      if (asked.what === 'card') {
        const said = await reply(asked.id, async () => {
          const { card, kit } = kitOf(asked.card);
          const question = readQuestion(asked.question);
          if (!question) throw new AskError('Update Leaf or LeafDesk to use this card here.');
          if (question.ask === 'event' && !may.includes('edit')) throw new AskError('This computer can only look. You can change that in Leaf’s settings.');
          return kit.answer(card, question);
        });
        // A tap may have changed the card: that first, as with an edit.
        flush();
        send(said);
      } else if (asked.what === 'cardPicture') {
        send(
          await reply(asked.id, async () => {
            const { card, kit } = kitOf(asked.card);
            const picture = isText(asked.src) ? await kit.picture?.(card, asked.src) : null;
            if (!picture) throw new AskError('That picture can’t be had.');
            return picture;
          }),
        );
      }
    },
  },
};
