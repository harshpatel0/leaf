import { createContext, useContext } from 'react';
import type { PanGesture } from 'react-native-gesture-handler';
import type { SharedValue } from 'react-native-reanimated';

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
 * A flag the card's hold (the long-press that opens its actions) checks before it acts. A part of a widget with a hold of its
 * own - a tab's menu - sets it while a finger is on it, so holding the tab opens the tab's menu and never the card's actions.
 */
export const CardHoldGuardContext = createContext<SharedValue<boolean> | null>(null);

export function useCardHoldGuard(): SharedValue<boolean> | null {
  return useContext(CardHoldGuardContext);
}
