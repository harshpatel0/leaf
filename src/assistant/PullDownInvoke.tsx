import { useMemo } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  makeMutable,
  runOnJS,
  useAnimatedProps,
  useAnimatedStyle,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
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
/** The camera grab zone, just under the status bar (the system keeps the status bar itself for the notification shade). */
const ZONE_WIDTH = 150;
const ZONE_HEIGHT = 44;
/** The camera end of the blob. */
const CAMERA_R = 7;
/** "Anywhere" starts once the finger has gone this far down, mostly straight (px). */
const ACTIVATE_PX = 12;
const SIDEWAYS_PX = 22;

/**
 * The blob's state, shared between the gesture (which can live on the camera spot or on the whole pager) and the layer
 * that draws it. Made outside any component so both can hold it.
 */
const blob = {
  pull: makeMutable(0),
  sever: makeMutable(0),
  squash: makeMutable(0),
  fade: makeMutable(0),
  armed: makeMutable(0),
  dropping: makeMutable(0),
  startX: makeMutable(0),
  startY: makeMutable(0),
};

/**
 * Whether a page is scrolled to its very top, per page (set by the pages as they scroll): "pull from anywhere" only starts there,
 * so it never fights a list being scrolled. `blocked` holds it off (a tile being dragged, the pinned tray up).
 */
export const pullGate = {
  atTop: [makeMutable(1), makeMutable(1), makeMutable(1)] as SharedValue<number>[],
  blocked: makeMutable(0),
};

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
  const c = Math.max(b, y1 - ry * 1.7);
  return [
    `M ${cx - top} ${y0}`,
    `C ${cx - top} ${a} ${cx - mid} ${a} ${cx - mid} ${b}`,
    `C ${cx - mid} ${c} ${cx - rx} ${c} ${cx - rx} ${y1}`,
    `A ${rx} ${ry} 0 0 0 ${cx + rx} ${y1}`,
    `C ${cx + rx} ${c} ${cx + mid} ${c} ${cx + mid} ${b}`,
    `C ${cx + mid} ${a} ${cx + top} ${a} ${cx + top} ${y0}`,
    `A ${top} ${top} 0 0 0 ${cx - top} ${y0}`,
    'Z',
  ].join(' ');
}

const openAssistant = () => useAssistantSheet.getState().show();
const tick = () => haptics.select();
const thud = () => haptics.confirm();

/**
 * The pull itself. `anywhere` listens on whatever it's attached to (the whole pager) and only takes a downward drag that began on
 * a page scrolled to its top; otherwise it's the camera spot's own pan. Either way it drives the one blob.
 */
