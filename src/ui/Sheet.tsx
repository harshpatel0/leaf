import { useEffect, useRef, useState } from 'react';
import { BackHandler, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useReanimatedKeyboardAnimation } from 'react-native-keyboard-controller';
import Animated, { cancelAnimation, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useOnReturn } from '@/hooks/useOnReturn';
import { Portal } from '@/ui/Portal';
import { ScaleIn } from '@/ui/micro';
import { SurfaceFill } from '@/ui/Surface';
import { haptics } from '@/utils/haptics';

interface SheetProps {
  visible: boolean;
  onClose: () => void;
  title?: string;
  /**
   * Open in place instead of sliding up from off-screen: the panel fades in
   * where it rests and rides up with the keyboard (search, whose field starts
   * right where the bottom bar is).
   */
  rise?: boolean;
  /** Room under the content while the keyboard is down, above the system bars. Default 16. */
  bottomGap?: number;
  /** Closed, but its content stays mounted (unseen, taking no touches): a row dragged out of it still owns the finger. */
  keepMounted?: boolean;
  /** Drawn in the dimmed space above the panel, given its height: what a setting looks like as you choose. Left out when there's no room. */
  above?: (height: number) => React.ReactNode;
  children: React.ReactNode;
}

export const SHEET_OPEN_MS = 220;
const OPEN_MS = SHEET_OPEN_MS;
/** Room between the content and the keyboard while it's up. */
const KEYBOARD_GAP = 10;
const DISMISS_DRAG = 90;
/** Less room than this above the panel, and a preview there would be too small to say anything. */
const ABOVE_MIN = 150;

/**
 * Ratio-style bottom sheet: dimmed backdrop, rounded panel sliding up from the
 * bottom, grab handle, big centered bold title. Drag the handle down, tap the
 * backdrop or go back to dismiss. Rides up above the keyboard. Rendered through
 * the Portal (not RN Modal) so it sees keyboard insets and Canopy's blur target.
 */
