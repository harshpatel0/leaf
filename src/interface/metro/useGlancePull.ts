import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useWindowDimensions } from 'react-native';
import { Gesture } from 'react-native-gesture-handler';
import { withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BOTTOM_BAR_SPACE } from '@/consts/layout';
import { homeScroll } from '@/data/homeMotion';
import { messagesVeil, useMessagesStore } from '@/data/messagesStore';
import { useDragStore } from '@/drag/dragStore';
import { useOnResume } from '@/hooks/usePageResume';
import { haptics } from '@/utils/haptics';

/** Pulled this far (px), letting go opens At a Glance; less and it slides back up. As on Ratio's Tiles. */
const COMMIT_PX = 110;
const FLICK = 700;

/** Swipe down from the top of the page: At a Glance follows the finger down. */
export function useGlancePull() {
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const armed = useRef(false);
  const pulling = useRef(false);
  /** The bottom bar's own touches (hold for the Leaf menu) aren't pulls. */
  const barTop = useRef(Infinity);
  useEffect(() => {
    barTop.current = height - insets.bottom - BOTTOM_BAR_SPACE;
  }, [height, insets.bottom]);

  const cancel = useCallback(() => {
    if (!pulling.current) return;
    pulling.current = false;
    messagesVeil.progress.value = withTiming(0, { duration: 200 });
    // Kept while it slides away - unless another pull has started meanwhile.
    setTimeout(() => {
      if (!pulling.current) useMessagesStore.getState().setPulling(false);
    }, 220);
  }, []);
  // A pull cut off by leaving Leaf never gets its release.
  useOnResume(() => {
    armed.current = false;
    pulling.current = false;
  });

  return useMemo(() => {
    const native = Gesture.Native();
    const pan = Gesture.Pan()
      .runOnJS(true)
      .activeOffsetY(15)
      .failOffsetY(-15)
      .failOffsetX([-20, 20])
      .simultaneousWithExternalGesture(native)
      .onStart((e) => {
        const { holding, drag } = useDragStore.getState();
        armed.current = !holding && !drag && homeScroll.value <= 1 && e.absoluteY < barTop.current;
      })
      .onUpdate((e) => {
        if (!armed.current || e.translationY <= 0) return;
        // Also when the store lost the flag (coming back to Leaf clears it): the pane needs it to draw.
        if (!pulling.current || !useMessagesStore.getState().pulling) {
          pulling.current = true;
          useMessagesStore.getState().setPulling(true);
        }
        messagesVeil.drag.value = 0;
        messagesVeil.progress.value = Math.min(1, e.translationY / height);
      })
      .onEnd((e) => {
        if (!pulling.current) return;
        if (e.translationY <= COMMIT_PX && e.velocityY <= FLICK) return cancel();
        haptics.grow();
        pulling.current = false;
        useMessagesStore.getState().setOpen(true);
        useMessagesStore.getState().setPulling(false);
      })
      .onFinalize((_e, success) => {
        armed.current = false;
        if (!success) cancel();
      });
    return { native, pan };
  }, [cancel, height]);
}
