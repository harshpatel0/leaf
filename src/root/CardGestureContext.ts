import { createContext, useContext } from 'react';
import type { LongPressGesture, PanGesture } from 'react-native-gesture-handler';

/**
 * The enclosing card's swipe gesture. Interactive parts of a widget (a chart
 * you drag along, a slider) call `.blocksExternalGesture(cardGesture)` so a
 * horizontal drag on them never opens the card's actions.
 */
export const CardGestureContext = createContext<PanGesture | null>(null);

export function useCardGesture(): PanGesture | null {
  return useContext(CardGestureContext);
}

/**
 * The enclosing card's hold (the long-press that opens its actions). A part of a widget with a hold of its own - a tab's
 * menu - calls `.blocksExternalGesture(cardHold)` so holding it doesn't also open the card's actions.
 */
export const CardHoldContext = createContext<LongPressGesture | null>(null);

export function useCardHold(): LongPressGesture | null {
  return useContext(CardHoldContext);
}
