import { ChevronDown, ChevronRight, Power } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { BackHandler, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useStickyStripSpace } from '@/data/pinnedStripStore';
import { useRootStore, type RootCard } from '@/data/rootStore';
import { useUiStore } from '@/data/uiStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { PinnedRootCard } from '@/root/PinnedCardStrip';
import { cardTitle, WIDGETS } from '@/root/registry';
import { PAGE_GUTTER } from '@/consts/layout';
import { BlurOverlay, Surface } from '@/ui/Surface';
import { getHapticsCapabilities, haptics } from '@/utils/haptics';

/** The tap area around the faint grip on the left edge. */
const HANDLE_WIDTH = 24;
const HANDLE_HEIGHT = 96;
/** Rich-haptic phones get a few very faint clicks as the first cards land - never more than this many, and spaced so each is felt. */
const MAX_CLICKS = 3;
const FIRST_CLICK_MS = 140;
const CLICK_GAP_MS = 130;
/** The cards slide out of the edge one after another, this far apart (and go back a little quicker). */
const FLY_STAGGER_MS = 65;
const BACK_STAGGER_MS = 28;
const BACK_MS = 170;
const FLY_SPRING = { damping: 17, stiffness: 170, mass: 0.85 };
const EASE = Easing.bezier(0.2, 0, 0, 1);
/** Where the stack and the grip sit: down toward the bottom, above the chips and the bar. */
const BOTTOM_ROOM = 120;
/** The grip's centre this far above the room left for the bottom bar. */
const GRIP_LIFT = 110;
/** A card's heading is 26 (20 when compact); the title over a pinned strip is half that, in the same weight. */
const HEADING_SIZE = 26;
const HEADING_SIZE_COMPACT = 20;

/** What the menu lists: cards, and a header ahead of each group's cards. */
export type RootRow = RootCard | { header: string; count: number };

/**
 * Root's cards, one tap away from the left edge of Root, low down by the thumb: a faint bar on the edge. Tap it and
 * the screen frosts over and the cards slide out of the edge one by one, nearest the bottom first, each the width
 * of the screen; tap a card and Root scrolls there. Each row is
 * the card's pinned strip (live info at a glance, under the card's own title) or just its widget's name, as
 * Settings says. Only a faint grip is drawn while it's closed - nothing in the menu runs until it's opened.
 */
