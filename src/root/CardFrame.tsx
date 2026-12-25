import { Archive, ArrowDown, ArrowRight, ArrowUp, Check, Maximize2, Minimize2, Pin, PinOff, Power, Settings, Trash2, X } from 'lucide-react-native';
import { memo, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { BackHandler, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import Animated, { Easing, interpolate, runOnJS, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming } from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { usePagerGesture } from '@/context/PagerGestureContext';
import { usePinnedStore } from '@/data/pinnedStore';
import { useRootStore, type RootCard } from '@/data/rootStore';
import { useUiStore } from '@/data/uiStore';
import { isExternal } from '@/external/store';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useNow } from '@/hooks/useNow';
import { activateCard, deactivateCard, setViewing, touchCard } from '@/root/cardActivity';
import { createFullPage, FullPageContext } from '@/root/fullPage';
import { isNavigating } from '@/root/widgets/gps/nav/navStore';
import { toast } from '@/ui/toast';
import { CARD_HOLD_CLAIM_MS, CardGestureContext, CardHoldGuardContext } from '@/root/CardGestureContext';
import { UpsideDownContext } from '@/root/UpsideDownContext';
import { LIVE_CARD_TYPES } from '@/live/ownLiveUpdates';
import { ExpandVeil } from '@/root/ExpandVeil';
import { isHalf, usePairStore } from '@/root/halfPairs';
import { supportsHalf } from '@/root/halfSupport';
import { WidthRow } from '@/root/WidthRow';
import { cardName, cardTitle, defaultCardTitle, WIDGETS } from '@/root/registry';
import { Chip, ChipRow, SettingRow, SmallButton, useSaveOnClose } from '@/root/settingsParts';
import { Portal } from '@/ui/Portal';
import { retireCard } from '@/root/retireCard';
import { OnCardContext, PressableSurface, Surface, SurfaceFill } from '@/ui/Surface';
import { formatStamp } from '@/utils/formatTime';
import { PinGhost, Shake } from '@/ui/micro';
import { haptics } from '@/utils/haptics';

const ACTION_COUNT = 4;
/** One column of actions (the card is tall enough for all four). */
const SINGLE_COLUMN_WIDTH = 60;
/** Each column when they wrap into several. */
const COLUMN_WIDTH = 46;
const ACTION_ROW = 40;
/** The shortest a row of actions may get before another column is added instead. */
const MIN_ACTION_ROW = 32;
const STAMP_SPACE = 22;
/** Deleting: the frost washes over, the card slides off, then its space closes. */
const REMOVE_VEIL_MS = 200;
const REMOVE_SLIDE_MS = 280;
const REMOVE_CLOSE_MS = 220;
/**
 * Expanding / collapsing a card: its height is a spring - a hair under critically damped, so it
 * settles with a touch of life, never wobbles - and retargets smoothly (keeping its speed) if the
 * content changes mid-move. The arrow and the content's settle ride springs of their own.
 */
const BODY_SPRING = { duration: 540, dampingRatio: 0.9 };
const ARROW_SPRING = { duration: 420, dampingRatio: 0.78 };
const SETTLE_SPRING = { duration: 480, dampingRatio: 0.95 };
/** Whether a tab's hold claimed the touch a moment ago (a module-level worklet, so the gesture callback stays free of impure calls). */
function claimedByTab(stampedAt: number): boolean {
  'worklet';
  return Date.now() - stampedAt < CARD_HOLD_CLAIM_MS;
}

/** Holding a card this long opens its actions. */
const CARD_HOLD_MS = 420;

/**
 * Ratio's Root card: surface panel, big heavy title with →/↓ to collapse or
 * expand, widget body, and a faint "20:50, 25min ago" stamp beneath.
 *
 * Swipe right anywhere on the card (not on its interactive parts) - or hold
 * it - for its actions down its left side: pin, full screen, settings,
 * delete. They fit the card's height as it is now: one column when there's
 * room, wrapping into more columns for a short (collapsed) card. Rightward, because leftward is how you page back to Tiles. Settings
 * open inside the card itself; full screen gives the widget the whole display.
 */
export const CardFrame = memo(function CardFrame({ card, fill = false, capped = false }: { card: RootCard; fill?: boolean; capped?: boolean }) {
  const def = WIDGETS[card.type];
  const colors = useColors();
  const fonts = useFontFamily();
  const now = useNow();
  const pagerGesture = usePagerGesture();
  const { setCollapsed, updateCardData } = useRootStore.getState();
  const isPinned = usePinnedStore((state) => state.items.some((item) => item.kind === 'card' && item.cardId === card.id));
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [ghostRun, setGhostRun] = useState(0);
  const [shakeRun, setShakeRun] = useState(0);
  const endGhost = useCallback(() => setGhostRun(0), []);
  const [isOpen, setIsOpen] = useState(false);
  // A half card's row goes full width while its settings are open, which remounts it: the store remembers they were open.
  const [showSettings, setShowSettings] = useState(() => usePairStore.getState().settingsFor === card.id);
  useEffect(() => {
    if (!showSettings) return;
    usePairStore.setState({ settingsFor: card.id });
  }, [showSettings, card.id]);
  const closeSettings = () => {
    setShowSettings(false);
    if (usePairStore.getState().settingsFor === card.id) usePairStore.setState({ settingsFor: null });
  };
  const [settingsFull, setSettingsFull] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  // Holding it full screen is use, so the idle timer leaves it be.
  useEffect(() => {
    if (!fullscreen) return;
    setViewing(card.id, true);
    return () => setViewing(card.id, false);
  }, [fullscreen, card.id]);

  const offset = useSharedValue(0);
  const start = useSharedValue(0);

  // Fit the actions to the card's current height: as many rows as fit, then more columns.
  const [cardHeight, setCardHeight] = useState(0);
  // In a row with an Android widget, the row can be capped: the card's height, and what its content needs.
  const [rowCapHeight, setRowCapHeight] = useState(0);
  const [bodyHeight, setBodyHeight] = useState(0);
  // Cards that ask a web source have a fifth action: switch off.
  const actionCount = def.polls ? ACTION_COUNT + 1 : ACTION_COUNT;
  // Even layouts only: one column, a 2-row grid, or (very short) one row.
  const fit = cardHeight > 0 ? Math.floor(cardHeight / MIN_ACTION_ROW) : actionCount;
  const rows = fit >= actionCount ? actionCount : fit >= 2 ? 2 : 1;
  const columns = Math.ceil(actionCount / rows);
  const rowHeight = cardHeight > 0 ? Math.min(ACTION_ROW, cardHeight / rows) : ACTION_ROW;
  const columnWidth = columns === 1 ? SINGLE_COLUMN_WIDTH : COLUMN_WIDTH;
  const actionsWidth = columns * columnWidth;
  const openWidth = useSharedValue(actionsWidth);
  useEffect(() => {
    openWidth.value = actionsWidth;
    // Open and the card changed height: slide to the new width. Not while closing - 
    // tapping Settings closes the actions and changes the card's height at once, and
    // chasing the new width then slid them back out with nothing to close them.
    if (isOpen && offset.value > 0) offset.value = withTiming(actionsWidth, { duration: 160 });
  }, [actionsWidth, openWidth, offset, isOpen]);

  const close = useCallback(() => {
    offset.value = withTiming(0, { duration: 160 });
    setConfirmDelete(false);
    setIsOpen(false);
  }, [offset]);

  const onOpened = useCallback((open: boolean) => {
    setIsOpen(open);
    // A slight ping as the actions come out.
    if (open) haptics.grow();
    else setConfirmDelete(false);
  }, []);

  let swipe = Gesture.Pan()
    .failOffsetY([-12, 12])
    .onStart(() => {
      start.value = offset.value;
    })
    .onUpdate((e) => {
      offset.value = Math.min(openWidth.value + 16, Math.max(0, start.value + e.translationX));
    })
    .onEnd(() => {
      const open = offset.value > openWidth.value * 0.55;
      offset.value = withTiming(open ? openWidth.value : 0, { duration: 160 });
      runOnJS(onOpened)(open);
    });
  // Closed: only a rightward swipe opens it, so a leftward one still pages to
  // Tiles. Open: either direction drags it (left closes it).
  swipe = isOpen ? swipe.activeOffsetX([-12, 12]) : swipe.activeOffsetX(12).failOffsetX(-12);
  if (pagerGesture) swipe = swipe.blocksExternalGesture(pagerGesture);

  // Or hold the card: Android's edge-swipe back gesture can get in the way of
  // swiping, so a long-press opens the same actions.
  // A tab on the card with a hold of its own (its menu) raises this while it's touched: the card's hold then stands down.
  const holdGuard = useSharedValue(0);
  const hold = Gesture.LongPress()
    .minDuration(CARD_HOLD_MS)
    .enabled(!isOpen)
    .onStart(() => {
      if (claimedByTab(holdGuard.value)) return;
      offset.value = withTiming(openWidth.value, { duration: 160 });
      runOnJS(onOpened)(true);
    });
  const cardGesture = Gesture.Race(swipe, hold);

  // --- deleting: blur over, slide off to the right, then the gap closes ---
  const { width: screenWidth } = useWindowDimensions();
  const [removing, setRemoving] = useState(false);
  // Deleted from full screen: it closes as the card slides away.
  useEffect(() => {
    if (removing) setFullscreen(false);
  }, [removing]);
  /** 1 while it's on its way out (hides the actions). */
  const leaving = useSharedValue(0);
  /** The frost washing over it as it goes. */
  const removeVeil = useSharedValue(0);
  /** The whole card's height, collapsed after it's gone (-1: natural). */
  const wrapHeight = useSharedValue(-1);
  const wrapMeasured = useSharedValue(0);
  const wrapStyle = useAnimatedStyle(() =>
    wrapHeight.value === -1 ? { height: 'auto', opacity: 1 } : { height: wrapHeight.value, opacity: 0 },
  );
  const removeVeilStyle = useAnimatedStyle(() => ({ opacity: removeVeil.value }));

  const cardStyle = useAnimatedStyle(() => ({ transform: [{ translateX: offset.value }] }));
  const actionsStyle = useAnimatedStyle(() => ({
    opacity: leaving.value ? 0 : Math.min(1, offset.value / openWidth.value),
  }));

  const togglePin = () => {
    // A drive being guided stays on Root: the GPS card can't be pinned until it ends.
    if (card.type === 'gps' && !isPinned && isNavigating()) {
      toast('Can’t pin the GPS card while it’s navigating');
      close();
      return;
    }
    const target = { kind: 'card', cardId: card.id } as const;
    const store = usePinnedStore.getState();
    // Pinning: a little ghost of it flies off toward Tiles.
    if (!isPinned) setGhostRun((n) => n + 1);
    // Pinning a switched-off card turns it on first (a pin of an off card would draw nothing).
    if (!isPinned && card.deactivated) activateCard(card);
    touchCard(card.id);
    if (isPinned) store.unpinTarget(target);
    else store.pin(target);
    close();
  };

  const remove = () => {
    if (!confirmDelete) {
      setShakeRun((n) => n + 1);
      setConfirmDelete(true);
      return;
    }
    haptics.success();
    setRemoving(true);
    setIsOpen(false);
    leaving.value = 1;
    removeVeil.value = withTiming(1, { duration: REMOVE_VEIL_MS });
    offset.value = withTiming(screenWidth + 40, { duration: REMOVE_SLIDE_MS, easing: Easing.in(Easing.cubic) }, (finished) => {
      if (!finished) return;
      // Gone: close the gap so the cards below move up, then really delete it.
      wrapHeight.value = wrapMeasured.value;
      wrapHeight.value = withTiming(0, { duration: REMOVE_CLOSE_MS, easing: Easing.bezier(0.2, 0, 0, 1) }, (closed) => {
        if (closed) runOnJS(finishRemove)();
      });
    });
  };

  const finishRemove = () => retireCard(card);

  const update = (patch: Record<string, unknown>) => updateCardData(card.id, patch);
  const expanded = !card.collapsed;
  // Settings → Compact Root cards: less padding, a smaller title.
  const compact = useUiStore((state) => state.compactCards);
  // Each expand / collapse replays the veil (and the Focus shine) over the card.
  const [veilRun, setVeilRun] = useState(0);

  // --- The body's height, animated between collapsed and expanded so the cards around it move. ---
  // Once measured, the content is laid out on its own (absolutely) and the body's height is
  // always explicit: the content's measured height when settled, the animated one while
  // resizing. Letting it size itself mid-change gave one frame at the wrong size (the bounce),
  // and clamped the measurement to the old height. Decisions live in plain refs: reading
  // shared values back on the JS side can be stale.
  /** The content's measured height. */
  const contentHeight = useSharedValue(0);
  /** Animated height while resizing; -1 when settled. */
  const animHeight = useSharedValue(-1);
  /** Measured at least once (until then it sizes itself, like any view). */
  const measuredOnce = useSharedValue(false);
  const [measured, setMeasured] = useState(false);
  const lastHeight = useRef(0);
  const resizing = useRef(false);
  const waitingForLayout = useRef(false);
  const resizeGeneration = useRef(0);

  const finishResize = useCallback((g: number) => {
    if (g === resizeGeneration.current) resizing.current = false;
  }, []);
  const resizeTo = useCallback(
    (h: number, g: number) => {
      animHeight.value = withSpring(h, BODY_SPRING, (finished) => {
        if (!finished) return;
        animHeight.value = -1;
        runOnJS(finishResize)(g);
      });
    },
    [animHeight, finishResize],
  );
  const bodyStyle = useAnimatedStyle(() => {
    if (animHeight.value !== -1) return { height: animHeight.value };
    return { height: measuredOnce.value ? contentHeight.value : 'auto' };
  });
  const onBodyLayout = (e: LayoutChangeEvent) => {
    const h = e.nativeEvent.layout.height;
    if (h <= 0) return;
    const before = lastHeight.current;
    const changed = h !== before;
    lastHeight.current = h;
    setBodyHeight(h);
    contentHeight.value = h;
    if (!measured) {
      measuredOnce.value = true;
      setMeasured(true);
    }
    if (waitingForLayout.current) {
      waitingForLayout.current = false;
      resizeTo(h, resizeGeneration.current);
    } else if (resizing.current && changed) {
      // Still resizing and the content moved again (data arrived): aim there instead.
      resizeTo(h, resizeGeneration.current);
    } else if (changed && measured && before > 0 && isExternal(card)) {
      // A server's or an app's card can be any height after each answer: ease there, so what's below doesn't jump.
      resizeGeneration.current += 1;
      resizing.current = true;
      animHeight.value = before;
      resizeTo(h, resizeGeneration.current);
    }
  };

  // The arrow turns from → to ↓ as it opens (and back).
  const turn = useSharedValue(expanded ? 1 : 0);
  useEffect(() => {
    turn.value = withSpring(expanded ? 1 : 0, ARROW_SPRING);
  }, [expanded, turn]);
  const arrowStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value * 90}deg` }] }));

  // The content settles into the new size: opening, it drops in from a little above and comes up from
  // dim; closing, it lifts a hair. A spring after the frost has bloomed, so it arrives through the veil.
  const settle = useSharedValue(1);
  const settleDirection = useSharedValue(1);
  const settleStyle = useAnimatedStyle(() => ({
    opacity: interpolate(settle.value, [0, 1], [0.45, 1], 'clamp'),
    transform: [{ translateY: (1 - settle.value) * -9 * settleDirection.value }],
  }));

  const toggleExpanded = () => {
    haptics.grow();
    setVeilRun((n) => n + 1);
    // Opening (the card is closed now) the content drops in from above; closing it lifts.
    settleDirection.value = expanded ? -0.45 : 1;
    settle.value = 0;
    settle.value = withDelay(60, withSpring(1, SETTLE_SPRING));
    // Hold the current height; the content's new layout then sets where it goes.
    if (measured && lastHeight.current > 0) {
      resizeGeneration.current += 1;
      const g = resizeGeneration.current;
      // Mid-resize it's already animating from where it is; otherwise start from the settled height.
      if (!resizing.current) animHeight.value = lastHeight.current;
      resizing.current = true;
      waitingForLayout.current = true;
      // Same height either way (no new layout comes): let go.
      setTimeout(() => {
        if (g !== resizeGeneration.current || !waitingForLayout.current) return;
        waitingForLayout.current = false;
        resizing.current = false;
        animHeight.value = -1;
      }, 400);
    }
    touchCard(card.id);
    setCollapsed(card.id, expanded);
  };
  const title = cardTitle(card);
  // Half a row wide (and not full screen): the widget lays itself out narrow, and the title shrinks to fit.
  const narrow = supportsHalf(card) && isHalf(card);
  const switchOff = () => {
    close();
    setFullscreen(false);
    // Folds up first, then goes off, so the height eases like any collapse.
    if (expanded) toggleExpanded();
    deactivateCard(card);
  };
  const turnOn = () => {
    haptics.step();
    activateCard(card);
  };

  const actions: { key: string; onPress: () => void; icon: React.ReactNode }[] = [
    {
      key: 'pin',
      onPress: togglePin,
      icon: isPinned ? <PinOff size={21} color={colors.accent} /> : <Pin size={21} color={colors.onPage} />,
    },
    {
      key: 'fullscreen',
      onPress: () => {
        close();
        if (card.deactivated) activateCard(card);
        setFullscreen(true);
      },
      icon: <Maximize2 size={21} color={colors.onPage} />,
    },
    {
      key: 'settings',
      onPress: () => {
        close();
        setShowSettings(true);
      },
      icon: <Settings size={21} color={colors.onPage} />,
    },
    ...(def.polls
      ? [
          {
            key: 'power',
            onPress: card.deactivated ? () => { close(); turnOn(); } : switchOff,
            icon: <Power size={21} color={card.deactivated ? colors.accent : colors.onPage} />,
          },
        ]
      : []),
    {
      key: 'delete',
      onPress: remove,
      icon: (
        <Shake run={shakeRun}>
          {card.type === 'android' ? <Trash2 size={21} color={confirmDelete ? colors.danger : colors.onPage} /> : <Archive size={21} color={confirmDelete ? colors.danger : colors.onPage} />}
        </Shake>
      ),
    },
  ];
  // The same actions, along the top of the card when it's full screen (beside the X).
  const fullActions: { key: string; onPress: () => void; icon: React.ReactNode }[] = [
    {
      key: 'pin',
      onPress: togglePin,
      icon: isPinned ? <PinOff size={18} color={colors.accent} /> : <Pin size={18} color={colors.text} />,
    },
    {
      key: 'settings',
      onPress: () => setSettingsFull(true),
      icon: <Settings size={18} color={colors.text} />,
    },
    ...(def.polls
      ? [
          {
            key: 'power',
            onPress: card.deactivated ? turnOn : switchOff,
            icon: <Power size={18} color={card.deactivated ? colors.accent : colors.text} />,
          },
        ]
      : []),
    {
      key: 'delete',
      onPress: remove,
      icon: (
        <Shake run={shakeRun}>
          {card.type === 'android' ? <Trash2 size={18} color={confirmDelete ? colors.danger : colors.text} /> : <Archive size={18} color={confirmDelete ? colors.danger : colors.text} />}
        </Shake>
      ),
    },
  ];
  const header = (
    <Pressable onPress={toggleExpanded} hitSlop={6} style={styles.header}>
      <Text style={[styles.title, (compact || narrow) && styles.titleCompact, { color: colors.text, fontFamily: fonts.heavy }]} numberOfLines={1}>
        {title}
      </Text>
      <Animated.View style={arrowStyle}>
        <ArrowRight size={compact || narrow ? 20 : 24} color={colors.text} strokeWidth={2.6} />
      </Animated.View>
    </Pressable>
  );

  // Capped by an Android widget beside it and taller than that: the content scrolls inside the card.
  const verticalPad = compact ? 24 : 36;
  // Only a Leaf card in a capped row: an Android widget's own card never scrolls (its padding can be removed, which this
  // arithmetic doesn't know - it once made such cards collapse to nothing).
  // Beside another half card, an open card takes the row's height; a collapsed one keeps its own small height at the top.
  const stretch = fill && expanded;
  const scrolls = capped && stretch && card.type !== 'android' && rowCapHeight > 0 && bodyHeight + verticalPad > rowCapHeight + 1;
  // An Android widget's own look (its settings): what frames it, and padding taken off. The body gives its title the padding back.
  const widgetLook = card.data as { frame?: string; flushLeft?: boolean; flushRight?: boolean; flushBottom?: boolean };
  const frame = card.type === 'android' ? (widgetLook.frame ?? 'card') : 'card';
  const backdropOn = !!card.data.backdrop && !showSettings && !card.deactivated;
  const widgetShowing = card.type === 'android' && !showSettings && !card.deactivated;
  const padOverride =
    widgetShowing && frame === 'none'
      ? styles.cardBare
      : widgetShowing && expanded
        ? {
            ...(widgetLook.flushLeft ? { paddingLeft: 0 } : null),
            ...(widgetLook.flushRight ? { paddingRight: 0 } : null),
            ...(widgetLook.flushBottom ? { paddingBottom: 0 } : null),
          }
        : undefined;

  return (
    <Animated.View
      style={[styles.wrap, stretch && styles.grow, wrapStyle]}
      pointerEvents={removing ? 'none' : 'auto'}
      onLayout={(e: LayoutChangeEvent) => {
        if (wrapHeight.value === -1) wrapMeasured.value = e.nativeEvent.layout.height;
      }}
    >
      <Animated.View style={[styles.actions, { width: actionsWidth }, actionsStyle]} pointerEvents={isOpen ? 'auto' : 'none'}>
        {chunk(actions, rows).map((column, c) => (
          <View key={c} style={[styles.actionColumn, { width: columnWidth }]}>
            {column.map((action) => (
              <ActionIcon key={action.key} onPress={action.onPress} height={rowHeight} width={columnWidth}>
                {action.icon}
              </ActionIcon>
            ))}
          </View>
        ))}
      </Animated.View>

      <GestureDetector gesture={cardGesture}>
        <Animated.View style={[cardStyle, stretch && styles.grow]}>
          <CardShell
            framed={frame !== 'none'}
            material={frame === 'inset' ? 'inset' : 'card'}
            radius={compact ? 18 : 22}
            style={[styles.card, compact && styles.cardCompact, padOverride, stretch && styles.grow]}
            // Past the height where all four actions fit in one column, the exact height doesn't
            // matter - capped, so a card animating open doesn't re-render every frame.
            onLayout={(e: LayoutChangeEvent) => {
              setCardHeight(Math.min(actionCount * ACTION_ROW, Math.round(e.nativeEvent.layout.height)));
              // Collapsed (or alone): no row height to measure against, so nothing can scroll or be squeezed.
              setRowCapHeight(stretch ? Math.round(e.nativeEvent.layout.height) : 0);
            }}
          >
            {backdropOn && def.Backdrop ? (
              <View style={[StyleSheet.absoluteFill, { borderRadius: compact ? 18 : 22, overflow: 'hidden' }]} pointerEvents="none">
                <def.Backdrop card={card} blur={expanded ? BACKDROP_BLUR : 0} />
                <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.backgroundSolid, opacity: 0.3 }]} />
              </View>
            ) : null}
            <OnCardContext.Provider value>
            <BodyScroll on={scrolls} minHeight={Math.max(0, rowCapHeight - verticalPad)}>
            <Animated.View style={bodyStyle}>
            <Animated.View style={[measured ? styles.bodyFree : undefined, settleStyle]} onLayout={onBodyLayout}>
            <CardGestureContext.Provider value={swipe}>
            <CardHoldGuardContext.Provider value={holdGuard}>
              {showSettings ? (
                <CardSettings
                  card={card}
                  title={title}
                  update={update}
                  expanded={false}
                  onToggleExpanded={() => setSettingsFull(true)}
                  onDone={closeSettings}
                />
              ) : card.deactivated ? (
                // Not mounted at all: nothing of the widget fetches, polls or ticks while it's off.
                <SwitchedOff header={header} onTurnOn={turnOn} />
              ) : (
                <def.Body
                  card={card}
                  expanded={expanded}
                  fullscreen={false}
                  narrow={narrow}
                  header={header}
                  update={update}
                  toggleExpanded={toggleExpanded}
                  openFullscreen={() => setFullscreen(true)}
                  openSettings={() => setShowSettings(true)}
                />
              )}
            </CardHoldGuardContext.Provider>
            </CardGestureContext.Provider>
            </Animated.View>
            </Animated.View>
            </BodyScroll>
            </OnCardContext.Provider>
            <ExpandVeil run={veilRun} expanding={expanded} />
            {/* While open, a tap anywhere on the card closes it instead of reaching the widget. */}
            {isOpen ? <Pressable style={StyleSheet.absoluteFill} onPress={close} /> : null}
            {removing ? (
              <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, removeVeilStyle]}>
                <SurfaceFill material="card" />
              </Animated.View>
            ) : null}
          </CardShell>
          {frame === 'none' && !confirmDelete ? null : (
            <Text style={[styles.stamp, { color: confirmDelete ? colors.danger : colors.onPageFaint, fontFamily: fonts.regular }]}>
              {confirmDelete ? card.type === 'android' ? 'Tap the bin again to remove it' : 'Tap the archive again to remove it - its data is kept' : formatStamp(card.updatedAt, now)}
            </Text>
          )}
        </Animated.View>
      </GestureDetector>

      {ghostRun > 0 ? <PinGhost key={ghostRun} title={title} onDone={endGhost} /> : null}
      <FullscreenCard
        card={card}
        actions={fullActions}
        visible={fullscreen}
        onClose={() => {
          setFullscreen(false);
          // Archive tapped once in here doesn't count as the first of two taps later.
          setConfirmDelete(false);
          def.onFullscreenClose?.(card, update);
        }}
      />
      <FullscreenShell visible={settingsFull} onClose={() => setSettingsFull(false)} showClose={false}>
        <CardSettings
          card={card}
          title={title}
          update={update}
          expanded
          onToggleExpanded={() => setSettingsFull(false)}
          onDone={() => {
            setSettingsFull(false);
            closeSettings();
          }}
        />
      </FullscreenShell>
    </Animated.View>
  );
});

/** The card's content, scrollable when it has to be (it's taller than the row it shares allows). */
function BodyScroll({ on, minHeight, children }: { on: boolean; minHeight: number; children: React.ReactNode }) {
  if (!on) return <>{children}</>;
  return (
    <ScrollView style={[styles.fill, { minHeight }]} nestedScrollEnabled showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
  );
}

/** The card's body: a Surface (card or inset), or - for a widget with no frame - a bare clip with nothing painted behind it. */
function CardShell({
  framed,
  material,
  radius,
  style,
  onLayout,
  children,
}: {
  framed: boolean;
  material: 'card' | 'inset';
  radius: number;
  style: StyleProp<ViewStyle>;
  onLayout: (e: LayoutChangeEvent) => void;
  children: React.ReactNode;
}) {
  if (framed) {
    return (
      <Surface material={material} radius={radius} style={style} onLayout={onLayout}>
        {children}
      </Surface>
    );
  }
  return (
    <View style={[{ borderRadius: radius, overflow: 'hidden' }, style]} onLayout={onLayout}>
      {children}
    </View>
  );
}

/** What a switched-off card shows: its title, that it's off, and a way back on. */
function SwitchedOff({ header, onTurnOn }: { header: React.ReactNode; onTurnOn: () => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  return (
    <View style={styles.off}>
      <View style={styles.fill}>
        {header}
        <Text style={[styles.offNote, { color: colors.textFaint, fontFamily: fonts.regular }]}>Off · not updating · expand to turn on</Text>
      </View>
      <SmallButton onPress={onTurnOn}>
        <Power size={16} color={colors.text} />
      </SmallButton>
    </View>
  );
}

/** Splits the actions into columns of `rows` each (filled top to bottom, then the next column). */
function chunk<T>(items: T[], rows: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += rows) out.push(items.slice(i, i + rows));
  return out;
}

function ActionIcon({
  children,
  onPress,
  height,
  width,
}: {
  children: React.ReactNode;
  onPress: () => void;
  height: number;
  width: number;
}) {
  return (
    <Pressable onPress={onPress} hitSlop={2} style={[styles.action, { height, width }]}>
      {children}
    </Pressable>
  );
}

/**
 * The card's own settings, shown in place of its content: position, then
 * whatever the widget adds. ⤢ opens them out to the whole screen for widgets
 * with a lot to set (cities, calendars, feeds).
 */
function CardSettings({
  card,
  title,
  update,
  expanded,
  onToggleExpanded,
  onDone,
}: {
  card: RootCard;
  title: string;
  update: (patch: Record<string, unknown>) => void;
  expanded: boolean;
  /** Left out (with onDone), the header has no buttons: the pane stands on its own, as in Settings → Manage cards. */
  onToggleExpanded?: () => void;
  onDone?: () => void;
}) {
  const def = WIDGETS[card.type];
  const colors = useColors();
  const fonts = useFontFamily();
  const index = useRootStore((state) => state.cards.findIndex((c) => c.id === card.id));
  const count = useRootStore((state) => state.cards.length);
  const moveCard = useRootStore((state) => state.moveCard);
  const upsideDown = useContext(UpsideDownContext);
  const first = index <= 0;
  const last = index >= count - 1;
  // Half width (inline, not the full-screen pane): two sub pages inside the card.
  const split = isHalf(card) && !expanded;
  const [tab, setTab] = useState<'card' | 'widget'>('card');
  const positionRow = (
    <SettingRow label="Position">
      <SmallButton disabled={upsideDown ? last : first} onPress={() => moveCard(card.id, upsideDown ? 1 : -1)}>
        <ArrowUp size={16} color={colors.text} />
      </SmallButton>
      <SmallButton disabled={upsideDown ? first : last} onPress={() => moveCard(card.id, upsideDown ? -1 : 1)}>
        <ArrowDown size={16} color={colors.text} />
      </SmallButton>
    </SettingRow>
  );

  return (
    <View style={styles.settings}>
      <View style={styles.settingsHeader}>
        <Text style={[expanded ? styles.fullTitle : styles.title, styles.settingsTitle, { color: colors.text, fontFamily: fonts.heavy }]} numberOfLines={1}>
          {title}
        </Text>
        {onToggleExpanded ? (
          <PressableSurface material="inset" radius={17} onPress={onToggleExpanded} hitSlop={8} style={styles.done}>
            {expanded ? <Minimize2 size={17} color={colors.text} /> : <Maximize2 size={17} color={colors.text} />}
          </PressableSurface>
        ) : null}
        {onDone ? (
          <PressableSurface material="accent" radius={17} onPress={onDone} hitSlop={8} style={styles.done}>
            <Check size={18} color={colors.accentInk} strokeWidth={2.6} />
          </PressableSurface>
        ) : null}
      </View>

      {split ? (
        <>
          {/* Half width: width and position stay out here; the rest is two sub pages. */}
          <WidthRow card={card} update={update} />
          {positionRow}
          {def.Settings ? (
            <View style={styles.subTabs}>
              <Chip label="Card" selected={tab === 'card'} onPress={() => setTab('card')} />
              <Chip label="Widget" selected={tab === 'widget'} onPress={() => setTab('widget')} />
            </View>
          ) : null}
          {tab === 'card' || !def.Settings ? (
            <>
              <NameRow card={card} update={update} />
              <GroupRow card={card} />
              {LIVE_CARD_TYPES.has(card.type) ? <LiveNotifyRow card={card} update={update} /> : null}
              {def.polls ? <AutoPauseRow card={card} update={update} /> : null}
            </>
          ) : (
            <def.Settings card={card} update={update} expanded={expanded} onDone={onDone} />
          )}
        </>
      ) : (
        <>
          <NameRow card={card} update={update} />
          <GroupRow card={card} />
          {positionRow}
          <WidthRow card={card} update={update} />
          {LIVE_CARD_TYPES.has(card.type) ? <LiveNotifyRow card={card} update={update} /> : null}
          {def.polls ? <AutoPauseRow card={card} update={update} /> : null}
          {def.Settings ? <def.Settings card={card} update={update} expanded={expanded} onDone={onDone} /> : null}
        </>
      )}
    </View>
  );
}

/** A card's settings pane on its own (Settings → Manage cards), the same one its cog opens on Root. */
export function CardSettingsPane({ card }: { card: RootCard }) {
  const updateCardData = useRootStore((state) => state.updateCardData);
  return (
    <CardSettings
      card={card}
      title={cardTitle(card)}
      update={(patch) => updateCardData(card.id, patch)}
      expanded
    />
  );
}

/**
 * What you call this card - any card can be named, so two of a kind (a
 * "Work" and a "Uni" commute, two news feeds) are told apart. Cleared, it
 * goes back to the widget's own title.
 */
function NameRow({ card, update }: { card: RootCard; update: (patch: Record<string, unknown>) => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const saved = cardName(card);
  const [text, setText] = useState(saved);
  const save = () => {
    const next = text.trim();
    if (next !== saved) update({ name: next || undefined });
  };
  const typing = useSaveOnClose(save);
  return (
    <SettingRow label="Name">
      <Surface material="inset" radius={17} style={styles.nameBox}>
        <TextInput
          value={text}
          onChangeText={(next) => {
            typing();
            setText(next);
          }}
          onBlur={save}
          onSubmitEditing={save}
          returnKeyType="done"
          placeholder={defaultCardTitle(card)}
          placeholderTextColor={colors.textFaint}
          style={[styles.nameInput, { color: colors.text, fontFamily: fonts.medium }]}
        />
      </Surface>
    </SettingRow>
  );
}

/** The Root section this card sits under: type a new name, or pick one already in use. Empty: loose. */
function GroupRow({ card }: { card: RootCard }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const setGroup = useRootStore((state) => state.setGroup);
  const cards = useRootStore((state) => state.cards);
  const [text, setText] = useState(card.group ?? '');
  const others = [...new Set(cards.flatMap((c) => (c.group ? [c.group] : [])))];
  const save = () => {
    if (text.trim() !== (card.group ?? '')) setGroup(card.id, text);
  };
  const typing = useSaveOnClose(save);
  return (
    <>
      <SettingRow label="Group">
        <Surface material="inset" radius={17} style={styles.nameBox}>
          <TextInput
            value={text}
            onChangeText={(next) => {
              typing();
              setText(next);
            }}
            onBlur={save}
            onSubmitEditing={save}
            returnKeyType="done"
            placeholder="None"
            placeholderTextColor={colors.textFaint}
            style={[styles.nameInput, { color: colors.text, fontFamily: fonts.medium }]}
          />
        </Surface>
      </SettingRow>
      {others.length > 0 ? (
        <ChipRow label="Groups">
          {others.map((name) => (
            <Chip
              key={name}
              label={name}
              selected={card.group === name}
              onPress={() => {
                setText(name);
                setGroup(card.id, name);
              }}
            />
          ))}
        </ChipRow>
      ) : null}
    </>
  );
}

/**
 * Whether this card posts a live notification while it's running (a timer,
 * a flight in the air). On unless turned off here; the Settings switch
 * (Root → Live notifications) turns them all off.
 */
function LiveNotifyRow({ card, update }: { card: RootCard; update: (patch: Record<string, unknown>) => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const allOn = useUiStore((state) => state.ownLiveUpdates);
  const on = (card.data as { liveNotify?: boolean }).liveNotify !== false;
  return (
    <SettingRow label={allOn ? 'Live notification' : 'Live notification · off in Settings'}>
      <SmallButton selected={on} onPress={() => update({ liveNotify: !on })}>
        <Text style={[styles.toggleLabel, { color: on ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>{on ? 'On' : 'Off'}</Text>
      </SmallButton>
    </SettingRow>
  );
}

/**
 * Whether this card switches itself off when idle (Settings → Switch idle cards off). On unless turned
 * off here - a card you always want fresh can opt out.
 */
function AutoPauseRow({ card, update }: { card: RootCard; update: (patch: Record<string, unknown>) => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const minutes = useUiStore((state) => state.pauseIdleMinutes);
  const on = (card.data as { autoPause?: boolean }).autoPause !== false;
  return (
    <SettingRow label={minutes > 0 ? 'Switch off when idle' : 'Switch off when idle · off in Settings'}>
      <SmallButton selected={on} onPress={() => update({ autoPause: !on })}>
        <Text style={[styles.toggleLabel, { color: on ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>{on ? 'On' : 'Off'}</Text>
      </SmallButton>
    </SettingRow>
  );
}

/** The widget given the whole screen, always expanded. */
function FullscreenCard({
  card,
  actions,
  visible,
  onClose,
}: {
  card: RootCard;
  actions: { key: string; onPress: () => void; icon: React.ReactNode }[];
  visible: boolean;
  onClose: () => void;
}) {
  const def = WIDGETS[card.type];
  const colors = useColors();
  const fonts = useFontFamily();
  const updateCardData = useRootStore((state) => state.updateCardData);

  const header = (
    <Text style={[styles.fullTitle, { color: colors.text, fontFamily: fonts.heavy }]} numberOfLines={1}>
      {cardTitle(card)}
    </Text>
  );

  return (
    <FullscreenShell
      visible={visible}
      onClose={onClose}
      leading={actions}
      edgeToEdge={def.edgeToEdge}
      behind={
        card.data.backdrop && def.Backdrop ? (
          <>
            <def.Backdrop card={card} blur={BACKDROP_BLUR} />
            <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.backgroundSolid, opacity: 0.3 }]} />
          </>
        ) : null
      }
    >
      <def.Body
        card={card}
        expanded
        fullscreen
        narrow={false}
        header={header}
        update={(patch) => updateCardData(card.id, patch)}
        toggleExpanded={() => {}}
      />
    </FullscreenShell>
  );
}

/** How blurred a card's picture background is once the card is expanded or full screen. */
const BACKDROP_BLUR = 24;

const FULL_OPEN_MS = 240;
const FULL_CLOSE_MS = 160;

/**
 * A whole-screen page over everything, closed by ✕ or back. It simply expands
 * out (grows from a little smaller while fading in) - nothing morphs into place.
 */
function FullscreenShell({
  visible,
  onClose,
  showClose = true,
  leading,
  edgeToEdge = false,
  behind,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  showClose?: boolean;
  /** The whole display, status and navigation bars included: no padding or scrolling, the buttons overlay the content. */
  edgeToEdge?: boolean;
  /** A picture behind the page (a card's cover background), over the solid colour. */
  behind?: React.ReactNode;
  /** Buttons at the top left, level with the X. */
  leading?: { key: string; onPress: () => void; icon: React.ReactNode }[];
  children: React.ReactNode;
}) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [present, setPresent] = useState(visible);
  if (visible && !present) setPresent(true);
  const grow = useSharedValue(0);
  const pageStyle = useAnimatedStyle(() => ({
    opacity: grow.value,
    transform: [{ scale: 0.9 + 0.1 * grow.value }],
  }));

  useEffect(() => {
    if (visible) {
      grow.value = withTiming(1, { duration: FULL_OPEN_MS, easing: Easing.bezier(0.2, 0, 0, 1) });
      return;
    }
    grow.value = withTiming(0, { duration: FULL_CLOSE_MS });
    // A timer, not the animation's callback: a lost animation must never leave the page over everything.
    const timer = setTimeout(() => setPresent(false), FULL_CLOSE_MS + 30);
    return () => clearTimeout(timer);
  }, [visible, grow]);

  // Listened for once per opening: the last to listen is asked first, so listening again as the card's data
  // changes would put this ahead of a sheet open on top of it.
  const [page] = useState(createFullPage);
  useEffect(() => {
    page.closeWith(onClose);
  });
  useEffect(() => {
    if (!visible) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!page.back()) page.close();
      return true;
    });
    return () => sub.remove();
  }, [visible, page]);

  if (!present) return null;

  return (
    // Portal, not Modal: same window, so the keyboard and blur target reach it.
    <Portal>
      <Animated.View style={[StyleSheet.absoluteFill, pageStyle]} pointerEvents={visible ? 'auto' : 'none'}>
      <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.backgroundSolid }]} pointerEvents="none" />
      {behind ? <View style={StyleSheet.absoluteFill} pointerEvents="none">{behind}</View> : null}
      {edgeToEdge ? (
        <View style={StyleSheet.absoluteFill}>
          <View style={styles.fill}>
            <OnCardContext.Provider value>{children}</OnCardContext.Provider>
          </View>
          {/* Over the content, level with the status bar's bottom edge: close and the card's actions. */}
          <View style={[styles.fullBarOver, { top: insets.top }]} pointerEvents="box-none">
            {showClose ? (
              <View style={styles.fullBar}>
                <View style={styles.fullActions}>
                  {leading?.map((action) => (
                    <PressableSurface key={action.key} material="inset" radius={17} onPress={action.onPress} hitSlop={6} style={styles.done}>
                      {action.icon}
                    </PressableSurface>
                  ))}
                </View>
                <PressableSurface material="inset" radius={17} onPress={onClose} hitSlop={10} style={styles.done}>
                  <X size={18} color={colors.text} />
                </PressableSurface>
              </View>
            ) : null}
          </View>
        </View>
      ) : (
      <SafeAreaView style={StyleSheet.absoluteFill} edges={['top', 'bottom']}>
        {showClose ? (
          <View style={styles.fullBar}>
            <View style={styles.fullActions}>
              {leading?.map((action) => (
                <PressableSurface key={action.key} material="inset" radius={17} onPress={action.onPress} hitSlop={6} style={styles.done}>
                  {action.icon}
                </PressableSurface>
              ))}
            </View>
            <PressableSurface material="inset" radius={17} onPress={onClose} hitSlop={10} style={styles.done}>
              <X size={18} color={colors.text} />
            </PressableSurface>
          </View>
        ) : null}
        <KeyboardAwareScrollView
          ref={(view) => page.scrollWith(view ? (y) => view.scrollTo({ y, animated: false }) : null)}
          onScroll={({ nativeEvent: { contentOffset, layoutMeasurement, contentSize } }) => page.scrolled(contentOffset.y, layoutMeasurement.height, contentSize.height)}
          scrollEventThrottle={100}
          bottomOffset={24}
          contentContainerStyle={[styles.fullContent, !showClose && styles.fullContentTop]}
          keyboardShouldPersistTaps="handled"
        >
          <FullPageContext.Provider value={page}>
            <OnCardContext.Provider value>{children}</OnCardContext.Provider>
          </FullPageContext.Provider>
        </KeyboardAwareScrollView>
      </SafeAreaView>
      )}
      </Animated.View>
    </Portal>
  );
}

const styles = StyleSheet.create({
  nameBox: {
    width: 180,
    height: 34,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  nameInput: {
    fontSize: 14,
    paddingVertical: 0,
  },
  fill: {
    flex: 1,
  },
  off: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  offNote: {
    fontSize: 12.5,
    marginTop: 2,
  },
  wrap: {
    marginBottom: 4,
  },
  // Same height as the card (the stamp sits below it).
  actions: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: STAMP_SPACE,
    flexDirection: 'row',
    alignItems: 'center',
  },
  actionColumn: {
    justifyContent: 'center',
  },
  action: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    paddingHorizontal: 20,
    paddingVertical: 18,
  },
  // Cards sharing a row: they grow to the row's height (the tallest card's) but size to their own content first. flex: 1 would
  // start them from zero and collapse them in a row that has no height of its own.
  grow: {
    flexGrow: 1,
  },
  cardBare: {
    paddingHorizontal: 0,
    paddingVertical: 0,
  },
  cardCompact: {
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    alignSelf: 'flex-start',
    maxWidth: '100%',
  },
  title: {
    flexShrink: 1,
    fontSize: 26,
    letterSpacing: -0.3,
    includeFontPadding: false,
  },
  titleCompact: {
    fontSize: 20,
  },
  stamp: {
    fontSize: 10.5,
    textAlign: 'right',
    paddingRight: 20,
    paddingTop: 5,
    paddingBottom: 6,
  },
  settings: {
    gap: 4,
  },
  settingsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingBottom: 8,
  },
  subTabs: {
    flexDirection: 'row',
    gap: 8,
    paddingTop: 8,
    paddingBottom: 4,
  },
  settingsTitle: {
    flex: 1,
  },
  done: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bodyFree: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
  },
  toggleLabel: {
    fontSize: 13,
  },
  fullActions: {
    flexDirection: 'row',
    gap: 8,
  },
  fullBarOver: {
    position: 'absolute',
    left: 0,
    right: 0,
  },
  fullBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  fullTitle: {
    fontSize: 34,
    letterSpacing: -0.4,
  },
  fullContent: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 32,
  },
  fullContentTop: {
    paddingTop: 16,
  },
});
