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
 * When a part of a widget with a hold of its own (a tab's menu) last claimed a touch, as a Date.now() stamp. The card's hold
 * (the long-press that opens its actions) acts only if nothing claimed the touch in the last CARD_HOLD_CLAIM_MS, so holding a
 * tab always opens the tab's menu and the card's actions open only from empty space.
 */
export const CardHoldGuardContext = createContext<SharedValue<number> | null>(null);

export function useCardHoldGuard(): SharedValue<number> | null {
  return useContext(CardHoldGuardContext);
}

/** How long a claim stands: longer than the card's hold, so a claim made as the finger lands is still there when the hold fires. */
export const CARD_HOLD_CLAIM_MS = 1200;
