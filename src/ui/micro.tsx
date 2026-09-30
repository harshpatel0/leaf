import { Pin } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';

/** Small one-shot animations shared around the app. Each plays on a trigger, then rests. */

/** Tiles in an opening drawer arrive one after another, this far apart. */
const CASCADE_STEP_MS = 15;
const CASCADE_MAX_DELAY_MS = 300;

/*
 * These use plain animated styles (opacity / transform), never Reanimated
 * layout animations: `entering` animations inside the drawer sections (which
 * slide with a layout transition) left sections stuck in the wrong place.
 * Transforms can't move layout, so nothing overlaps.
 */

/** Wraps the `index`th tile of an opening drawer: it rises and fades in, staggered. */
export function CascadeIn({ index, children }: { index: number; children: React.ReactNode }) {
  const p = useSharedValue(0);
  /**
   * Arrived: a plain style from here on. The tile starts invisible, and if the
   * animation is lost (Leaf sent to the background mid-way) it would stay that
   * way - gone, its space still held - so its end state never rests on it.
   */
  const [rested, setRested] = useState(false);
  useEffect(() => {
    const delay = Math.min(CASCADE_MAX_DELAY_MS, index * CASCADE_STEP_MS);
    p.value = withDelay(delay, withTiming(1, { duration: CASCADE_MS, easing: Easing.out(Easing.cubic) }));
    const timer = setTimeout(() => setRested(true), delay + CASCADE_MS + 60);
    return () => clearTimeout(timer);
    // Once, on mount - a reorder (new index) shouldn't replay it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p]);
  const style = useAnimatedStyle(() => ({
    opacity: p.value,
    transform: [{ translateY: (1 - p.value) * 10 }, { scale: 0.94 + p.value * 0.06 }],
  }));
  return <Animated.View style={rested ? styles.rested : style}>{children}</Animated.View>;
}

const CASCADE_MS = 220;

/** Grows in from nothing along its width when it mounts (the notification dash). */
export function GrowInX({ style }: { style: StyleProp<ViewStyle> }) {
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = withTiming(1, { duration: 260, easing: Easing.out(Easing.back(2)) });
  }, [p]);
  const animated = useAnimatedStyle(() => ({ opacity: Math.min(1, p.value * 2), transform: [{ scaleX: p.value }] }));
  return <Animated.View style={[style, animated]} />;
}

/** One quick side-to-side shake each time `run` goes up (the bin asking "again?"). */
export function Shake({ run, children }: { run: number; children: React.ReactNode }) {
  const x = useSharedValue(0);
  useEffect(() => {
    if (run === 0) return;
    const t = (to: number) => withTiming(to, { duration: 45 });
    x.value = withSequence(t(-4), t(4), t(-3), t(3), t(0));
  }, [run, x]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  return <Animated.View style={style}>{children}</Animated.View>;
}

/**
 * A pinned card's ghost: a little "📌 Title" pill that flies off to the right - 
 * toward Tiles, where it's now pinned - shrinking and fading as it goes.
 */
export function PinGhost({ title, onDone }: { title: string; onDone: () => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const { width } = useWindowDimensions();
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = withTiming(1, { duration: 520, easing: Easing.in(Easing.cubic) }, (finished) => {
      if (finished) runOnJS(onDone)();
    });
  }, [p, onDone]);
  const style = useAnimatedStyle(() => ({
    opacity: p.value < 0.15 ? p.value / 0.15 : 1 - Math.max(0, (p.value - 0.6) / 0.4),
    transform: [{ translateX: p.value * width * 0.8 }, { translateY: -p.value * 40 }, { scale: 1 - p.value * 0.45 }],
  }));
  return (
    <Animated.View pointerEvents="none" style={[styles.ghostWrap, style]}>
      <View style={[styles.ghost, { backgroundColor: colors.accent }]}>
        <Pin size={14} color={colors.accentInk} />
        <Text style={[styles.ghostLabel, { color: colors.accentInk, fontFamily: fonts.semibold }]} numberOfLines={1}>
          {title}
        </Text>
      </View>
    </Animated.View>
  );
}

/**
 * One accent pulse along a card's bottom edge each time `at` changes (a timer
 * hitting 0:00). Place it inside the card; it reaches the card's edges.
 */
export function EdgePulse({ at, inset }: { at: number | null | undefined; inset: { x: number; bottom: number } }) {
  const colors = useColors();
  const o = useSharedValue(0);
  useEffect(() => {
    if (!at || Date.now() - at > 3000) return;
    o.value = withSequence(withTiming(1, { duration: 160 }), withTiming(0.35, { duration: 260 }), withTiming(1, { duration: 200 }), withTiming(0, { duration: 700 }));
  }, [at, o]);
  const style = useAnimatedStyle(() => ({ opacity: o.value }));
  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.edge, { left: -inset.x, right: -inset.x, bottom: -inset.bottom, backgroundColor: colors.accent }, style]}
    />
  );
}

const styles = StyleSheet.create({
  rested: {
    opacity: 1,
    transform: [{ translateY: 0 }, { scale: 1 }],
  },
  ghostWrap: {
    position: 'absolute',
    left: 24,
    top: '40%',
  },
  ghost: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 30,
    paddingHorizontal: 12,
    borderRadius: 15,
    maxWidth: 220,
  },
  ghostLabel: {
    fontSize: 13,
  },
  edge: {
    position: 'absolute',
    height: 4,
  },
});
