import { usePinnedStore } from '@/data/pinnedStore';
import { useRootStore, type RootCard } from '@/data/rootStore';
import { useUiStore } from '@/data/uiStore';
import { deskDid } from '@/desk/activity';
import { arrange } from '@/desk/cards/arrange';
import { applyAct, applyEdit, type Refusal } from '@/desk/cards/edit';
import { kindOf, watchExtras } from '@/desk/cards/kinds';
import { markOf } from '@/desk/cards/mark';
import { LOOK_ONLY, type DeskFeature, type Send } from '@/desk/feature';
import type { DeskCard, DeskPins, ToDesk } from '@/desk/format';
import { cardTitle, WIDGETS } from '@/root/registry';

/** Words about a card. It may be of a type this Leaf doesn't know, or hold odd data from long ago. */
function words(make: () => string, otherwise: string): string {
  try {
    return make() || otherwise;
  } catch {
    return otherwise;
  }
}

function forDesk(card: RootCard, extra: unknown): DeskCard {
  const kind = kindOf(card.type);
  const made: DeskCard = {
    ...card,
    data: kind?.kit ? { ...kind.kit.data(card) } : kind ? card.data : {},
    extra,
    by: kind?.kit ? 'kit' : kind ? 'data' : 'words',
    title: words(() => cardTitle(card), 'Card'),
    summary: words(() => WIDGETS[card.type].summary(card), ''),
  };
  return { ...made, mark: markOf(made) };
}

const shownCards = (): RootCard[] => {
  const { cards: all, disabledWidgets } = useRootStore.getState();
  return all.filter((card) => !disabledWidgets.includes(card.type));
};
const extraOf = (card: RootCard): unknown => kindOf(card.type)?.extra?.read(card);

/** Before it's packed. Cards go in messages of about this much, so over Bluetooth others get a turn, and those that made it are kept if it drops. */
const AT_ONCE = 30_000;

/** Those a computer asked for, a few at a time. */
function sendWanted(wanted: Set<string>, send: Send) {
  const now = shownCards();
  const rest = { order: now.map(({ id }) => id), off: useRootStore.getState().disabledWidgets, pins: pinsNow() };
  let some: DeskCard[] = [];
  let size = 0;
  const go = () => some.length === 0 || send({ t: 'cards', ...rest, changed: some });
  for (const card of now) {
    if (!wanted.has(card.id)) continue;
    const next = forDesk(card, extraOf(card));
    const more = JSON.stringify(next).length;
    if (size + more > AT_ONCE) {
      if (!go()) return;
      [some, size] = [[], 0];
    }
    some.push(next);
    size += more;
  }
  go();
}

const pinsNow = (): DeskPins => ({ cards: usePinnedStore.getState().items.flatMap((item) => (item.kind === 'card' ? [item.cardId] : [])), onlyThere: !useUiStore.getState().showPinnedInRoot });

/** The cards on Root, and which are pinned to Tiles. */
export const cards: DeskFeature = {
  watch: (changed) => {
    const stops = [
      useRootStore.subscribe((state, before) => {
        if (state.cards !== before.cards || state.disabledWidgets !== before.disabledWidgets) changed();
      }),
      usePinnedStore.subscribe((state, before) => {
        if (state.items !== before.items) changed();
      }),
      useUiStore.subscribe((state, before) => {
        if (state.showPinnedInRoot !== before.showPinnedInRoot) changed();
      }),
      watchExtras(changed),
    ];
    return () => stops.forEach((stop) => stop());
  },
  join: (send) => {
    /** Each card as it was when the computer last heard of it. */
    let told = new Map<string, { card: RootCard; extra: unknown; mark: string }>();
    /** All but the cards themselves. Null until the first list, so an empty one is sent too. */
    let toldRest: string | null = null;
    return () => {
      const now: typeof told = new Map();
      const changed: DeskCard[] = [];
      for (const card of shownCards()) {
        const extra = extraOf(card);
        const before = told.get(card.id);
        if (before?.card === card && before.extra === extra) {
          now.set(card.id, before);
          continue;
        }
        const made = forDesk(card, extra);
        now.set(card.id, { card, extra, mark: made.mark! });
        if (made.mark !== before?.mark) changed.push(made);
      }
      const off = useRootStore.getState().disabledWidgets;
      const order = [...now.keys()];
      const pins = pinsNow();
      const rest = JSON.stringify([order, off, pins]);
      if (changed.length > 0 || toldRest !== rest) {
        // It may well have most of them from last time, so it only hears which there are, and asks.
        const first = toldRest === null;
        const marks = first ? Object.fromEntries([...now].map(([id, { mark }]) => [id, mark])) : undefined;
        if (!send({ t: 'cards', order, changed: first ? [] : changed, off, pins, marks })) return;
      }
      told = now;
      toldRest = rest;
    };
  },
  hear: {
    want: ({ cards: ids }, { send }) => {
      if (Array.isArray(ids)) sendWanted(new Set(ids), send);
    },
  },
};

const result = (id: string, refusal: Refusal | null): ToDesk => (refusal ? { t: 'result', id, ok: false, ...refusal } : { t: 'result', id, ok: true });

/** For saying what a computer did. */
function nameOf(id: string): string {
  const card = useRootStore.getState().cards.find((c) => c.id === id);
  return card ? words(() => cardTitle(card), 'a card') : 'a card';
}

const refused: Refusal = { clash: false, message: LOOK_ONLY };

/** Changing them. Apart from `cards`, since not every computer may. */
export const cardEdits: DeskFeature = {
  permission: 'edit',
  hear: {
    edit: (edit, { id, send, flush }) => {
      const refusal = applyEdit(edit);
      if (!refusal) deskDid(id, `Changed ${nameOf(edit.card)}`);
      // The card first, so by the time it hears how it went, the computer has the phone's version.
      flush();
      send(result(edit.id, refusal));
    },
    arrange: (asked, { id, send, flush }) => {
      const outcome = arrange(asked);
      if (!outcome || Array.isArray(outcome)) deskDid(id, asked.do === 'add' ? `Added ${nameOf(asked.card)}` : 'Changed your cards');
      flush();
      send(Array.isArray(outcome) ? { t: 'result', id: asked.id, ok: true, sets: outcome } : result(asked.id, outcome));
    },
    act: async (asked, { id, send, flush }) => {
      const refusal = await applyAct(asked);
      if (!refusal) deskDid(id, `Used ${nameOf(asked.card)}`);
      flush();
      send(result(asked.id, refusal));
    },
  },
  refuse: {
    edit: ({ id }, { send }) => send(result(id, refused)),
    arrange: ({ id }, { send }) => send(result(id, refused)),
    act: ({ id }, { send }) => send(result(id, refused)),
  },
};
