import { createContext, useContext } from 'react';
import type { PanGesture } from 'react-native-gesture-handler';

/**
 * The pager's own pan gesture, exposed so page content (e.g. tile drag-and-drop)
 * can compose `.simultaneousWithExternalGesture(pagerPanGesture)` and avoid
 * fighting the outer swipe.
 */
export const PagerGestureContext = createContext<PanGesture | null>(null);

export function usePagerGesture(): PanGesture | null {
  return useContext(PagerGestureContext);
}
