import { useNavigation } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';

import { DEFAULT_PAGE, PageId, PAGE_ORDER } from '@/consts/pages';
import { PagerGestureContext } from '@/context/PagerGestureContext';
import { useUiStore } from '@/data/uiStore';
import { useOnResume } from '@/hooks/usePageResume';
import { BlurActiveContext } from '@/ui/Surface';
import { haptics } from '@/utils/haptics';

// Slightly under-damped: pages land with a tiny overshoot and settle.
const SPRING_CONFIG = { damping: 24, stiffness: 260, mass: 0.9 };
const SWIPE_VELOCITY_THRESHOLD = 500;
/** How far past an end page a drag has to push before it bumps. */
const EDGE_BUMP_PX = 24;
/** Past an end page the row still gives: this much of the drag, up to a limit, then it springs back. */
const EDGE_GIVE = 0.2;
const EDGE_GIVE_MAX = 44;

interface PagerProps {
  pages: Record<PageId, React.ReactNode>;
}

/**
 * The 3-page horizontal pager: Root / Tiles / Drawer, all mounted simultaneously
 * and moved together as one wide row so drag-and-drop can hit-test across the
 * page boundary mid-swipe. Hand-rolled on reanimated + gesture-handler rather
 * than a pager library so it can share its pan gesture with page content
 * (see PagerGestureContext).
 */
