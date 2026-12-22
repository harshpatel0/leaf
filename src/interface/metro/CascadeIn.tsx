import { useEffect, useState, type ReactNode } from 'react';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

const STEP_MS = 15;
const MAX_DELAY_MS = 300;
const MS = 220;

/** A tile arriving: fades and rises in, each a beat after the one before. Only transforms, so nothing's layout moves. */
export function CascadeIn({ index, children }: { index: number; children: ReactNode }) {
  const p = useSharedValue(0);
  /**
   * Arrived. The tile starts invisible, and if the animation is lost (Leaf sent to the
   * background mid-way, a busy cold start) it would stay that way - gone, its space still
   * held - so its end state never rests on it. The animated style says so itself: swapped
   * for a plain one, Reanimated goes on re-applying the last frame it drew over the top.
   */
  const [rested, setRested] = useState(false);
  useEffect(() => {
    const delay = Math.min(MAX_DELAY_MS, index * STEP_MS);
    p.value = withDelay(delay, withTiming(1, { duration: MS, easing: Easing.out(Easing.cubic) }));
    const timer = setTimeout(() => setRested(true), delay + MS + 60);
    return () => clearTimeout(timer);
    // Once, on mount - a reorder (new index) shouldn't replay it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p]);
  const style = useAnimatedStyle(() => {
    const at = rested ? 1 : p.value;
    return { opacity: at, transform: [{ translateY: (1 - at) * 10 }, { scale: 0.94 + at * 0.06 }] };
  }, [rested]);
  return <Animated.View style={style}>{children}</Animated.View>;
}