export function RootJumpMenu({ rows }: { rows: RootRow[] }) {
  const cards = rows.filter((row): row is RootCard => !('header' in row));
  const foldedGroups = useRootStore((state) => state.foldedGroups);
  const colors = useColors();
  const fonts = useFontFamily();
  const insets = useSafeAreaInsets();
  const stripSpace = useStickyStripSpace();
  const pinnedLook = useUiStore((state) => state.jumpPinnedLook);
  const compact = useUiStore((state) => state.compactCards);
  const { width, height } = useWindowDimensions();
  const [open, setOpen] = useState(false);
  // The rows exist from the first tap until they've flown back in (pinned strips fetch and tick, so not otherwise).
  const [listed, setListed] = useState(false);
  const unmount = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scrim = useSharedValue(0);
  const press = useSharedValue(0);
  const scroller = useRef<ScrollView>(null);
  const isOpen = useRef(false);
  const clicks = useRef<ReturnType<typeof setTimeout>[]>([]);

  const settle = useCallback(
    (next: boolean, count: number) => {
      if (unmount.current) clearTimeout(unmount.current);
      clicks.current.forEach(clearTimeout);
      clicks.current = [];
      if (next) setListed(true);
      else unmount.current = setTimeout(() => setListed(false), BACK_MS + count * BACK_STAGGER_MS + 80);
      scrim.value = withTiming(next ? 1 : 0, { duration: 220, easing: EASE });
      if (isOpen.current !== next) {
        isOpen.current = next;
        if (!getHapticsCapabilities().hasRichHaptics) {
          haptics.grow();
        } else if (next) {
          // A very faint click for each of the first few cards, one clearly after the other.
          for (let i = 0; i < Math.min(MAX_CLICKS, count); i++) clicks.current.push(setTimeout(() => haptics.hover(0.4), FIRST_CLICK_MS + i * CLICK_GAP_MS));
        }
      }
      setOpen(next);
    },
    [scrim],
  );

  useEffect(
    () => () => {
      if (unmount.current) clearTimeout(unmount.current);
      clicks.current.forEach(clearTimeout);
    },
    [],
  );

  // Back closes it before it leaves the page.
  useEffect(() => {
    if (!open) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      settle(false, cards.length);
      return true;
    });
    return () => sub.remove();
  }, [open, settle, cards.length]);

  // The cards going leaves nothing to jump to.
  useEffect(() => {
    if (cards.length === 0 && open) settle(false, 0);
  }, [cards.length, open, settle]);

  const scrimStyle = useAnimatedStyle(() => ({ opacity: scrim.value }));
  // The grip: faint, and it answers a touch (taller, brighter) so it reads as something to press.
  const gripStyle = useAnimatedStyle(() => ({
    opacity: interpolate(press.value, [0, 1], [0.4, 0.85]),
    transform: [{ scaleY: 1 + press.value * 0.3 }],
  }));

  if (cards.length === 0) return null;

  const jump = (card: RootCard) => {
    haptics.step();
    settle(false, cards.length);
    useRootStore.getState().setFocusCard(card.id);
  };

  // Rows run the width of the screen (the pinned strips full width), stacked up from the bottom.
  const panelWidth = width - PAGE_GUTTER * 2;
  const top = insets.top + stripSpace + 12;
  const bottom = insets.bottom + BOTTOM_ROOM;
  const labelSize = (compact ? HEADING_SIZE_COMPACT : HEADING_SIZE) / 2;

  return (
    <>
      {/* Behind the rows: the screen frosted and darkened (or lightened on a light theme); a tap on it closes the menu. */}
      <Animated.View style={[StyleSheet.absoluteFill, scrimStyle]} pointerEvents={open ? 'auto' : 'none'}>
        <BlurOverlay />
        <Pressable style={StyleSheet.absoluteFill} onPress={() => settle(false, cards.length)} />
      </Animated.View>

      {listed ? (
        <View style={[styles.rows, { top, bottom, left: PAGE_GUTTER, right: PAGE_GUTTER }]} pointerEvents="box-none">
          <ScrollView
            ref={scroller}
            // Nearest the bottom is the last card; a long list scrolls up from there.
            contentContainerStyle={styles.rowsContent}
            showsVerticalScrollIndicator={false}
            scrollEnabled={open}
            onContentSizeChange={() => scroller.current?.scrollToEnd({ animated: false })}
          >
            {rows.map((card, index) => {
              // The rows nearest the bottom - by the grip - leave first.
              const order = rows.length - 1 - index;
              if ('header' in card) {
                const folded = foldedGroups.includes(card.header);
                const Chevron = folded ? ChevronRight : ChevronDown;
                return (
                  <SlideRow key={`group:${card.header}`} order={order} open={open} distance={panelWidth + PAGE_GUTTER + 30} onPress={() => useRootStore.getState().toggleGroup(card.header)}>
                    <View style={styles.groupRow}>
                      <Chevron size={14} color={colors.onPageMuted} />
                      <Text style={[styles.groupLabel, { color: colors.onPageMuted, fontFamily: fonts.bold }]} numberOfLines={1}>
                        {card.header.toUpperCase()} · {card.count}
                      </Text>
                    </View>
                  </SlideRow>
                );
              }
              const def = WIDGETS[card.type];
              const asStrip = pinnedLook && !card.deactivated;
              return (
                <SlideRow key={card.id} order={order} open={open} distance={panelWidth + PAGE_GUTTER + 30} onPress={() => jump(card)}>
                  {asStrip ? (
                    <View style={styles.stripBlock}>
                      {/* Whose strip it is: the card's own title, half the heading's size and the same weight. */}
                      <Text style={[styles.stripTitle, { color: colors.onPage, fontFamily: fonts.heavy, fontSize: labelSize }]} numberOfLines={1}>
                        {cardTitle(card)}
                      </Text>
                      {/* The strip's own taps (it can have some) are held off: the row jumps to the card. */}
                      <View pointerEvents="none">
                        <PinnedRootCard cardId={card.id} />
                      </View>
                    </View>
                  ) : (
                    <Surface material="card" radius={18} style={styles.row}>
                      <def.Icon size={18} color={card.deactivated ? colors.textFaint : colors.text} />
                      <PlainTitle card={card} />
                      {card.deactivated ? <Power size={13} color={colors.textFaint} /> : <ChevronRight size={16} color={colors.textFaint} />}
                    </Surface>
                  )}
                </SlideRow>
              );
            })}
          </ScrollView>
        </View>
      ) : null}

      <Pressable
        style={[styles.handle, { top: height - insets.bottom - GRIP_LIFT - HANDLE_HEIGHT - 60 }]}
        onPress={() => settle(!open, cards.length)}
        onPressIn={() => {
          press.value = withTiming(1, { duration: 90 });
        }}
        onPressOut={() => {
          press.value = withTiming(0, { duration: 220 });
        }}
        hitSlop={{ right: 10, top: 8, bottom: 8 }}
      >
        <Animated.View style={[styles.grip, { backgroundColor: colors.onPageMuted }, gripStyle]} />
      </Pressable>
    </>
  );
}

