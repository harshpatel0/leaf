import { Image } from 'expo-image';
import { useEffect } from 'react';
import { AppState, StyleSheet, useWindowDimensions } from 'react-native';
import Animated, { Easing, interpolate, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { bounce } from '@/launch/bounce';
import { useLaunchStore } from '@/launch/launchStore';
import { haptics } from '@/utils/haptics';
import { useColors } from '@/hooks/useColors';
import { corner } from '@/interface/current';

const DURATION_MS = 380;
const START_RADIUS = 34;
const TILE_RADIUS = 14;
const GLOW_BLUR = 28;

/**
 * Coming home from an app: a card with the app's icon shrinks from the whole
 * screen into its tile - or into the Leaf when its tile isn't on screen (it
 * was opened from Root, the Drawer page or search, or its drawer is closed).
 * A white glow flares around the card for a moment as it goes.
 */
export function CloseAnimation() {
  const closing = useLaunchStore((state) => state.closing);
  if (!closing) return null;
  return <Collapse key={`${closing.pkg}-${closing.target.x}-${closing.target.y}`} />;
}

function Collapse() {
  const closing = useLaunchStore((state) => state.closing)!;
  const { width, height } = useWindowDimensions();
  const colors = useColors();
  const progress = useSharedValue(0);
  const { target, intoLeaf, iconUri } = closing;
  const startRadius = corner(START_RADIUS);
  const endRadius = corner(intoLeaf ? Math.min(target.w, target.h) / 2 : TILE_RADIUS);

  useEffect(() => {
    const done = () => {
      useLaunchStore.setState({ closing: null });
      bounce(intoLeaf ? 'leaf' : `app:${closing.pkg}`);
      haptics.align();
    };
    progress.value = withTiming(1, { duration: DURATION_MS, easing: Easing.bezier(0.2, 0, 0, 1) }, (finished) => {
      if (finished) runOnJS(done)();
    });
    // If the slide never finishes (Leaf went back to the background mid-way), the card would stay
    // put over the bottom bar: clear it anyway, and the moment we leave again.
    const fallback = setTimeout(() => useLaunchStore.setState({ closing: null }), DURATION_MS + 500);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background') useLaunchStore.setState({ closing: null });
    });
    return () => {
      clearTimeout(fallback);
      sub.remove();
    };
  }, [progress, intoLeaf, closing.pkg]);

  const frame = (p: number) => {
    'worklet';
    return {
      left: interpolate(p, [0, 1], [0, target.x]),
      top: interpolate(p, [0, 1], [0, target.y]),
      width: interpolate(p, [0, 1], [width, target.w]),
      height: interpolate(p, [0, 1], [height, target.h]),
      borderRadius: interpolate(p, [0, 1], [startRadius, endRadius]),
    };
  };

  const cardStyle = useAnimatedStyle(() => ({
    ...frame(progress.value),
    // Solid while it travels; melts into the tile / Leaf at the end.
    opacity: interpolate(progress.value, [0, 0.7, 1], [1, 1, 0]),
  }));

  // The glow swells quickly, then fades out with the card.
  const glowStyle = useAnimatedStyle(() => ({
    ...frame(progress.value),
    opacity: interpolate(progress.value, [0, 0.25, 0.85], [0, 1, 0], 'clamp'),
  }));

  // A white wash over the card's face, brightest just as the glow peaks.
  const washStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 0.2, 0.6], [0, 0.35, 0], 'clamp'),
  }));

  const iconStyle = useAnimatedStyle(() => {
    const size = interpolate(progress.value, [0, 1], [96, Math.min(target.w, target.h) * (intoLeaf ? 0.7 : 0.44)]);
    return { width: size, height: size };
  });

  return (
    <>
      <Animated.View pointerEvents="none" style={[styles.glow, glowStyle]} />
      <Animated.View pointerEvents="none" style={[styles.card, { backgroundColor: colors.surfaceElevated }, cardStyle]}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.wash, washStyle]} />
        {iconUri ? (
          <Animated.View style={iconStyle}>
            <Image source={{ uri: iconUri }} style={StyleSheet.absoluteFill} contentFit="contain" transition={0} />
          </Animated.View>
        ) : null}
      </Animated.View>
    </>
  );
}

const styles = StyleSheet.create({
  // Same frame as the card, drawn behind it so its shadow isn't clipped by the card's overflow.
  glow: {
    position: 'absolute',
    boxShadow: `0 0 ${GLOW_BLUR}px 6px rgba(255, 255, 255, 0.85)`,
  },
  wash: {
    backgroundColor: '#FFFFFF',
  },
  card: {
    position: 'absolute',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
