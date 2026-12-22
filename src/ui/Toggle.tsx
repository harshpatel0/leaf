import { useEffect } from 'react';
import { Pressable, StyleSheet, Switch, View, type SwitchProps } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { useColors } from '@/hooks/useColors';
import { useLook } from '@/interface/current';

/** An on/off switch, drawn as the active interface style draws them: Android's own, or a square one. Takes Switch's props. */
export function Toggle(props: SwitchProps) {
  const look = useLook();
  return look.toggle === 'square' ? <SquareToggle {...props} /> : <Switch {...props} />;
}

const WIDTH = 50;
const THUMB = 12;

function SquareToggle({ value = false, onValueChange, disabled, accessibilityLabel }: SwitchProps) {
  const colors = useColors();
  const on = useSharedValue(value ? 1 : 0);
  useEffect(() => {
    on.value = withTiming(value ? 1 : 0, { duration: 140 });
  }, [value, on]);
  const thumbStyle = useAnimatedStyle(() => ({ transform: [{ translateX: on.value * (WIDTH - THUMB) }] }));

  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled: !!disabled }}
      accessibilityLabel={accessibilityLabel}
      disabled={disabled}
      hitSlop={10}
      onPress={() => void onValueChange?.(!value)}
      style={[styles.box, disabled && styles.disabled]}
    >
      <View style={[styles.track, { borderColor: colors.textMuted }]}>
        <View style={[styles.fill, { backgroundColor: value ? colors.accent : 'transparent' }]} />
      </View>
      <Animated.View style={[styles.thumb, { backgroundColor: colors.text }, thumbStyle]} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  box: {
    width: WIDTH,
    height: 26,
    justifyContent: 'center',
  },
  disabled: {
    opacity: 0.4,
  },
  track: {
    height: 20,
    borderWidth: 2,
    padding: 2,
  },
  fill: {
    flex: 1,
  },
  thumb: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: THUMB,
    height: 26,
  },
});
