import { useEffect, useMemo, useRef } from 'react';
import { Gesture } from 'react-native-gesture-handler';

import { runGestureAction } from '@/data/gestureActions';
import { useGestureStore } from '@/data/gestureStore';
import { useUiStore } from '@/data/uiStore';

/**
 * The user's own tap and double tap (Settings → Gestures) for a blank view of Tiles. Attach the result to a view with
 * nothing else on it (a tap there reaches nothing else). One per blank view - a gesture can only sit on one view.
 */
export function useBlankTaps(togglePinned: () => void) {
  const toggleRef = useRef(togglePinned);
  useEffect(() => {
    toggleRef.current = togglePinned;
  }, [togglePinned]);

  return useMemo(() => {
    const run = (action: Parameters<typeof runGestureAction>[0]) => runGestureAction(action, () => toggleRef.current());
    const double = Gesture.Tap()
      .numberOfTaps(2)
      .maxDelay(280)
      .runOnJS(true)
      .onEnd((_e, success) => {
        if (!success) return;
        const set = useGestureStore.getState().gestures.doubleTap;
        // The older "Double tap to lock" switch keeps working while this gesture is left on Nothing.
        run(set === 'none' && useUiStore.getState().doubleTapLock ? 'lock' : set);
      });
    // A single tap waits to see whether a second follows, so it's slower than a tap on anything else - fine on bare space.
    const single = Gesture.Tap()
      .runOnJS(true)
      .onEnd((_e, success) => {
        if (success) run(useGestureStore.getState().gestures.tap);
      });
    return Gesture.Exclusive(double, single);
  }, []);
}
