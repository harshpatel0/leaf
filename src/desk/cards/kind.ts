import type { RootCard } from '@/data/rootStore';

/**
 * How one type of card works on a computer. Give a type one of these in kinds.ts and LeafDesk draws it with the card's own
 * code. A type without one (new, or not Leaf's own) is still shown, as its title and summary, and none of its data is sent.
 */
export interface DeskCardKind {
  /**
   * What the card draws from besides its `data`, if anything: an answer kept elsewhere, say. It's sent with the card, and
   * is `useCardExtra(id)` on the computer. `read` must give the same object until it changes.
   */
  extra?: {
    read: (card: RootCard) => unknown;
    watch: (changed: () => void) => () => void;
  };
  /** Last say over a change from a computer, before it's saved: anything on the phone that goes with it is done here. */
  editing?: (card: RootCard, patch: Record<string, unknown>) => Record<string, unknown>;
  /** Something done on the card that isn't a change to its data: a tap its source has to hear about, say. Throw an Error with words for a person if it can't be. */
  act?: (card: RootCard, action: string, value: unknown) => Promise<void> | void;
}
