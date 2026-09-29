import { useEffect, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Animated, { Easing, interpolate, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { useUiStore } from '@/data/uiStore';
import { BlurActiveContext, SurfaceFill } from '@/ui/Surface';

const DURATION_MS = 380;
const SHINE_HEIGHT = 56;

/**
 * Plays over a card each time it expands or collapses. Expanding, a frosted
 * veil (the card's own surface) slides down and fades, revealing the new
 * content top to bottom; collapsing, it sweeps up. In Focus, a faint white
 * shine glows along the bottom edge as it opens and the top edge as it closes.
 *
 * `run` bumps on every toggle; `expanding` is the direction.
 */
export function ExpandVeil({ run, expanding }: { run: number; expanding: boolean }) {
  const theme = useUiStore((state) => state.theme);
  const progress = useSharedValue(1);
  const [height, setHeight] = useState(0);
  const h = useSharedValue(0);
  // The veil's blur runs only while it plays; idle, it's invisible and paused.
  const [doneRun, setDoneRun] = useState(run);
  const playing = run !== doneRun;

  useEffect(() => {
    if (run === 0) return;
    progress.value = 0;
    progress.value = withTiming(1, { duration: DURATION_MS, easing: Easing.bezier(0.2, 0, 0, 1) }, (finished) => {
      if (finished) runOnJS(setDoneRun)(run);
    });
  }, [run, progress]);

  const veilStyle = useAnimatedStyle(() => {
    const p = progress.value;
    const travel = interpolate(p, [0, 1], [0, h.value]);
    return {
      opacity: interpolate(p, [0, 0.15, 1], [0.95, 0.85, 0]),
      transform: [{ translateY: expanding ? travel : -travel }],
    };
  });

  const shineStyle = useAnimatedStyle(() => ({ opacity: interpolate(progress.value, [0, 0.35, 1], [0, 1, 0]) }));

  return (
    <View
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      onLayout={(e: LayoutChangeEvent) => {
        setHeight(e.nativeEvent.layout.height);
        h.value = e.nativeEvent.layout.height;
      }}
    >
      <Animated.View style={[StyleSheet.absoluteFill, veilStyle]}>
        <BlurActiveContext.Provider value={playing}>
          <SurfaceFill material="card" />
        </BlurActiveContext.Provider>
      </Animated.View>
      {theme === 'focus' && height > 0 ? (
        <Animated.View style={[styles.shine, expanding ? styles.bottom : styles.top, shineStyle]}>
          <Svg width="100%" height={SHINE_HEIGHT}>
            <Defs>
              <LinearGradient id="shine" x1="0" y1={expanding ? '1' : '0'} x2="0" y2={expanding ? '0' : '1'}>
                <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.22} />
                <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
              </LinearGradient>
            </Defs>
            <Rect x="0" y="0" width="100%" height={SHINE_HEIGHT} fill="url(#shine)" />
          </Svg>
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  shine: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: SHINE_HEIGHT,
  },
  top: {
    top: 0,
  },
  bottom: {
    bottom: 0,
  },
});