function PlainTitle({ card }: { card: RootCard }) {
  const colors = useColors();
  const fonts = useFontFamily();
  return (
    <Text style={[styles.title, { color: card.deactivated ? colors.textFaint : colors.text, fontFamily: fonts.medium }]} numberOfLines={1}>
      {cardTitle(card)}
    </Text>
  );
}

/**
 * One row, sliding in from beyond the left edge when the menu opens (a spring, `order` rows after the middle one)
 * and back out when it closes; it dips a little under a finger.
 */
function SlideRow({ order, open, distance, onPress, children }: { order: number; open: boolean; distance: number; onPress: () => void; children: ReactNode }) {
  const fly = useSharedValue(0);
  const touch = useSharedValue(0);
  useEffect(() => {
    fly.value = open
      ? withDelay(order * FLY_STAGGER_MS, withSpring(1, FLY_SPRING))
      : withDelay(order * BACK_STAGGER_MS, withTiming(0, { duration: BACK_MS, easing: EASE }));
  }, [open, order, fly]);
  const style = useAnimatedStyle(() => ({
    opacity: interpolate(fly.value, [0, 0.25, 1], [0, 1, 1], 'clamp'),
    transform: [{ translateX: -(1 - fly.value) * distance }, { scale: (0.94 + 0.06 * fly.value) * (1 - touch.value * 0.04) }],
  }));
  return (
    <Animated.View style={[styles.fly, style]}>
      {children}
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={onPress}
        onPressIn={() => {
          touch.value = withSpring(1, { damping: 20, stiffness: 400 });
        }}
        onPressOut={() => {
          touch.value = withSpring(0, { damping: 14, stiffness: 300 });
        }}
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  handle: {
    position: 'absolute',
    left: 0,
    width: HANDLE_WIDTH,
    height: HANDLE_HEIGHT,
    justifyContent: 'center',
    paddingLeft: 5,
  },
  grip: {
    width: 4,
    height: 44,
    borderRadius: 2,
  },
  rows: {
    position: 'absolute',
  },
  rowsContent: {
    flexGrow: 1,
    justifyContent: 'flex-end',
    gap: 10,
  },
  fly: {
    borderRadius: 18,
  },
  groupRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: 6,
    paddingTop: 6,
  },
  groupLabel: {
    fontSize: 11,
    letterSpacing: 0.8,
  },
  stripBlock: {
    gap: 4,
  },
  stripTitle: {
    paddingLeft: 6,
    letterSpacing: -0.15,
    includeFontPadding: false,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    height: 52,
    paddingHorizontal: 16,
  },
  title: {
    flex: 1,
    fontSize: 15,
  },
});
