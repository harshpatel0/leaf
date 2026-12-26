import { usePinnedStore } from '@/data/pinnedStore';
import { useRootStore, type RootCard } from '@/data/rootStore';
import { useUiStore } from '@/data/uiStore';
import { deskDid } from '@/desk/activity';
import { arrange } from '@/desk/cards/arrange';
import { applyAct, applyEdit, type Refusal } from '@/desk/cards/edit';
import { kindOf, watchExtras } from '@/desk/cards/kinds';
import { LOOK_ONLY, type DeskFeature } from '@/desk/feature';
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
  return {
    ...card,
    data: kind?.kit ? { ...kind.kit.data(card) } : kind ? card.data : {},
    extra,
    by: kind?.kit ? 'kit' : kind ? 'data' : 'words',
    title: words(() => cardTitle(card), 'Card'),
    summary: words(() => WIDGETS[card.type].summary(card), ''),
  };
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
    /** Each card as it was when it was sent. */
    let told = new Map<string, { card: RootCard; extra: unknown }>();
    /** All but the cards themselves. Null until the first list, so an empty one is sent too. */
    let toldRest: string | null = null;
    return () => {
      const { cards: all, disabledWidgets } = useRootStore.getState();
      const now = new Map(
        all.filter((card) => !disabledWidgets.includes(card.type)).map((card) => [card.id, { card, extra: kindOf(card.type)?.extra?.read(card) }]),
      );
      const changed = [...now].filter(([id, { card, extra }]) => told.get(id)?.card !== card || told.get(id)?.extra !== extra);
      const order = [...now.keys()];
      const pins = pinsNow();
      const rest = JSON.stringify([order, disabledWidgets, pins]);
      if (changed.length === 0 && toldRest === rest) return;
      if (!send({ t: 'cards', order, changed: changed.map(([, { card, extra }]) => forDesk(card, extra)), off: disabledWidgets, pins })) return;
      told = now;
      toldRest = rest;
    };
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
