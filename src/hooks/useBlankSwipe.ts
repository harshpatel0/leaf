import { useEffect, useMemo, useRef } from 'react';
import { Gesture, type GestureType } from 'react-native-gesture-handler';

import { runGestureAction } from '@/data/gestureActions';
import { useGestureStore } from '@/data/gestureStore';
import { useUiStore } from '@/data/uiStore';
import { useTilesStore } from '@/data/tilesStore';
import { useDragStore } from '@/drag/dragStore';
import { haptics } from '@/utils/haptics';

/** A swipe held this long (without lifting) counts as "and hold". */
const HOLD_MS = 420;
/** A plain swipe has to travel at least this far. */
const MIN_SWIPE_DISTANCE = 40;

/**
 * The user's own taps and swipes (Settings → Gestures) for a blank spot of Tiles. Attach the result to a view with nothing
 * else on it: anything that handles touches itself (tiles, drawer names, cards, the pinned tray's handle) never
 * reaches this, so its own gesture always wins. One per blank view - a gesture can only sit on one view.
 */
export function useBlankSwipe(scroll: GestureType, togglePinned: () => void) {
  const toggleRef = useRef(togglePinned);
  useEffect(() => {
    toggleRef.current = togglePinned;
  }, [togglePinned]);

  return useMemo(() => {
    let direction: 'up' | 'down' | null = null;
    let held = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let peekSnapshot: string[] | null = null;

    const clearTimer = () => {
      if (timer) clearTimeout(timer);
      timer = null;
    };
    const endPeek = () => {
      if (!peekSnapshot) return;
      useTilesStore.getState().endPeekAllDrawers(peekSnapshot);
      peekSnapshot = null;
    };
    const run = (action: Parameters<typeof runGestureAction>[0]) => runGestureAction(action, () => toggleRef.current());

    const pan = Gesture.Pan()
      .runOnJS(true)
      .activeOffsetY([-15, 15])
      .failOffsetX([-20, 20])
      .simultaneousWithExternalGesture(scroll)
      .onStart(() => {
        direction = null;
        held = false;
      })
      .onUpdate((e) => {
        // Which way it's going isn't known at activation (translation reads 0): the first movement decides.
        if (direction || e.translationY === 0) return;
        direction = e.translationY < 0 ? 'up' : 'down';
        // A tile held or dragged: the page holds still.
        const dragState = useDragStore.getState();
        if (dragState.holding || dragState.drag) return;
        const hold = useGestureStore.getState().gestures[direction === 'up' ? 'swipeUpHold' : 'swipeDownHold'];
        if (hold === 'none') return;
        timer = setTimeout(() => {
          timer = null;
          held = true;
          if (hold === 'peekDrawers') {
            peekSnapshot = useTilesStore.getState().openDrawerIds;
            useTilesStore.getState().peekAllDrawers();
          } else {
            run(hold);
          }
          haptics.select();
        }, HOLD_MS);
      })
      .onEnd((e, success) => {
        clearTimer();
        if (held) {
          endPeek();
          return;
        }
        const dragState = useDragStore.getState();
        if (!success || !direction || dragState.holding || dragState.drag) return;
        const travelled = direction === 'up' ? -e.translationY : e.translationY;
        if (travelled < MIN_SWIPE_DISTANCE) return;
        run(useGestureStore.getState().gestures[direction === 'up' ? 'swipeUp' : 'swipeDown']);
      })
      .onFinalize(() => {
        clearTimer();
        endPeek();
      });

    // A single tap waits to see whether a second follows, so it's slower than a tap on anything else - fine on bare space.
    const double = Gesture.Tap()
      .numberOfTaps(2)
      .maxDelay(280)
      .runOnJS(true)
      .onEnd((_e, success) => {
        if (!success) return;
        const set = useGestureStore.getState().gestures.doubleTap;
        // The older "Double tap to lock" switch keeps working while this gesture is left on Nothing.
        const action = set === 'none' && useUiStore.getState().doubleTapLock ? 'lock' : set;
        run(action);
      });
    const single = Gesture.Tap()
      .runOnJS(true)
      .onEnd((_e, success) => {
        if (success) run(useGestureStore.getState().gestures.tap);
      });
    return Gesture.Simultaneous(pan, Gesture.Exclusive(double, single));
  }, [scroll]);
}