export function Sheet({ visible, onClose, title, rise = false, bottomGap = 16, keepMounted = false, above, children }: SheetProps) {
  const colors = useColors();
  const fonts = useFontFamily();
  const insets = useSafeAreaInsets();
  const { height: screenHeight } = useWindowDimensions();

  // Stay mounted through the closing animation.
  const [mounted, setMounted] = useState(visible);
  const progress = useSharedValue(0);
  const dragY = useSharedValue(0);
  /** Dragged far enough to close if let go now. */
  const pastDismiss = useSharedValue(false);
  // Negative while the keyboard is up (its height, animated with it).
  const { height: keyboardHeight } = useReanimatedKeyboardAnimation();

  useEffect(() => {
    if (visible) {
      setMounted(true);
      dragY.value = 0;
      progress.value = withTiming(1, { duration: OPEN_MS });
      return;
    }
    if (!mounted) return;
    progress.value = withTiming(0, { duration: OPEN_MS }, (finished) => {
      if (finished) runOnJS(setMounted)(false);
    });
    // The completion callback never fires if Leaf is backgrounded mid-close (frames pause or the
    // animation is cancelled), which left an invisible full-screen sheet eating every touch. This
    // timer does not depend on the UI thread.
    const fallback = setTimeout(() => setMounted(false), OPEN_MS + 250);
    return () => clearTimeout(fallback);
  }, [visible, mounted, progress, dragY]);

  // Coming back to the front: settle whatever was mid-flight (and again a moment later - a UI
  // thread write right at the return can be lost). Closed sheets are unmounted; open ones are put
  // fully open, so no half-open or invisible sheet is left over.
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  useOnReturn(() => {
    cancelAnimation(progress);
    if (visibleRef.current) {
      progress.value = 1;
      dragY.value = 0;
    } else {
      progress.value = 0;
      setMounted(false);
    }
  });

  // Back gesture / button closes the sheet instead of leaving the screen.
  useEffect(() => {
    if (!visible) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [visible, onClose]);

  // Dragged down, but `onClose` only stepped back inside the sheet (an Unsplash photo to its results): the
  // panel is still open, so put it back where it rests. The count lands after the parent's own update.
  const [dismissals, setDismissals] = useState(0);
  const dismiss = () => {
    onClose();
    setDismissals((n) => n + 1);
  };
  useEffect(() => {
    if (dismissals > 0 && visibleRef.current) dragY.value = withTiming(0, { duration: 150 });
  }, [dismissals, dragY]);

  const drag = Gesture.Pan()
    .onStart(() => {
      pastDismiss.value = false;
    })
    .onUpdate((e) => {
      dragY.value = Math.max(0, e.translationY);
      // One pulse as it reaches the point where letting go closes it.
      const past = dragY.value > DISMISS_DRAG;
      if (past && !pastDismiss.value) runOnJS(haptics.align)();
      pastDismiss.value = past;
    })
    .onEnd((e) => {
      if (dragY.value > DISMISS_DRAG || e.velocityY > 800) {
        runOnJS(dismiss)();
      } else {
        dragY.value = withTiming(0, { duration: 150 });
      }
    });

  // The dim lifts as the panel is pulled down, and the handle stretches with it.
  const backdropStyle = useAnimatedStyle(() => ({ opacity: progress.value * (1 - Math.min(0.6, dragY.value / screenHeight)) }));
  const handleStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: 1 + Math.min(1, dragY.value / DISMISS_DRAG) * 0.4 }] }));
  const maxHeight = screenHeight * 0.88;
  const restGap = insets.bottom + bottomGap;
  const panelStyle = useAnimatedStyle(() => {
    const keyboard = Math.max(0, -keyboardHeight.value);
    // The keyboard covers the system bars too: over it, just a small gap.
    const lift = Math.max(0, keyboard - restGap + KEYBOARD_GAP);
    const enter = rise ? (1 - progress.value) * 12 : (1 - progress.value) * screenHeight * 0.6;
    return {
      bottom: lift,
      maxHeight: maxHeight - lift,
      opacity: rise ? progress.value : 1,
      transform: [{ translateY: enter + dragY.value }],
    };
  });

  const [panelHeight, setPanelHeight] = useState(0);
  const room = screenHeight - insets.top - panelHeight - 12;
  const aboveStyle = useAnimatedStyle(() => ({
    opacity: progress.value * (1 - Math.min(1, dragY.value / (DISMISS_DRAG * 2))),
    transform: [{ translateY: (1 - progress.value) * 30 }, { scale: 0.94 + progress.value * 0.06 }],
  }));

  if (!mounted && !keepMounted) return null;

  return (
    <Portal>
      <View style={[StyleSheet.absoluteFill, !mounted && styles.unseen]} pointerEvents={visible ? 'auto' : 'none'}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlayScrim }, backdropStyle]}>
          <Pressable style={styles.fill} onPress={onClose} />
        </Animated.View>
        {above && panelHeight > 0 && room >= ABOVE_MIN ? (
          <Animated.View pointerEvents="none" style={[styles.above, { top: insets.top + 6, height: room }, aboveStyle]}>
            {above(room)}
          </Animated.View>
        ) : null}
        <Animated.View
          onLayout={above ? (e) => setPanelHeight(e.nativeEvent.layout.height) : undefined}
          style={[
            styles.panel,
            { paddingBottom: restGap },
            panelStyle,
          ]}
        >
          <SurfaceFill material="sheet" />
          <GestureDetector gesture={drag}>
            <View style={styles.handleZone}>
              <Animated.View style={[styles.handle, { backgroundColor: colors.textFaint }, handleStyle]} />
              {title ? (
                <Text style={[styles.title, { color: colors.text, fontFamily: fonts.bold }]}>{title}</Text>
              ) : null}
            </View>
          </GestureDetector>
          {children}
        </Animated.View>
      </View>
    </Portal>
  );
}

/** Ratio's radio: a ring, filled in the middle when selected. */
export function Radio({ selected }: { selected: boolean }) {
  const colors = useColors();
  return (
    <View style={[styles.radio, { borderColor: selected ? colors.text : colors.textFaint }]}>
      <ScaleIn on={selected}>
        <View style={[styles.radioDot, { backgroundColor: colors.text }]} />
      </ScaleIn>
    </View>
  );
}

const styles = StyleSheet.create({
  unseen: {
    opacity: 0,
  },
  fill: {
    flex: 1,
  },
  above: {
    position: 'absolute',
    left: 0,
    right: 0,
  },
  panel: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    overflow: 'hidden',
  },
  handleZone: {
    alignItems: 'center',
    paddingTop: 10,
    paddingBottom: 12,
  },
  handle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    marginBottom: 16,
  },
  title: {
    fontSize: 24,
  },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
});
