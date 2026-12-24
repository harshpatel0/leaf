import { Pin } from 'lucide-react-native';
import { useEffect, useRef } from 'react';
import { StyleSheet, Text, useWindowDimensions, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';

/** Small one-shot animations shared around the app. Each plays on a trigger, then rests. */

/*
 * These use plain animated styles (opacity / transform), never Reanimated
 * layout animations: `entering` animations inside the drawer sections (which
 * slide with a layout transition) left sections stuck in the wrong place.
 * Transforms can't move layout, so nothing overlaps.
 */

/** Grows in from nothing along its width when it mounts (the notification dash). */
export function GrowInX({ style }: { style: StyleProp<ViewStyle> }) {
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = withTiming(1, { duration: 260, easing: Easing.out(Easing.back(2)) });
  }, [p]);
  const animated = useAnimatedStyle(() => ({ opacity: Math.min(1, p.value * 2), transform: [{ scaleX: p.value }] }));
  return <Animated.View style={[style, animated]} />;
}

/** Springs in when `on` turns true and shrinks away when it turns false (a tick, a radio's dot). Still when it mounts. */
export function ScaleIn({ on, children }: { on: boolean; children: React.ReactNode }) {
  const p = useSharedValue(on ? 1 : 0);
  useEffect(() => {
    p.value = on ? withSpring(1, { damping: 10, stiffness: 340, mass: 0.6 }) : withTiming(0, { duration: 110 });
  }, [on, p]);
  const style = useAnimatedStyle(() => ({ opacity: Math.min(1, p.value * 2), transform: [{ scale: p.value }] }));
  return (
    <Animated.View pointerEvents="none" style={style}>
      {children}
    </Animated.View>
  );
}

/** Fades in and rises a few pixels when it mounts. Give it a `key` to play again for new content. */
export function Appear({ children, style, from = 6 }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; from?: number }) {
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = withTiming(1, { duration: 180, easing: Easing.out(Easing.cubic) });
  }, [p]);
  const animated = useAnimatedStyle(() => ({ opacity: p.value, transform: [{ translateY: (1 - p.value) * from }] }));
  return <Animated.View style={[style, animated]}>{children}</Animated.View>;
}

/** A small hop each time `value` changes (a count going down, the letter under your finger). */
export function Bump({ value, children, style }: { value: string | number; children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const scale = useSharedValue(1);
  const shown = useRef(value);
  useEffect(() => {
    if (shown.current === value) return;
    shown.current = value;
    scale.value = withSequence(withTiming(1.18, { duration: 80 }), withSpring(1, { damping: 10, stiffness: 320, mass: 0.6 }));
  }, [value, scale]);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return <Animated.View style={[style, animated]}>{children}</Animated.View>;
}

/** Turns while `on` (a refresh button at work), then finishes the turn it's in. Turns even with animations reduced: it's how you know it's busy. */
export function SpinWhile({ on, children }: { on: boolean; children: React.ReactNode }) {
  const turn = useSharedValue(0);
  const spun = useRef(false);
  useEffect(() => {
    if (on) {
      spun.current = true;
      turn.value = 0;
      turn.value = withRepeat(
        withTiming(360, { duration: 800, easing: Easing.linear, reduceMotion: ReduceMotion.Never }),
        -1,
        false,
        undefined,
        ReduceMotion.Never,
      );
    } else if (spun.current) {
      spun.current = false;
      turn.value = withTiming(360, { duration: 260, easing: Easing.out(Easing.quad) });
    }
  }, [on, turn]);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value}deg` }] }));
  return <Animated.View style={style}>{children}</Animated.View>;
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
