import type { RootCard } from '@/data/rootStore';
import type { DeskCardQuestion, DeskSource } from '@/desk/format';
import type { RemoteCardData } from '@/external/store';

/**
 * How one type of card works on a computer. Give a type one of these in kinds.ts and LeafDesk draws it: from CardKit if it has a
 * `kit`, and with the card's own code if it doesn't. A type without one (new, or not Leaf's own) is still shown, as its title and summary, and none of its data is sent.
 */
export interface DeskCardKind {
  /**
   * It's drawn from CardKit XML, so the computer needs no code for it. For cards from outside Leaf (external.ts): Leaf's own send their data.
   */
  kit?: {
    /** Where it comes from; null while that isn't known. */
    source: (card: RootCard) => DeskSource | null;
    /** Sent as its data. */
    data: (card: RootCard) => RemoteCardData & { name?: unknown };
    /** What may be changed in its data from a computer. */
    editable: string[];
    /** Its source's answer, unread. Throws an AskError with words for a person. */
    answer: (card: RootCard, question: DeskCardQuestion) => Promise<string>;
    /** One of its source's pictures, in base64. */
    picture?: (card: RootCard, src: string) => Promise<string | null>;
  };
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
