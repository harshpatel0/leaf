import { useEffect, useState } from 'react';
import { StyleSheet, Text, View, type LayoutChangeEvent, type StyleProp, type TextStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

/** Pause before it starts moving, and at the end before gliding back. */
const START_DELAY_MS = 600;
const END_HOLD_MS = 1200;
/** Scroll speed: ms per point of hidden text. */
const MS_PER_POINT = 28;
const RETURN_MS = 450;

/**
 * One line of text that, when it doesn't fit, scrolls once to show the rest
 * each time `active` turns on — then glides back and sits still (ellipsized)
 * until the next time. Never loops.
 */
export function Marquee({ text, style, active }: { text: string; style: StyleProp<TextStyle>; active: boolean }) {
  const [boxWidth, setBoxWidth] = useState(0);
  const [textWidth, setTextWidth] = useState(0);
  const overflow = Math.max(0, textWidth - boxWidth);
  const x = useSharedValue(0);
  /** 1 while scrolling (the full line shows), 0 at rest (the ellipsized one shows). */
  const moving = useSharedValue(0);

  useEffect(() => {
    cancelAnimation(x);
    x.value = 0;
    moving.value = 0;
    if (!active || overflow <= 0) return;
    const scroll = overflow * MS_PER_POINT;
    moving.value = withSequence(
      withDelay(START_DELAY_MS, withTiming(1, { duration: 0 })),
      withDelay(scroll + END_HOLD_MS + RETURN_MS, withTiming(0, { duration: 0 })),
    );
    x.value = withSequence(
      withDelay(START_DELAY_MS, withTiming(-overflow, { duration: scroll, easing: Easing.linear })),
      withDelay(END_HOLD_MS, withTiming(0, { duration: RETURN_MS, easing: Easing.out(Easing.cubic) })),
    );
  }, [active, overflow, text, x, moving]);

  const fullStyle = useAnimatedStyle(() => ({ opacity: moving.value, transform: [{ translateX: x.value }] }));
  const restStyle = useAnimatedStyle(() => ({ opacity: 1 - moving.value }));

  return (
    <View style={styles.box} onLayout={(e: LayoutChangeEvent) => setBoxWidth(e.nativeEvent.layout.width)}>
      {/* Measures the whole line, unclipped. */}
      <View style={styles.measure} pointerEvents="none">
        <Text style={style} onLayout={(e: LayoutChangeEvent) => setTextWidth(e.nativeEvent.layout.width)}>
          {text}
        </Text>
      </View>
      <Animated.Text style={[style, restStyle]} numberOfLines={1}>
        {text}
      </Animated.Text>
      {overflow > 0 ? (
        <Animated.View style={[styles.full, { width: textWidth }, fullStyle]} pointerEvents="none">
          <Text style={style} numberOfLines={1}>
            {text}
          </Text>
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexShrink: 1,
    overflow: 'hidden',
  },
  measure: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: 4000,
    opacity: 0,
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  full: {
    position: 'absolute',
    left: 0,
    top: 0,
  },
});
