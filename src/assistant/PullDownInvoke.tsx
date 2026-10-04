import { useMemo } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, runOnJS, useAnimatedProps, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';

import { useAssistantSheet, useAssistantStore } from '@/assistant/store';
import { useColors } from '@/hooks/useColors';
import { haptics } from '@/utils/haptics';

/** Pulled this far (px of blob travel), letting go drops it into the assistant; less and it springs back up. */
const COMMIT_PULL = 120;
/** A quick flick down also drops it. */
const COMMIT_VELOCITY = 900;
/** The blob can be stretched this far from the camera while held. */
const MAX_PULL = 260;
/** The finger moves the blob this share of its own travel: a little resistance, like pulling liquid. */
const RESISTANCE = 0.85;
/** The grab zone, just under the status bar (the system keeps the status bar itself for the notification shade). */
const ZONE_WIDTH = 150;
const ZONE_HEIGHT = 44;
/** The camera end of the blob. */
const CAMERA_R = 7;

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/**
 * The blob as a path: a bead at the camera, a neck that thins as it stretches, and a drop at the end that grows with the pull.
 * `sever` (0..1) closes the neck once the drop lets go; `squash` flattens the drop as it lands.
 */
function blobPath(cx: number, y0: number, pull: number, sever: number, squash: number): string {
  'worklet';
  const r0 = CAMERA_R;
  if (pull < 1) return `M ${cx - r0} ${y0} a ${r0} ${r0} 0 1 0 ${2 * r0} 0 a ${r0} ${r0} 0 1 0 ${-2 * r0} 0 Z`;
  const y1 = y0 + pull;
  const grow = Math.min(1, pull / MAX_PULL);
  const rx = (10 + grow * 14) * (1 + squash * 0.5);
  const ry = (10 + grow * 14) * (1 - squash * 0.4);
  const neck = r0 * 0.9 * (1 - sever);
  // The neck thins towards the middle: the further it's pulled, the thinner.
  const mid = Math.max(0.6, neck * (1 - grow * 0.75));
  const top = Math.max(0.2, neck);
  const a = y0 + pull * 0.32;
  const b = y0 + pull * 0.55;
  const c = y1 - ry * 1.7;
  return [
    `M ${cx - top} ${y0}`,
    `C ${cx - top} ${a} ${cx - mid} ${a} ${cx - mid} ${b}`,
    `C ${cx - mid} ${Math.max(b, c)} ${cx - rx} ${Math.max(b, c)} ${cx - rx} ${y1}`,
    `A ${rx} ${ry} 0 0 0 ${cx + rx} ${y1}`,
    `C ${cx + rx} ${Math.max(b, c)} ${cx + mid} ${Math.max(b, c)} ${cx + mid} ${b}`,
    `C ${cx + mid} ${a} ${cx + top} ${a} ${cx + top} ${y0}`,
    `A ${top} ${top} 0 0 0 ${cx - top} ${y0}`,
    'Z',
  ].join(' ');
}

/**
 * Leaf Assistant's pull-down: grab just under the camera and pull a blob of the accent colour down. It stretches from the
 * camera like liquid; let go far enough and it drops, falls and splashes into the assistant sheet as it opens. Let go early and
 * it springs back. Only there when Leaf Assistant is on (and the setting is). Everything is drawn on the UI thread.
 */
export function PullDownInvoke() {
  const enabled = useAssistantStore((s) => s.enabled && s.pullDown);
  const sheetOpen = useAssistantSheet((s) => s.open);
  if (!enabled || sheetOpen) return null;
  return <Blob />;
}

function Blob() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const cx = width / 2;
  // The camera sits inside the status bar, about its middle.
  const y0 = Math.max(12, insets.top / 2);
  const pull = useSharedValue(0);
  const sever = useSharedValue(0);
  const squash = useSharedValue(0);
  const fade = useSharedValue(0);
  const armed = useSharedValue(0);
  const dropping = useSharedValue(0);
  // Where the drop lands: in the sheet, a little above the bottom.
  const landY = Math.max(MAX_PULL, height - y0 - 300);

  const open = () => useAssistantSheet.getState().show();
  const tick = () => haptics.select();
  const thud = () => haptics.confirm();

  const gesture = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetY([8, 9999])
        .failOffsetX([-40, 40])
        .onStart(() => {
          if (dropping.value) return;
          fade.value = withTiming(1, { duration: 90 });
          sever.value = 0;
          squash.value = 0;
          armed.value = 0;
        })
        .onUpdate((e) => {
          if (dropping.value) return;
          const next = Math.min(MAX_PULL, Math.max(0, e.translationY * RESISTANCE));
          pull.value = next;
          const nowArmed = next >= COMMIT_PULL ? 1 : 0;
          if (nowArmed !== armed.value) {
            armed.value = nowArmed;
            // Ready to let go: a tick on the way over the line, and none going back.
            if (nowArmed) runOnJS(tick)();
          }
        })
        .onEnd((e) => {
          if (dropping.value) return;
          const commit = pull.value >= COMMIT_PULL || e.velocityY > COMMIT_VELOCITY;
          if (!commit) {
            // Springs back up into the camera, and the blob fades as it arrives.
            pull.value = withSpring(0, { damping: 11, stiffness: 190, mass: 0.7 });
            fade.value = withDelay(120, withTiming(0, { duration: 160 }));
            return;
          }
          dropping.value = 1;
          runOnJS(thud)();
          // It lets go of the camera on the way, and falls the rest like a drop: slow at first, then quickly.
          sever.value = withDelay(140, withTiming(1, { duration: 200, easing: Easing.out(Easing.quad) }));
          pull.value = withTiming(landY, { duration: 520, easing: Easing.in(Easing.cubic) }, (finished) => {
            if (!finished) return;
            // It splats into the sheet: flattens, and the sheet comes up around it.
            runOnJS(open)();
            squash.value = withSequence(withTiming(1, { duration: 110, easing: Easing.out(Easing.quad) }), withTiming(0, { duration: 200 }));
            fade.value = withDelay(120, withTiming(0, { duration: 260 }, () => {
              pull.value = 0;
              sever.value = 0;
              dropping.value = 0;
            }));
          });
        }),
    [armed, dropping, fade, landY, pull, sever, squash],
  );

  const pathProps = useAnimatedProps(() => ({ d: blobPath(cx, y0, pull.value, sever.value, squash.value) }));
  const beadProps = useAnimatedProps(() => ({ r: CAMERA_R * (1 + Math.min(1, pull.value / 80) * 0.15) }));
  const layer = useAnimatedStyle(() => ({ opacity: fade.value }));

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <Animated.View style={[StyleSheet.absoluteFill, layer]} pointerEvents="none">
        <Svg width={width} height={height}>
          <AnimatedPath animatedProps={pathProps} fill={colors.accent} />
          <AnimatedCircle cx={cx} cy={y0} animatedProps={beadProps} fill={colors.accent} />
        </Svg>
      </Animated.View>
      <GestureDetector gesture={gesture}>
        <View style={[styles.zone, { top: insets.top, left: cx - ZONE_WIDTH / 2 }]} />
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  zone: {
    position: 'absolute',
    width: ZONE_WIDTH,
    height: ZONE_HEIGHT,
  },
});
