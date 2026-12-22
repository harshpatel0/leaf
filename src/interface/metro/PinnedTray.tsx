import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { BackHandler, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector, type NativeGesture } from 'react-native-gesture-handler';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BOTTOM_BAR_SPACE, PAGE_GUTTER } from '@/consts/layout';
import { homeScroll } from '@/data/homeMotion';
import { useUiStore } from '@/data/uiStore';
import { registerDropTarget, useDragStore } from '@/drag/dragStore';
import { useColors } from '@/hooks/useColors';
import { useOnReturn } from '@/hooks/useOnReturn';
import { PAGE_TOP } from '@/interface/metro/grid';
import { holdTurns } from '@/interface/metro/tileFeed';
import { TileLayer, TRAY_BACK_PRIORITY, TRAY_LAYER } from '@/interface/metro/tileLayer';
import { haptics } from '@/utils/haptics';

/** Pulled this far (px), or flicked this fast, letting go finishes the move. As on Ratio's tray. */
const COMMIT_PX = 90;
const FLICK = 500;
const SPRING = { damping: 32, stiffness: 320, mass: 1, overshootClamping: true };

/**
 * The pinned tray: pinned apps kept below the screen, as in Ratio. Swipe up at the bottom of Tiles (or tap the
 * handle) and it follows the finger up; swipe down, Back or a tap outside puts it away.
 */
export function usePinnedTray(enabled: boolean, pageScroll: NativeGesture) {
  const { height: screen } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const barTop = screen - insets.bottom - BOTTOM_BAR_SPACE;
  /** 0 away, 1 up. */
  const progress = useSharedValue(0);
  const [open, setOpenState] = useState(false);
  const openRef = useRef(false);
  /** The tray's own height: what a pull is measured against. */
  const travel = useRef(screen);
  const viewport = useRef(0);
  const content = useRef(0);

  const setOpen = useCallback(
    (next: boolean) => {
      progress.value = withSpring(next ? 1 : 0, SPRING);
      if (next !== openRef.current) haptics.grow();
      openRef.current = next;
      setOpenState(next);
    },
    [progress],
  );
  /** Away at once, with nothing to see. */
  const reset = useCallback(() => {
    cancelAnimation(progress);
    progress.value = 0;
    openRef.current = false;
    setOpenState(false);
  }, [progress]);

  // Leaving the page, or Leaf, puts it away.
  useEffect(
    () =>
      useUiStore.subscribe((state, before) => {
        if (state.settledPage !== before.settledPage) reset();
      }),
    [reset],
  );
  useOnReturn(reset);
  useEffect(() => {
    if (!enabled) reset();
  }, [enabled, reset]);
  useEffect(() => {
    if (!open) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setOpen(false);
      return true;
    });
    return () => sub.remove();
  }, [open, setOpen]);

  /** On the page: up, from its very bottom. */
  const armed = useRef(false);
  const pull = useMemo(
    () =>
      Gesture.Pan()
        .runOnJS(true)
        .enabled(enabled)
        .activeOffsetY(-15)
        .failOffsetY(15)
        .failOffsetX([-20, 20])
        .simultaneousWithExternalGesture(pageScroll)
        .onStart((e) => {
          const { holding, drag } = useDragStore.getState();
          const atBottom = homeScroll.value + viewport.current >= content.current - 2;
          armed.current = !openRef.current && !holding && !drag && atBottom && e.absoluteY - e.translationY < barTop;
        })
        .onUpdate((e) => {
          if (armed.current) progress.value = Math.min(1, Math.max(0, -e.translationY / travel.current));
        })
        .onEnd((e) => {
          if (armed.current) setOpen(-e.translationY > COMMIT_PX || e.velocityY < -FLICK);
        })
        .onFinalize((_e, success) => {
          if (armed.current && !success) setOpen(false);
          armed.current = false;
        }),
    [enabled, pageScroll, barTop, progress, setOpen],
  );

  const onViewport = useCallback((h: number) => {
    viewport.current = h;
  }, []);
  const onContent = useCallback((h: number) => {
    content.current = h;
  }, []);
  const onHeight = useCallback((h: number) => {
    travel.current = Math.max(1, h);
  }, []);
  return { progress, open, setOpen, travel, pull, onViewport, onContent, onHeight };
}

