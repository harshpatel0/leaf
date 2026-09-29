import { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';

import { PageId, PAGE_ORDER } from '@/consts/pages';
import { PagerGestureContext } from '@/context/PagerGestureContext';
import { PagerNavContext } from '@/context/PagerNavContext';
import { useUiStore } from '@/data/uiStore';
import { BlurActiveContext } from '@/ui/Surface';

// Slightly under-damped: pages land with a tiny overshoot and settle.
const SPRING_CONFIG = { damping: 24, stiffness: 260, mass: 0.9 };
const SWIPE_VELOCITY_THRESHOLD = 500;

interface PagerProps {
  pages: Record<PageId, React.ReactNode>;
}

/**
 * The 3-page horizontal pager: Root / Tiles / Drawer, all mounted simultaneously
 * and moved together as one wide row so drag-and-drop can hit-test across the
 * page boundary mid-swipe. Hand-rolled on reanimated + gesture-handler rather
 * than a pager library so it can share its pan gesture with page content
 * (see PagerGestureContext) and expose continuous progress (PagerNavContext)
 * to things like a parallax dot indicator.
 */
export function Pager({ pages }: PagerProps) {
  const { width } = useWindowDimensions();
  const currentPage = useUiStore((state) => state.currentPage);
  const setCurrentPage = useUiStore((state) => state.setCurrentPage);

  const translateX = useSharedValue(-currentPage * width);
  const startX = useSharedValue(0);
  // While pages are sliding, the neighbours are on screen too and keep their blur;
  // at rest only the current page blurs (see BlurActiveContext).
  const [moving, setMoving] = useState(false);
  const settle = useCallback((finished?: boolean) => {
    if (finished) setMoving(false);
  }, []);

  const commitPage = useCallback(
    (page: PageId) => {
      setCurrentPage(page);
    },
    [setCurrentPage],
  );

  const panGesture = useMemo(
    () =>
      Gesture.Pan()
        // Horizontal-only activation so vertical gestures inside a page (e.g. Tiles'
        // swipe-down-to-collapse-drawers) aren't swallowed by the outer pager.
        .activeOffsetX([-10, 10])
        .failOffsetY([-10, 10])
        .onStart(() => {
          startX.value = translateX.value;
          runOnJS(setMoving)(true);
        })
        .onUpdate((event) => {
          // One page per swipe: the drag can't travel past the neighbouring page.
          const minX = Math.max(-(PAGE_ORDER.length - 1) * width, startX.value - width);
          const maxX = Math.min(0, startX.value + width);
          translateX.value = Math.min(maxX, Math.max(minX, startX.value + event.translationX));
        })
        .onEnd((event) => {
          const pageWidth = width;
          const startPage = Math.round(-startX.value / pageWidth);
          let targetPage = Math.round(-translateX.value / pageWidth);

          // A flick always moves exactly one page from where the swipe started.
          if (Math.abs(event.velocityX) > SWIPE_VELOCITY_THRESHOLD) {
            targetPage = startPage + (event.velocityX < 0 ? 1 : -1);
          }
          targetPage = Math.min(startPage + 1, Math.max(startPage - 1, targetPage));
          targetPage = Math.min(PAGE_ORDER.length - 1, Math.max(0, targetPage));

          translateX.value = withSpring(-targetPage * pageWidth, SPRING_CONFIG, (finished) => {
            runOnJS(settle)(finished);
          });
          runOnJS(commitPage)(targetPage as PageId);
        }),
    [commitPage, settle, startX, translateX, width],
  );

  // Lets anything outside the gesture (e.g. Leaf's "add to tiles" jumping to Drawer)
  // move the pager by writing to uiStore — the gesture path also lands here since
  // it commits the same target, so this is a harmless no-op redundant spring then.
  useEffect(() => {
    const target = -currentPage * width;
    if (translateX.value === target) return;
    setMoving(true);
    translateX.value = withSpring(target, SPRING_CONFIG, (finished) => {
      runOnJS(settle)(finished);
    });
  }, [currentPage, translateX, width, settle]);

  const pageProgress = useDerivedValue(() => -translateX.value / width);

  const rowStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));

  const navContextValue = useMemo(() => ({ pageProgress, goToPage: commitPage }), [pageProgress, commitPage]);

  return (
    <PagerGestureContext.Provider value={panGesture}>
      <PagerNavContext.Provider value={navContextValue}>
        <GestureDetector gesture={panGesture}>
          <View style={styles.viewport}>
            <Animated.View style={[styles.row, { width: width * PAGE_ORDER.length }, rowStyle]}>
              {PAGE_ORDER.map((pageId) => (
                <View key={pageId} style={{ width }}>
                  <BlurActiveContext.Provider value={pageId === currentPage || (moving && Math.abs(pageId - currentPage) <= 1)}>
                    {pages[pageId]}
                  </BlurActiveContext.Provider>
                </View>
              ))}
            </Animated.View>
          </View>
        </GestureDetector>
      </PagerNavContext.Provider>
    </PagerGestureContext.Provider>
  );
}

const styles = StyleSheet.create({
  viewport: {
    flex: 1,
    overflow: 'hidden',
  },
  row: {
    flex: 1,
    flexDirection: 'row',
  },
});
