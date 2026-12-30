import { useEffect } from 'react';
import { Platform, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { clamp01 } from '@/utils/formatTime';

/** In LeafDesk, which redraws much of its window for every step of an animation. */
const ON_COMPUTER = Platform.OS === 'web';
/** Too small a change to see it ease, such as a second of a song or timer. */
const A_TICK = 0.02;

/** Eases toward `fraction` instead of jumping: for any progress bar whose value changes in steps. In LeafDesk only the larger ones ease. */
export function useSmoothFraction(fraction: number, duration = 600) {
  const value = useSharedValue(clamp01(fraction));
  useEffect(() => {
    const next = clamp01(fraction);
    const jumps = ON_COMPUTER && Math.abs(next - value.value) < A_TICK;
    value.value = jumps ? next : withTiming(next, { duration, easing: Easing.out(Easing.cubic) });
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
