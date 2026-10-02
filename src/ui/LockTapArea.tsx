import { useMemo } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { Gesture, GestureDetector, type ComposedGesture, type GestureType } from 'react-native-gesture-handler';

import { useUiStore } from '@/data/uiStore';
import { lockScreen } from '@/native/apps';
import { haptics } from '@/utils/haptics';

/**
 * A blank stretch of a home page. With "Double tap to lock" on (Settings), a
 * double tap here locks the screen. Put it where nothing else is: the gaps
 * between and around cards and drawers, never on top of them.
 */
export function LockTapArea({ style, swipe }: { style?: StyleProp<ViewStyle>; swipe?: ComposedGesture | GestureType }) {
  const enabled = useUiStore((state) => state.doubleTapLock);
  const gesture = useMemo(() => {
    const tap = Gesture.Tap()
      .numberOfTaps(2)
      .maxDelay(280)
      .runOnJS(true)
      .onEnd((_event, success) => {
        if (!success) return;
        // No accessibility access yet (or an older phone): nothing to lock with.
        if (lockScreen()) haptics.tick();
      });
    // With the user's own gestures on it, their double tap already covers locking.
    if (swipe) return swipe;
    return enabled ? tap : null;
  }, [enabled, swipe]);

  if (!gesture) return <View style={style} />;
  return (
    <GestureDetector gesture={gesture}>
      <View style={style} collapsable={false} />
    </GestureDetector>
  );
}
