import { createContext, useContext } from 'react';

/** How close to the end counts as nearly there. */
const NEAR_END = 900;

/** What a card can do with the full screen it's in: go back within itself first, load more near the end, keep its place. */
export function createFullPage() {
  let closing = () => {};
  let scroller: ((y: number) => void) | null = null;
  let y = 0;
  const backs: (() => boolean)[] = [];
  const ends = new Set<() => void>();
  return {
    close: () => closing(),
    y: () => y,
    scrollTo: (to: number) => scroller?.(to),
    /** `back` says whether it went back; when nothing did, the full screen closes. */
    onBack(back: () => boolean): () => void {
      backs.push(back);
      return () => void backs.splice(backs.indexOf(back), 1);
    },
    onNearEnd(reached: () => void): () => void {
      ends.add(reached);
      return () => void ends.delete(reached);
    },
    // For the full screen itself.
    closeWith: (close: () => void) => void (closing = close),
    scrollWith: (scroll: typeof scroller) => void (scroller = scroll),
    back: () => [...backs].reverse().some((back) => back()),
    scrolled(at: number, height: number, content: number) {
      y = at;
      if (content - at - height < NEAR_END) for (const reached of [...ends]) reached();
    },
  };
}

export type FullPage = ReturnType<typeof createFullPage>;
export const FullPageContext = createContext<FullPage | null>(null);
/** Null for a card in its place on Root. */
export const useFullPage = () => useContext(FullPageContext);
