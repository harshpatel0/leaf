import { ChevronRight, Power } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { BackHandler, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useStickyStripSpace } from '@/data/pinnedStripStore';
import { useRootStore, type RootCard } from '@/data/rootStore';
import { usePagerGesture } from '@/context/PagerGestureContext';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { cardTitle, WIDGETS } from '@/root/registry';
import { Surface } from '@/ui/Surface';
import { haptics } from '@/utils/haptics';

const PANEL_WIDTH = 236;
/** Wide enough to catch a thumb, narrow enough to leave the card swipes alone. */
const HANDLE_WIDTH = 22;
const SLIDE_MS = 200;
const EASE = Easing.bezier(0.2, 0, 0, 1);

/**
 * A slide-out list of Root's cards, from a handle on the left edge: drag it out (or tap it), tap a card
 * and Root scrolls there. Root is the leftmost page, so a rightward drag from the edge has nothing else
 * to do - the pager's own swipe is held off while the handle is dragged.
 */
export function RootJumpMenu({ cards }: { cards: RootCard[] }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const insets = useSafeAreaInsets();
  const stripSpace = useStickyStripSpace();
  const { height } = useWindowDimensions();
  const pagerGesture = usePagerGesture();
  /** 0 = tucked away at the edge, 1 = fully out. */
  const progress = useSharedValue(0);
  const start = useSharedValue(0);
  const [open, setOpen] = useState(false);

  const settle = useCallback(
    (next: boolean) => {
      progress.value = withTiming(next ? 1 : 0, { duration: SLIDE_MS, easing: EASE });
      setOpen((was) => {
        if (was !== next) haptics.tick();
        return next;
      });
    },
    [progress],
  );

  // Back closes it before it leaves the page.
  useEffect(() => {
    if (!open) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      settle(false);
      return true;
    });
    return () => sub.remove();
  }, [open, settle]);

  // A page change (or the cards going) leaves nothing to jump to.
  useEffect(() => {
    if (cards.length === 0 && open) settle(false);
  }, [cards.length, open, settle]);

  let drag = Gesture.Pan()
    .activeOffsetX(8)
    .failOffsetY([-14, 14])
    .onStart(() => {
      start.value = progress.value;
    })
    .onUpdate((e) => {
      progress.value = Math.min(1, Math.max(0, start.value + e.translationX / PANEL_WIDTH));
    })
    .onEnd((e) => {
      const next = progress.value + e.velocityX / 4000 > 0.5;
      progress.value = withTiming(next ? 1 : 0, { duration: SLIDE_MS, easing: EASE });
      runOnJS(setOpen)(next);
    });
  if (pagerGesture) drag = drag.blocksExternalGesture(pagerGesture);
  const tap = Gesture.Tap().onEnd(() => runOnJS(settle)(!open));
  const gesture = Gesture.Exclusive(drag, tap);

  const panelStyle = useAnimatedStyle(() => ({ transform: [{ translateX: (progress.value - 1) * PANEL_WIDTH }] }));
  const scrimStyle = useAnimatedStyle(() => ({ opacity: progress.value * 0.35 }));
  const handleStyle = useAnimatedStyle(() => ({ opacity: 1 - progress.value }));

  if (cards.length === 0) return null;

  const jump = (card: RootCard) => {
    haptics.select();
    settle(false);
    useRootStore.getState().setFocusCard(card.id);
  };

  const top = insets.top + stripSpace + 12;
  const panelHeight = Math.min(height - top - insets.bottom - 96, cards.length * 52 + 28);

  return (
    <>
      {/* Behind the panel: a tap anywhere else closes it. */}
      <Animated.View style={[StyleSheet.absoluteFill, styles.scrim, scrimStyle]} pointerEvents={open ? 'auto' : 'none'}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => settle(false)} />
      </Animated.View>

      <GestureDetector gesture={gesture}>
        <Animated.View style={[styles.handle, { top: height / 2 - 40 }, handleStyle]}>
          <View style={[styles.grip, { backgroundColor: colors.onPageMuted }]} />
        </Animated.View>
      </GestureDetector>

      <Animated.View style={[styles.panel, { top, width: PANEL_WIDTH, height: panelHeight }, panelStyle]} pointerEvents={open ? 'auto' : 'none'}>
        <Surface material="card" radius={22} style={styles.surface}>
          <ScrollView contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}>
            {cards.map((card) => {
              const def = WIDGETS[card.type];
              return (
                <Pressable key={card.id} onPress={() => jump(card)} style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.tilePressed }]}>
                  <def.Icon size={18} color={card.deactivated ? colors.textFaint : colors.text} />
                  <Text
                    style={[styles.title, { color: card.deactivated ? colors.textFaint : colors.text, fontFamily: fonts.medium }]}
                    numberOfLines={1}
                  >
                    {cardTitle(card)}
                  </Text>
                  {card.deactivated ? <Power size={13} color={colors.textFaint} /> : <ChevronRight size={16} color={colors.textFaint} />}
                </Pressable>
              );
            })}
          </ScrollView>
        </Surface>
      </Animated.View>
    </>
  );
}

const styles = StyleSheet.create({
  scrim: {
    backgroundColor: '#000000',
  },
  handle: {
    position: 'absolute',
    left: 0,
    width: HANDLE_WIDTH,
    height: 80,
    justifyContent: 'center',
    paddingLeft: 4,
  },
  grip: {
    width: 4,
    height: 44,
    borderRadius: 2,
    opacity: 0.55,
  },
  panel: {
    position: 'absolute',
    left: 8,
  },
  surface: {
    flex: 1,
    overflow: 'hidden',
  },
  list: {
    paddingVertical: 8,
    paddingHorizontal: 6,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    height: 48,
    paddingHorizontal: 12,
    borderRadius: 14,
  },
  title: {
    flex: 1,
    fontSize: 15,
  },
});
