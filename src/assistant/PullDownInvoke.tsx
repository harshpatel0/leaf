import { useEffect, useMemo } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { cancelAnimation, Easing, makeMutable, runOnJS, useAnimatedStyle, withDelay, withTiming, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';

import { create } from 'zustand';

import { useAssistantSheet, useAssistantStore } from '@/assistant/store';
import { useColors } from '@/hooks/useColors';
import { useLook } from '@/interface/current';
import { BlurActiveContext, SurfaceFill } from '@/ui/Surface';
import { haptics } from '@/utils/haptics';

/** Pulled this far (px), letting go sends the veil on down and opens the assistant; less and it slides back up. */
const COMMIT_PULL = 120;
/** A quick flick down also sends it. */
const COMMIT_VELOCITY = 900;
/** The veil can be pulled this far down from the camera while held. */
const MAX_PULL = 300;
/** The finger moves the veil this share of its own travel: a little resistance. */
const RESISTANCE = 0.9;
/** The camera grab zone, just under the status bar (the system keeps the status bar itself for the notification shade). */
const ZONE_WIDTH = 150;
const ZONE_HEIGHT = 44;
/** "Anywhere" starts once the finger has gone this far down, mostly straight (px). */
const ACTIVATE_PX = 12;
const SIDEWAYS_PX = 22;
/** The whole sweep once let go: quick, easing in and out. */
const SWEEP_MS = 380;
/** The veil melts away once it has swept the screen. */
const CLEAR_MS = 260;
/** The lit edge, and the soft feather under it. */
const GLOW_HEIGHT = 56;
const FEATHER_HEIGHT = 90;

/**
 * The veil's state, shared between the gesture (which can live on the camera spot or on the whole pager) and the layer that
 * draws it. Made outside any component so both can hold it.
 */
const veil = {
  /** How far down the veil's lower edge is, px from the top of the screen. */
  pull: makeMutable(0),
  /** 1 while it is shown; fades out once it has swept the screen. */
  fade: makeMutable(0),
  armed: makeMutable(0),
  /** Set (by a timer) partway through the sweep, when the assistant should open. */
  trigger: makeMutable(0),
  /** The assistant is open: a pull can't start. */
  sheet: makeMutable(0),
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

/** The veil (and its blur) exists only while it's being pulled or sweeping. */
const useVeilOn = create<{ on: boolean; set: (on: boolean) => void }>()((set) => ({ on: false, set: (on) => set({ on }) }));
const setVeilOn = (on: boolean) => useVeilOn.getState().set(on);

/**
 * Back from another app: a sweep or pull cut off by the pause never runs its finish callbacks, which leaves `dropping` set (so no
 * pull ever starts again) and the veil layer mounted. Put it all away. Only call it after the app was really away (a live
 * sweep would lose the timer that opens the assistant).
 */
export function resetPullDownVeil() {
  cancelAnimation(veil.pull);
  cancelAnimation(veil.fade);
  cancelAnimation(veil.trigger);
  veil.pull.value = 0;
  veil.fade.value = 0;
  veil.armed.value = 0;
  veil.dropping.value = 0;
  setVeilOn(false);
}

const openAssistant = () => useAssistantSheet.getState().show();
// Reaching the threshold snaps (align); letting go and opening is the transition (grow).
const tick = () => haptics.align();
const thud = () => haptics.grow();

/**
 * The pull itself. `anywhere` listens on whatever it's attached to (the whole pager) and only takes a downward drag that began on
 * a page scrolled to its top; otherwise it's the camera spot's own pan. Either way it drives the one veil.
 */
function usePullDownGesture(anywhere: boolean, page?: SharedValue<number>) {
  const { height } = useWindowDimensions();
  // Far enough to cover the screen and its feathered edge.
  const sweepTo = height + GLOW_HEIGHT + FEATHER_HEIGHT;

  return useMemo(() => {
    const pan = Gesture.Pan();
    if (anywhere) {
      pan
        .manualActivation(true)
        .onTouchesDown((e, manager) => {
          const t = e.allTouches[0];
          veil.startX.value = t?.absoluteX ?? 0;
          veil.startY.value = t?.absoluteY ?? 0;
          // A page that isn't at its top, a tile being dragged, the tray up, or the veil still sweeping: not ours.
          const at = pullGate.atTop[Math.max(0, Math.min(2, Math.round(page?.value ?? 1)))];
          if (e.numberOfTouches > 1 || pullGate.blocked.value || veil.sheet.value || veil.dropping.value || !at?.value) manager.fail();
        })
        .onTouchesMove((e, manager) => {
          const t = e.allTouches[0];
          if (!t) return;
          const dx = t.absoluteX - veil.startX.value;
          const dy = t.absoluteY - veil.startY.value;
          if (dy < -SIDEWAYS_PX || Math.abs(dx) > SIDEWAYS_PX + Math.max(0, dy) * 0.4) manager.fail();
          else if (dy > ACTIVATE_PX && dy > Math.abs(dx) * 1.3) manager.activate();
        });
    } else {
      pan.activeOffsetY([8, 9999]).failOffsetX([-40, 40]);
    }
    return pan
      .onStart(() => {
        if (veil.dropping.value || veil.sheet.value || pullGate.blocked.value) return;
        runOnJS(setVeilOn)(true);
        veil.fade.value = 1;
        veil.armed.value = 0;
      })
      .onUpdate((e) => {
        if (veil.dropping.value || veil.sheet.value || pullGate.blocked.value) return;
        const next = Math.min(MAX_PULL, Math.max(0, e.translationY * RESISTANCE));
        veil.pull.value = next;
        const nowArmed = next >= COMMIT_PULL ? 1 : 0;
        if (nowArmed !== veil.armed.value) {
          veil.armed.value = nowArmed;
          // Ready to let go: a tick on the way over the line, and none going back.
          if (nowArmed) runOnJS(tick)();
        }
      })
      .onEnd((e) => {
        if (veil.dropping.value || veil.sheet.value || pullGate.blocked.value) return;
        const commit = veil.pull.value >= COMMIT_PULL || e.velocityY > COMMIT_VELOCITY;
        if (!commit) {
          // Slides back up into the camera.
          veil.pull.value = withTiming(0, { duration: 200, easing: Easing.bezier(0.4, 0, 0.2, 1) }, () => runOnJS(setVeilOn)(false));
          return;
        }
        veil.dropping.value = 1;
        runOnJS(thud)();
        // Sweeps the whole screen, quick, easing in and out; the assistant opens under it about halfway.
        veil.trigger.value = withDelay(
          SWEEP_MS * 0.45,
          withTiming(0, { duration: 1 }, (finished) => {
            if (finished) runOnJS(openAssistant)();
          }),
        );
        veil.pull.value = withTiming(sweepTo, { duration: SWEEP_MS, easing: Easing.bezier(0.65, 0, 0.35, 1) }, (finished) => {
          if (!finished) return;
          // Melts off the assistant.
          veil.fade.value = withTiming(0, { duration: CLEAR_MS, easing: Easing.bezier(0.4, 0, 0.2, 1) }, () => {
            veil.pull.value = 0;
            veil.dropping.value = 0;
            runOnJS(setVeilOn)(false);
          });
        });
      })
      .onFinalize((_e, success) => {
        // Cancelled (not let go): slides back up like a short pull.
        if (success || veil.dropping.value || veil.pull.value === 0) return;
        veil.pull.value = withTiming(0, { duration: 200 }, () => runOnJS(setVeilOn)(false));
      });
  }, [anywhere, sweepTo, page]);
}

/**
 * Leaf Assistant's pull-down: pull a frosted veil of the device's full width down from the camera, its lit lower edge leading.
 * Let go far enough and it sweeps the whole screen - quick, easing in and out - and Leaf Assistant opens as it goes; let go early
 * and it slides back up. The same frost and glowing edge as the card expand veil. Only there when Leaf Assistant is on and the
 * setting isn't Off. Camera: grab just under the camera. Anywhere: pull down on any page at its top (the pager carries that
 * gesture - see Pager). Drawn once into a texture and only slid, on the UI thread.
 */
export function PullDownInvoke() {
  const mode = useAssistantStore((s) => (s.enabled ? s.pullDownMode : 'off'));
  const sheetOpen = useAssistantSheet((s) => s.open);
  useEffect(() => {
    veil.sheet.value = sheetOpen ? 1 : 0;
  }, [sheetOpen]);
  if (mode === 'off') return null;
  return <VeilLayer camera={mode === 'camera'} />;
}

function VeilLayer({ camera }: { camera: boolean }) {
  const colors = useColors();
  const { glow } = useLook().features;
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const cx = width / 2;
  const gesture = usePullDownGesture(false);
  const on = useVeilOn((state) => state.on);
  // The veil is as tall as the screen and slides: its lower edge is at `pull`.
  const style = useAnimatedStyle(() => ({
    opacity: veil.fade.value,
    transform: [{ translateY: veil.pull.value - height }],
  }));
  // A soft glow at the camera, growing as it's pulled.
  const camGlow = useAnimatedStyle(() => ({ opacity: veil.fade.value * Math.min(1, veil.pull.value / 60) }));

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {on ? (
      <>
      <Animated.View style={[styles.veil, { height }, style]} pointerEvents="none" renderToHardwareTextureAndroid needsOffscreenAlphaCompositing>
        <BlurActiveContext.Provider value>
          <SurfaceFill material="card" />
        </BlurActiveContext.Provider>
        {glow ? null : <View style={[styles.edge, { bottom: 0, height: 3, backgroundColor: colors.accent }]} />}
        {glow ? (
        <>
        {/* The lit edge: accent just inside the veil's lower edge... */}
        <View style={[styles.edge, { bottom: 0, height: GLOW_HEIGHT }]}>
          <Svg width="100%" height={GLOW_HEIGHT}>
            <Defs>
              <LinearGradient id="pullGlow" x1="0" y1="1" x2="0" y2="0">
                <Stop offset="0" stopColor={colors.accent} stopOpacity={0.4} />
                <Stop offset="0.35" stopColor="#FFFFFF" stopOpacity={0.14} />
                <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
              </LinearGradient>
            </Defs>
            <Rect x="0" y="0" width="100%" height={GLOW_HEIGHT} fill="url(#pullGlow)" />
          </Svg>
        </View>
        {/* ...and a feather below it, so the edge is soft and wide rather than a line. */}
        <View style={[styles.edge, { top: height, height: FEATHER_HEIGHT }]}>
          <Svg width="100%" height={FEATHER_HEIGHT}>
            <Defs>
              <LinearGradient id="pullFeather" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={colors.backgroundSolid} stopOpacity={0.5} />
                <Stop offset="1" stopColor={colors.backgroundSolid} stopOpacity={0} />
              </LinearGradient>
            </Defs>
            <Rect x="0" y="0" width="100%" height={FEATHER_HEIGHT} fill="url(#pullFeather)" />
          </Svg>
        </View>
        </>
        ) : null}
      </Animated.View>
      {glow ? (
      <Animated.View style={[StyleSheet.absoluteFill, camGlow]} pointerEvents="none">
        <Svg width={width} height={height}>
          <Defs>
            <RadialGradient id="camGlow" cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor={colors.accent} stopOpacity={0.9} />
              <Stop offset="1" stopColor={colors.accent} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Circle cx={cx} cy={Math.max(12, insets.top / 2)} r={34} fill="url(#camGlow)" />
        </Svg>
      </Animated.View>
      ) : null}
      </>
      ) : null}
      {camera ? (
        <GestureDetector gesture={gesture}>
          <View style={[styles.zone, { top: insets.top, left: cx - ZONE_WIDTH / 2 }]} />
        </GestureDetector>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  veil: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  edge: {
    position: 'absolute',
    left: 0,
    right: 0,
  },
  zone: {
    position: 'absolute',
    width: ZONE_WIDTH,
    height: ZONE_HEIGHT,
  },
});