export function usePullDownGesture(anywhere: boolean, page?: SharedValue<number>) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const y0 = Math.max(12, insets.top / 2);
  // Where the drop lands: in the sheet, a little above the bottom.
  const landY = Math.max(MAX_PULL, height - y0 - 300);

  return useMemo(() => {
    const pan = Gesture.Pan();
    if (anywhere) {
      pan
        .manualActivation(true)
        .onTouchesDown((e, manager) => {
          const t = e.allTouches[0];
          blob.startX.value = t?.absoluteX ?? 0;
          blob.startY.value = t?.absoluteY ?? 0;
          // A page that isn't at its top, a tile being dragged, the tray up, or the blob still falling: not ours.
          const at = pullGate.atTop[Math.max(0, Math.min(2, Math.round(page?.value ?? 1)))];
          if (e.numberOfTouches > 1 || pullGate.blocked.value || blob.dropping.value || !at?.value) manager.fail();
        })
        .onTouchesMove((e, manager) => {
          const t = e.allTouches[0];
          if (!t) return;
          const dx = t.absoluteX - blob.startX.value;
          const dy = t.absoluteY - blob.startY.value;
          if (dy < -SIDEWAYS_PX || Math.abs(dx) > SIDEWAYS_PX + Math.max(0, dy) * 0.4) manager.fail();
          else if (dy > ACTIVATE_PX && dy > Math.abs(dx) * 1.3) manager.activate();
        });
    } else {
      pan.activeOffsetY([8, 9999]).failOffsetX([-40, 40]);
    }
    return pan
      .onStart(() => {
        if (blob.dropping.value || pullGate.blocked.value) return;
        blob.fade.value = withTiming(1, { duration: 90 });
        blob.sever.value = 0;
        blob.squash.value = 0;
        blob.armed.value = 0;
      })
      .onUpdate((e) => {
        if (blob.dropping.value || pullGate.blocked.value) return;
        const next = Math.min(MAX_PULL, Math.max(0, e.translationY * RESISTANCE));
        blob.pull.value = next;
        const nowArmed = next >= COMMIT_PULL ? 1 : 0;
        if (nowArmed !== blob.armed.value) {
          blob.armed.value = nowArmed;
          // Ready to let go: a tick on the way over the line, and none going back.
          if (nowArmed) runOnJS(tick)();
        }
      })
      .onEnd((e) => {
        if (blob.dropping.value || pullGate.blocked.value) return;
        const commit = blob.pull.value >= COMMIT_PULL || e.velocityY > COMMIT_VELOCITY;
        if (!commit) {
          // Springs back up into the camera, and the blob fades as it arrives.
          blob.pull.value = withSpring(0, { damping: 11, stiffness: 190, mass: 0.7 });
          blob.fade.value = withDelay(120, withTiming(0, { duration: 160 }));
          return;
        }
        blob.dropping.value = 1;
        runOnJS(thud)();
        // It lets go of the camera on the way, and falls the rest like a drop: slow at first, then quickly.
        blob.sever.value = withDelay(140, withTiming(1, { duration: 200, easing: Easing.out(Easing.quad) }));
        blob.pull.value = withTiming(landY, { duration: 520, easing: Easing.in(Easing.cubic) }, (finished) => {
          if (!finished) return;
          // It splats into the sheet: flattens, and the sheet comes up around it.
          runOnJS(openAssistant)();
          blob.squash.value = withSequence(withTiming(1, { duration: 110, easing: Easing.out(Easing.quad) }), withTiming(0, { duration: 200 }));
          blob.fade.value = withDelay(
            120,
            withTiming(0, { duration: 260 }, () => {
              blob.pull.value = 0;
              blob.sever.value = 0;
              blob.dropping.value = 0;
            }),
          );
        });
      });
  }, [anywhere, landY, page]);
}

/**
 * Leaf Assistant's pull-down: pull a blob of the accent colour down from the camera like liquid; let go far enough and it
 * drops, falls and splashes into the assistant sheet as it opens. Let go early and it springs back. Only there when Leaf
 * Assistant is on and the setting isn't Off. Camera: grab just under the camera. Anywhere: pull down on any page at its top
 * (the pager carries that gesture - see Pager). Everything is drawn on the UI thread.
 */
export function PullDownInvoke() {
  const mode = useAssistantStore((s) => (s.enabled ? s.pullDownMode : 'off'));
  const sheetOpen = useAssistantSheet((s) => s.open);
  if (mode === 'off' || sheetOpen) return null;
  return <BlobLayer camera={mode === 'camera'} />;
}

function BlobLayer({ camera }: { camera: boolean }) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const cx = width / 2;
  // The camera sits inside the status bar, about its middle.
  const y0 = Math.max(12, insets.top / 2);
  const gesture = usePullDownGesture(false);

  const pathProps = useAnimatedProps(() => ({ d: blobPath(cx, y0, blob.pull.value, blob.sever.value, blob.squash.value) }));
  const beadProps = useAnimatedProps(() => ({ r: CAMERA_R * (1 + Math.min(1, blob.pull.value / 80) * 0.15) }));
  const layer = useAnimatedStyle(() => ({ opacity: blob.fade.value }));

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <Animated.View style={[StyleSheet.absoluteFill, layer]} pointerEvents="none">
        <Svg width={width} height={height}>
          <AnimatedPath animatedProps={pathProps} fill={colors.accent} />
          <AnimatedCircle cx={cx} cy={y0} animatedProps={beadProps} fill={colors.accent} />
        </Svg>
      </Animated.View>
      {camera ? (
        <GestureDetector gesture={gesture}>
          <View style={[styles.zone, { top: insets.top, left: cx - ZONE_WIDTH / 2 }]} />
        </GestureDetector>
      ) : null}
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
