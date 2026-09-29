import { createContext, useContext } from 'react';
import type { PanGesture } from 'react-native-gesture-handler';

/**
 * The enclosing card's swipe gesture. Interactive parts of a widget (a chart
 * you drag along, a slider) call `.blocksExternalGesture(cardGesture)` so a
 * horizontal drag on them never opens the card's actions.
 */
export const CardGestureContext = createContext<PanGesture | null>(null);

export function useCardGesture(): PanGesture | null {
  return useContext(CardGestureContext);
}