export function Pager({ pages }: PagerProps) {
  const { width } = useWindowDimensions();
  const currentPage = useUiStore((state) => state.currentPage);
  const setCurrentPage = useUiStore((state) => state.setCurrentPage);

  const translateX = useSharedValue(-currentPage * width);
  const startX = useSharedValue(0);
  const lastNear = useSharedValue<number>(currentPage);
  // Set once a drag has pushed against the first or last page, so the bump comes once per drag.
  const edgeHit = useSharedValue(false);
  /** currentPage mirrored for the UI thread (the pan's cancel path needs it), and whether the pan took over the row. */
  const pageSV = useSharedValue<number>(currentPage);
  const panActive = useSharedValue(false);
  const setNearPage = useUiStore((state) => state.setNearPage);
  /**
   * The page the row last came to rest on (or is being dragged from). Blur runs
   * on it and its neighbours: whatever a swipe can bring on screen is already
   * blurring, so nothing turns on mid-slide, and the far page is turned off
   * (or on) only once the slide has settled.
   */
  const [restPage, setRestPage] = useState<number>(currentPage);
  const setSettledPage = useUiStore((state) => state.setSettledPage);
  /** Came to rest on `page`: blur follows, and so does page-bound work (see settledPage). */
  const settle = useCallback(
    (page: number) => {
      setRestPage(page);
      setSettledPage(page as PageId);
    },
    [setSettledPage],
  );

  /**
   * The page a swipe already sent its own spring to. The page change then
   * mustn't start another: that restarted the slide from standstill, throwing
   * away the flick's speed - every swipe felt heavy.
   */
  const swipedTo = useRef<number | null>(null);
  const commitSwipe = useCallback(
    (page: PageId) => {
      // Landing back on the page it started from: the page doesn't change, so the effect below won't run to put
      // nearPage back (a drag past halfway, flicked back, had moved it).
      if (useUiStore.getState().currentPage === page) {
        setNearPage(page);
        return;
      }
      swipedTo.current = page;
      setCurrentPage(page);
    },
    [setCurrentPage, setNearPage],
  );

  // Back (button or gesture) from Root / Drawer returns to Tiles; on Tiles it goes nowhere
  // (never leaves the launcher). Sheets and editors register their own handlers later, so
  // they still get back first. With another screen over home (Settings...), Back is that screen's: home stays mounted
  // under it, and after first-run setup this handler is newer than the router's, so it's asked first.
  const navigation = useNavigation();
  const currentPageRef = useRef(currentPage);
  currentPageRef.current = currentPage;
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!navigation.isFocused()) return false;
      if (currentPageRef.current !== DEFAULT_PAGE) setCurrentPage(DEFAULT_PAGE);
      return true;
    });
    return () => sub.remove();
  }, [setCurrentPage, navigation]);

  const panGesture = useMemo(
    () =>
      Gesture.Pan()
        // Horizontal-only activation so vertical gestures inside a page (e.g. Tiles'
        // swipe-down-to-collapse-drawers) aren't swallowed by the outer pager.
        .activeOffsetX([-10, 10])
        .failOffsetY([-10, 10])
        .onStart(() => {
          panActive.value = true;
          startX.value = translateX.value;
          edgeHit.value = false;
          lastNear.value = Math.round(-translateX.value / width);
          // Grabbed mid-slide: it rests (for blur) wherever it's grabbed.
          runOnJS(setRestPage)(Math.round(-translateX.value / width));
        })
        .onUpdate((event) => {
          // One page per swipe: the drag can't travel past the neighbouring page.
          const minX = Math.max(-(PAGE_ORDER.length - 1) * width, startX.value - width);
          const maxX = Math.min(0, startX.value + width);
          const wanted = startX.value + event.translationX;
          // Pulled past the first or last page: a soft bump (Microsoft's Collide), once.
          const end = -(PAGE_ORDER.length - 1) * width;
          const pastEdge = wanted > 0 || wanted < end;
          const over = wanted > 0 ? wanted : wanted < end ? wanted - end : 0;
          const give = Math.max(-EDGE_GIVE_MAX, Math.min(EDGE_GIVE_MAX, over * EDGE_GIVE));
          translateX.value = Math.min(maxX, Math.max(minX, wanted)) + give;
          if (pastEdge && !edgeHit.value && Math.abs(event.translationX) > EDGE_BUMP_PX) {
            edgeHit.value = true;
            runOnJS(haptics.collide)();
          }
          // Search follows the page past halfway, not the landing.
          const near = Math.round(-translateX.value / width);
          if (near !== lastNear.value) {
            lastNear.value = near;
            runOnJS(setNearPage)(near as PageId);
          }
        })
        .onEnd((event, success) => {
          // Also called when the touch was cancelled: onFinalize puts the row back, so don't commit a page here too.
          if (!success) return;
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
            if (finished) runOnJS(settle)(targetPage);
          });
          runOnJS(commitSwipe)(targetPage as PageId);
        })
        .onFinalize((_event, success) => {
          const wasActive = panActive.value;
          panActive.value = false;
          // A drag the system took away (touch cancelled, not released) isn't a swipe: the row would stay between
          // pages with nothing to finish it. Glide back to the page the store names.
          if (success || !wasActive) return;
          const page = pageSV.value;
          lastNear.value = page;
          runOnJS(setNearPage)(page as PageId);
          translateX.value = withSpring(-page * width, SPRING_CONFIG, (finished) => {
            if (finished) runOnJS(settle)(page);
          });
        }),
    [commitSwipe, settle, setNearPage, lastNear, edgeHit, startX, translateX, width, pageSV, panActive],
  );

  // Lets anything outside the gesture (e.g. Leaf's "add to tiles" jumping to Drawer)
  // move the pager by writing to uiStore - the gesture path also lands here since
  // it commits the same target, so this is a harmless no-op redundant spring then.
  useEffect(() => {
    const target = -currentPage * width;
    lastNear.value = currentPage;
    pageSV.value = currentPage;
    setNearPage(currentPage);
    // A swipe already springing there (with its own speed): leave it be.
    if (swipedTo.current === currentPage) {
      swipedTo.current = null;
      return;
    }
    swipedTo.current = null;
    if (translateX.value === target) {
      settle(currentPage);
      return;
    }
    translateX.value = withSpring(target, SPRING_CONFIG, (finished) => {
      if (finished) runOnJS(settle)(currentPage);
    });
  }, [currentPage, translateX, width, settle, lastNear, setNearPage, pageSV]);

  // Coming back from another app: a spring or drag cut off by the pause never finishes, leaving the
  // row parked between pages (or on another one) while the store - and so the dots, search and blur -
  // still name the old page. The store wins: drop whatever was running and sit exactly on its page.
  // Also on window focus (shade / dialog): the bar's mode and page-bound work follow nearPage / settledPage, so
  // those are recomputed from currentPage here too, whatever state a cut-off swipe left them in.
  useOnResume(() => {
    const page = currentPageRef.current;
    cancelAnimation(translateX);
    translateX.value = -page * width;
    lastNear.value = page;
    pageSV.value = page;
    swipedTo.current = null;
    setNearPage(page);
    settle(page);
  });

  const rowStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));

  return (
    <PagerGestureContext.Provider value={panGesture}>
      <GestureDetector gesture={panGesture}>
        <View style={styles.viewport}>
          <Animated.View style={[styles.row, { width: width * PAGE_ORDER.length }, rowStyle]}>
            {PAGE_ORDER.map((pageId) => (
              <View key={pageId} style={{ width }}>
                {/* Neighbours stay on even at rest: turning their blur on as a swipe began
                    restarted every blur on the incoming page in the swipe's first frames (a
                    stutter), and a swipe racing the last one's settle could switch it off
                    while still on screen (a card losing its background). */}
                <BlurActiveContext.Provider value={Math.abs(pageId - restPage) <= 1}>
                  {pages[pageId]}
                </BlurActiveContext.Provider>
              </View>
            ))}
          </Animated.View>
        </View>
      </GestureDetector>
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
