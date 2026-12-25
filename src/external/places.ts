import { create } from 'zustand';

/**
 * Where you are in each external card: the pages you've opened, the last one showing. Only Leaf knows, and it tells the source with
 * every question, so the two can't disagree. Not saved: after a restart every card is at its start.
 */
export interface Place {
  trail: readonly string[];
  /** The full screen was opened to show a page: how long the trail was before, to go back to when it closes. */
  from: number | null;
  /** The card should take the whole screen, as soon as it's there to do it. */
  wantsFull: boolean;
}

const START: Place = { trail: [], from: null, wantsFull: false };
const LONGEST = 20;

const usePlaces = create<{ cards: Record<string, Place> }>()(() => ({ cards: {} }));

export const placeOf = (cardId: string): Place => usePlaces.getState().cards[cardId] ?? START;
export const usePlace = (cardId: string): Place => usePlaces((state) => state.cards[cardId]) ?? START;
export const pageOf = (place: Place): string | null => place.trail.at(-1) ?? null;

const set = (cardId: string, changes: Partial<Place>) => usePlaces.setState((state) => ({ cards: { ...state.cards, [cardId]: { ...placeOf(cardId), ...changes } } }));

/** `page` null: only the full screen. */
export function openPage(cardId: string, page: string | null, full: boolean): void {
  const { trail, from } = placeOf(cardId);
  const next = page === null || trail.at(-1) === page ? trail : trail.length < LONGEST ? [...trail, page] : trail.with(-1, page);
  set(cardId, { trail: next, from: full && from === null && next.length > trail.length ? trail.length : from, wantsFull: full });
}

/** One page back. False when it's already at the start. */
export function goBack(cardId: string): boolean {
  const { trail } = placeOf(cardId);
  if (trail.length === 0) return false;
  set(cardId, { trail: trail.slice(0, -1) });
  return true;
}

/** Where the source says to go after a tap. */
export function follow(cardId: string, go: string): void {
  if (go === 'back') goBack(cardId);
  else if (go === 'start') set(cardId, { trail: [] });
  else openPage(cardId, go, false);
}

export const tookFull = (cardId: string): void => set(cardId, { wantsFull: false });

/** Its full screen was closed: back to where it was opened from. */
export function closedFull(cardId: string): void {
  const { trail, from } = placeOf(cardId);
  set(cardId, { trail: from === null ? trail : trail.slice(0, from), from: null, wantsFull: false });
}

export const forgetPlace = (cardId: string): void =>
  usePlaces.setState((state) => {
    const { [cardId]: _gone, ...cards } = state.cards;
    return { cards };
  });
