import { useId } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, withTiming, type SharedValue } from 'react-native-reanimated';
import Svg, { Circle, Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';

import { Glass, PHONE } from '@/showcase/look';

const GLOW = 56;
const FEATHER = 90;

/**
 * The frost that follows your finger down the screen, with its lit edge: `down` is how far it has come. The real ones are
 * in PullDownInvoke (Leaf Assistant, lit in your accent) and MessagesPane (At a Glance).
 */
export function Veil({ down, shown, edge, shade, children }: { down: SharedValue<number>; shown: boolean; edge: string; shade: string; children?: React.ReactNode }) {
  const id = useId().replace(/\W/g, '');
  const window = useAnimatedStyle(() => ({ height: Math.max(0, down.value) }));
  const under = useAnimatedStyle(() => ({ top: down.value, opacity: Math.min(1, Math.max(0, down.value / 40)) }));
  const fade = useAnimatedStyle(() => ({ opacity: withTiming(shown ? 1 : 0, { duration: shown ? 80 : 260 }) }));
  return (
    <Animated.View style={[StyleSheet.absoluteFill, fade]}>
      <Animated.View style={[styles.window, window]}>
        {/* As big as the screen and still, so what's blurred stays where it is while the edge comes down over it. */}
        <Glass style={styles.frost}>{children}</Glass>
        <View style={styles.glow}>
          <Svg width={PHONE.width} height={GLOW}>
            <Defs>
              <LinearGradient id={`glow${id}`} x1="0" y1="1" x2="0" y2="0">
                <Stop offset="0" stopColor={edge} stopOpacity={0.5} />
                <Stop offset="0.35" stopColor="#FFFFFF" stopOpacity={0.14} />
                <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
              </LinearGradient>
            </Defs>
            <Rect width={PHONE.width} height={GLOW} fill={`url(#glow${id})`} />
          </Svg>
        </View>
      </Animated.View>
      <Animated.View style={[styles.feather, under]}>
        <Svg width={PHONE.width} height={FEATHER}>
          <Defs>
            <LinearGradient id={`feather${id}`} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={shade} stopOpacity={0.5} />
              <Stop offset="1" stopColor={shade} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Rect width={PHONE.width} height={FEATHER} fill={`url(#feather${id})`} />
        </Svg>
      </Animated.View>
    </Animated.View>
  );
}

/** The phone's front camera, glowing while something is pulled from it. */
export function CameraDot({ lit, color }: { lit: boolean; color: string }) {
  const id = useId().replace(/\W/g, '');
  const glow = useAnimatedStyle(() => ({ opacity: withTiming(lit ? 1 : 0, { duration: 260 }), transform: [{ scale: withTiming(lit ? 1 : 0.5, { duration: 420 }) }] }));
  return (
    <View style={styles.camera}>
      <Animated.View style={[StyleSheet.absoluteFill, glow]}>
        <Svg width={84} height={84}>
          <Defs>
            <RadialGradient id={`cam${id}`} cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor={color} stopOpacity={0.95} />
              <Stop offset="1" stopColor={color} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Circle cx={42} cy={42} r={42} fill={`url(#cam${id})`} />
        </Svg>
      </Animated.View>
      <View style={styles.lens} />
    </View>
  );
}

const styles = StyleSheet.create({
  window: { position: 'absolute', left: 0, top: 0, width: PHONE.width, overflow: 'hidden' },
  frost: { ...PHONE },
  glow: { position: 'absolute', left: 0, bottom: 0 },
  feather: { position: 'absolute', left: 0 },
  camera: { position: 'absolute', left: PHONE.width / 2 - 42, top: 16 - 42, width: 84, height: 84, alignItems: 'center', justifyContent: 'center' },
  lens: { width: 13, height: 13, borderRadius: 7, backgroundColor: '#000' },
});