export function PinnedTray({ tray, holding, children }: { tray: ReturnType<typeof usePinnedTray>; holding: boolean; children: ReactNode }) {
  const { progress, open, setOpen, travel, onHeight } = tray;
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { height: screen } = useWindowDimensions();
  const [height, setHeight] = useState(0);
  const barRoom = insets.bottom + BOTTOM_BAR_SPACE;

  /** Down, from the top of its own scroll. */
  const scrolled = useRef(0);
  const armed = useRef(false);
  const { native, push } = useMemo(() => {
    const scroll = Gesture.Native();
    const pan = Gesture.Pan()
      .runOnJS(true)
      .activeOffsetY(15)
      .failOffsetY(-15)
      .failOffsetX([-20, 20])
      .simultaneousWithExternalGesture(scroll)
      .onStart(() => {
        const { holding: held, drag } = useDragStore.getState();
        armed.current = scrolled.current <= 1 && !held && !drag;
      })
      .onUpdate((e) => {
        if (armed.current) progress.value = Math.min(1, Math.max(0, 1 - e.translationY / travel.current));
      })
      .onEnd((e) => {
        if (armed.current) setOpen(!(e.translationY > COMMIT_PX || e.velocityY > FLICK));
      })
      .onFinalize((_e, success) => {
        if (armed.current && !success) setOpen(true);
        armed.current = false;
      });
    return { native: scroll, push: pan };
  }, [progress, setOpen, travel]);

  const panelStyle = useAnimatedStyle(
    () => ({ opacity: progress.value > 0 ? 1 : 0, transform: [{ translateY: (1 - progress.value) * (height || screen) }] }),
    [height, screen],
  );
  const scrimStyle = useAnimatedStyle(() => ({ opacity: progress.value }));
  const handleStyle = useAnimatedStyle(() => ({ opacity: 1 - progress.value }));
  // Dropped on the tray but not on a tile: nothing happens, rather than it landing on the page underneath.
  const setBack = useCallback((view: View | null) => registerDropTarget('tray', open ? view : null, TRAY_BACK_PRIORITY), [open]);

  return (
    <>
      <Animated.View pointerEvents={open ? 'none' : 'box-none'} style={[styles.handleRow, { bottom: barRoom - 6 }, handleStyle]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Show pinned apps" hitSlop={{ left: 24, right: 24, top: 6 }} onPress={() => setOpen(true)} style={styles.handleTouch}>
          <View style={[styles.handle, { backgroundColor: colors.onPageMuted }]} />
        </Pressable>
      </Animated.View>

      <Animated.View pointerEvents={open ? 'auto' : 'none'} style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlayScrim }, scrimStyle]}>
        <Pressable accessibilityLabel="Close pinned apps" style={styles.fill} onPress={() => setOpen(false)} />
      </Animated.View>

      <GestureDetector gesture={push}>
        <Animated.View
          pointerEvents={open ? 'auto' : 'none'}
          onLayout={(e) => {
            setHeight(e.nativeEvent.layout.height);
            onHeight(e.nativeEvent.layout.height);
          }}
          style={[
            styles.panel,
            { maxHeight: screen - insets.top - PAGE_TOP, paddingBottom: barRoom, backgroundColor: colors.backgroundSolid, borderTopColor: colors.accent },
            panelStyle,
          ]}
        >
          <View ref={setBack} collapsable={false} style={styles.shrink}>
            <View style={styles.grip}>
              <View style={[styles.handle, { backgroundColor: colors.textFaint }]} />
            </View>
            <GestureDetector gesture={native}>
              <Animated.ScrollView
                style={styles.shrink}
                contentContainerStyle={styles.content}
                scrollEnabled={!holding}
                overScrollMode="never"
                showsVerticalScrollIndicator={false}
                scrollEventThrottle={32}
                onScroll={(e) => {
                  scrolled.current = e.nativeEvent.contentOffset.y;
                }}
                onScrollBeginDrag={() => holdTurns(true)}
                onScrollEndDrag={() => holdTurns(false)}
                onMomentumScrollBegin={() => holdTurns(true)}
                onMomentumScrollEnd={() => holdTurns(false)}
              >
                <TileLayer.Provider value={open ? TRAY_LAYER : null}>{children}</TileLayer.Provider>
              </Animated.ScrollView>
            </GestureDetector>
          </View>
        </Animated.View>
      </GestureDetector>
    </>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  shrink: {
    flexGrow: 0,
    flexShrink: 1,
  },
  panel: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopWidth: 2,
  },
  grip: {
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    paddingHorizontal: PAGE_GUTTER,
  },
  handleRow: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  handleTouch: {
    width: 72,
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  handle: {
    width: 40,
    height: 4,
  },
});
