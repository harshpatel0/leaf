import { useEffect, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Animated, { Easing, interpolate, runOnJS, useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { BlurActiveContext, SurfaceFill } from '@/ui/Surface';

/** Frost blooming over the card: quick, so it's there as the card starts to move. */
const APPEAR_MS = 110;
/** ...and melting off it, slowly, as the card settles - the content comes through the thinning frost. */
const CLEAR_MS = 380;
/** The veil's slide rides the same spring as the card's height. */
const SLIDE_SPRING = { duration: 520, dampingRatio: 0.9 };
const GLOW_HEIGHT = 40;

/**
 * Plays once over a card each time it expands or collapses - the same frost
 * and glowing edge the pinned cards tuck into. Expanding, the veil slides down
 * from the top, its lit lower edge leading; collapsing, it slides up from the
 * bottom, its lit upper edge leading - then it clears quickly to show the new
 * content. Nothing stays behind.
 *
 * `run` bumps on every toggle.
 */
export function ExpandVeil({ run, expanding = true }: { run: number; expanding?: boolean }) {
  /** 0 → 1 as it comes over, then back to 0 as it clears. */
  const cover = useSharedValue(0);
  /** 0 → 1 while it comes over, for the slide. */
  const travel = useSharedValue(1);
  const h = useSharedValue(0);
  /** 1: comes down (expanding); -1: goes up (collapsing). */
  const direction = useSharedValue(1);
  // The veil (and its blur) exists only while it plays.
  const [doneRun, setDoneRun] = useState(run);
  const playing = run !== doneRun;

  useEffect(() => {
    if (run === 0) return;
    direction.value = expanding ? 1 : -1;
    travel.value = 0;
    travel.value = withSpring(1, SLIDE_SPRING);
    cover.value = 0;
    cover.value = withSequence(
      withTiming(1, { duration: APPEAR_MS, easing: Easing.out(Easing.cubic) }),
      // An ease-in-out melt: lingers a moment at full, then clears with a long soft tail.
      withTiming(0, { duration: CLEAR_MS, easing: Easing.bezier(0.4, 0, 0.2, 1) }, (finished) => {
        if (finished) runOnJS(setDoneRun)(run);
      }),
    );
    // Only a new run restarts it; the direction is what that run's toggle was.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run, cover, travel, direction]);

  const veilStyle = useAnimatedStyle(() => {
    // Drifts in from a fifth of the card away and settles with the spring (it overshoots a hair, like the card does).
    const from = h.value * 0.2 * direction.value;
    const offset = interpolate(travel.value, [0, 1], [-from, 0]);
    // Never quite opaque: the card stays faintly visible under the frost.
    return { opacity: cover.value * 0.7, transform: [{ translateY: offset }] };
  });

  return (
    <View
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      onLayout={(e: LayoutChangeEvent) => {
        h.value = e.nativeEvent.layout.height;
      }}
    >
      {playing ? (
        // Drawn once into a GPU texture, then only faded and slid - not re-rendered every frame.
        <Animated.View style={[StyleSheet.absoluteFill, veilStyle]} renderToHardwareTextureAndroid needsOffscreenAlphaCompositing>
          <BlurActiveContext.Provider value={playing}>
            <SurfaceFill material="card" />
          </BlurActiveContext.Provider>
          {/* The lit edge leads: along the bottom as it comes down, along the top as it goes up. */}
          <View style={[styles.glow, expanding ? styles.bottom : styles.top]}>
            <Svg width="100%" height={GLOW_HEIGHT}>
              <Defs>
                <LinearGradient id="veilGlow" x1="0" y1={expanding ? '1' : '0'} x2="0" y2={expanding ? '0' : '1'}>
                  <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.16} />
                  <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
                </LinearGradient>
              </Defs>
              <Rect x="0" y="0" width="100%" height={GLOW_HEIGHT} fill="url(#veilGlow)" />
            </Svg>
          </View>
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  glow: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: GLOW_HEIGHT,
  },
  bottom: {
    bottom: 0,
  },
  top: {
    top: 0,
  },
});
