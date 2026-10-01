import { useEffect } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/** Eases toward `fraction` instead of jumping: for any progress bar whose value changes in steps. */
export function useSmoothFraction(fraction: number, duration = 600) {
  const value = useSharedValue(clamp01(fraction));
  useEffect(() => {
    value.value = withTiming(clamp01(fraction), { duration, easing: Easing.out(Easing.cubic) });
  }, [fraction, duration, value]);
  return value;
}

/** The filled part of a progress bar (give it the bar's height / radius in `style`); animates between values. */
export function ProgressFill({
  fraction,
  color,
  style,
  duration,
}: {
  fraction: number;
  color: string;
  style?: StyleProp<ViewStyle>;
  duration?: number;
}) {
  const value = useSmoothFraction(fraction, duration);
  const animated = useAnimatedStyle(() => ({ width: `${value.value * 100}%` }));
  return <Animated.View style={[style, { backgroundColor: color }, animated]} />;
}
