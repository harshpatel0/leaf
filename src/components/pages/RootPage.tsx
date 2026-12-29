import { usePathname } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react-native';
import Animated, { LinearTransition, withDelay, withSpring, withTiming } from 'react-native-reanimated';
import { Alert, Keyboard, Platform, Pressable, StyleSheet, Text, TextInput, View, type LayoutChangeEvent } from 'react-native';
import { KeyboardAwareScrollView, type KeyboardAwareScrollViewRef } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PAGE_GUTTER } from '@/consts/layout';
import { usePinnedStore } from '@/data/pinnedStore';
import { RootJumpMenu, type RootRow } from '@/components/RootJumpMenu';
import { pullGate } from '@/assistant/PullDownInvoke';
import { useAssistantSheet } from '@/assistant/store';
import { PageId } from '@/consts/pages';
import { useRootSheetStore, useRootStore, type WidgetType } from '@/data/rootStore';
import { useUiStore } from '@/data/uiStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { usePageTextShadow } from '@/hooks/usePageTextShadow';
import { AddWidgetSheet } from '@/root/AddWidgetSheet';
import { AndroidWidgetPicker } from '@/root/AndroidWidgetPicker';
import { CardFrame } from '@/root/CardFrame';
import { expandForSettings, layoutRows, PAIR_GAP, publishPairs, rowMaxHeight, usePairStore } from '@/root/halfPairs';
import { supportsHalf } from '@/root/halfSupport';
import { LiveCard } from '@/root/live/LiveCard';
import { RideCards } from '@/root/live/RideCards';
import { cardTitle, useEnabledWidgets, WIDGETS } from '@/root/registry';
import '@/root/PinnedCardStrip';
import { ChipScroll } from '@/ui/ChipScroll';
import { useStickyStripSpace } from '@/data/pinnedStripStore';
import { LockTapArea } from '@/ui/LockTapArea';
import { PressableSurface } from '@/ui/Surface';
import { haptics } from '@/utils/haptics';

/** Space the bottom bar takes above the nav inset (its 54 height + 10 gap). */
const BAR_TOP = 64;
const CHIPS_HEIGHT = 40;
const CHIPS_GAP = 10;

/**
 * Root - the leftmost page: a feed of widget cards anchored to the bottom,
 * newest nearest the thumb, with a chip row above the bar to add one or jump
 * to it.
 */
export function RootPage() {
  const everyCard = useRootStore((state) => state.cards);
  const disabledWidgets = useRootStore((state) => state.disabledWidgets);
  const enabledWidgets = useEnabledWidgets();
  // A switched-off widget's cards wait out of sight, data and all.
  const allCards = useMemo(() => everyCard.filter((card) => !disabledWidgets.includes(card.type)), [everyCard, disabledWidgets]);
  const pinnedItems = usePinnedStore((state) => state.items);
  const showPinnedInRoot = useUiStore((state) => state.showPinnedInRoot);
  // The sticky pinned strip (Settings) sits over the top: the feed starts beneath it.
  const stripSpace = useStickyStripSpace();
  // Cards pinned to Tiles can live only there, if the user prefers.
  const cards = useMemo(() => {
    if (showPinnedInRoot) return allCards;
    const pinned = new Set(pinnedItems.flatMap((item) => (item.kind === 'card' ? [item.cardId] : [])));
    return allCards.filter((card) => !pinned.has(card.id));
  }, [allCards, pinnedItems, showPinnedInRoot]);
  const focusCardId = useRootStore((state) => state.focusCardId);
  const foldedGroups = useRootStore((state) => state.foldedGroups);
  // Cards spring into their new places only while a group opens or closes (elsewhere a layout transition
  // could leave a card drawn where it used to be).
  const [springing, setSpringing] = useState(false);
  const firstFold = useRef(true);
  useEffect(() => {
    if (firstFold.current) {
      firstFold.current = false;
      return;
    }
    setSpringing(true);
    const t = setTimeout(() => setSpringing(false), 800);
    return () => clearTimeout(t);
  }, [foldedGroups]);
  // Loose cards keep their place; each group gathers at its first card, under a header (the jump menu lists all of it).
  const grouped = useMemo(() => {
    const out: RootRow[] = [];
    const seen = new Set<string>();
    for (const card of cards) {
      if (!card.group) out.push(card);
      else if (!seen.has(card.group)) {
        seen.add(card.group);
        const members = cards.filter((c) => c.group === card.group);
        out.push({ header: card.group, count: members.length }, ...members);
      }
    }
    return out;
  }, [cards]);
  // On Root, a folded group shows its header only.
  const rows = useMemo(
    () => grouped.filter((row) => 'header' in row || !row.group || !foldedGroups.includes(row.group)),
    [grouped, foldedGroups],
  );
  // Two half-width Android widgets in a row share it; a lone one has an empty half that can pull the card above in.
  const items = useMemo(() => layoutRows(rows, supportsHalf), [rows]);
  useEffect(() => publishPairs(items), [items]);
  const settingsFor = usePairStore((state) => state.settingsFor);
  const shown = useMemo(() => expandForSettings(items, settingsFor), [items, settingsFor]);
  const colors = useColors();
  const fonts = useFontFamily();
  const insets = useSafeAreaInsets();
  const shadow = usePageTextShadow();
  const scrollRef = useRef<KeyboardAwareScrollViewRef>(null);
  // The feed makes room for the keyboard only for a keyboard of its own (a note or task being typed on Root). A keyboard from the
  // assistant, the search bar, another page or Settings used to push room into this scroll view too, and when the keyboard's hide
  // never reached it, that room stayed - a blank gap under the cards.
  const onRootPage = useUiStore((state) => state.settledPage === PageId.Root);
  const searching = useUiStore((state) => state.isSearching);
  const assistantOpen = useAssistantSheet((state) => state.open);
  const addWidgetOpen = useRootSheetStore((state) => state.addWidgetOpen);
  const cardsOpen = useRootSheetStore((state) => state.cardsOpen);
  const pathname = usePathname();
  const keyboardIsMine = onRootPage && pathname === '/' && !searching && !assistantOpen && !addWidgetOpen && !cardsOpen;
  // The feed is anchored to the bottom: open (and stay) scrolled to the newest
  // cards until the user scrolls up themselves.
  const userScrolled = useRef(false);
  // A touchpad or a mouse (LeafDesk's tray) never drags, so there its wheel and its presses say you've taken over.
  const [byMouse] = useState(
    () =>
      (Platform.OS === 'web' && {
        onWheel: (e: { deltaX: number; deltaY: number }) => {
          if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) userScrolled.current = true;
        },
        onPointerDown: () => {
          userScrolled.current = true;
        },
      }) ||
      {},
  );
  const cardY = useRef(new Map<string, number>());

  // Bring a just-added (or chip-selected / pinned-strip-tapped) card into view.
  useEffect(() => {
    if (!focusCardId) return;
    // A card in a folded group: open the group so there is something to scroll to.
    const group = useRootStore.getState().cards.find((c) => c.id === focusCardId)?.group;
    if (group && useRootStore.getState().foldedGroups.includes(group)) useRootStore.getState().toggleGroup(group);
    const timer = setTimeout(() => {
      const y = cardY.current.get(focusCardId);
      if (y !== undefined) {
        // Not the newest card: the feed leaves the bottom for it (or it would jump back down as the card opens).
        if (useRootStore.getState().cards.at(-1)?.id !== focusCardId) userScrolled.current = true;
        scrollRef.current?.scrollTo({ y: Math.max(0, y - insets.top - 12), animated: true });
      }
      useRootStore.getState().setFocusCard(null);
    }, 250);
    return () => clearTimeout(timer);
  }, [focusCardId, insets.top]);

  const onChip = useCallback((type: WidgetType) => {
    const { cards: current, addCard, setCollapsed, setFocusCard } = useRootStore.getState();
    const existing = current.find((card) => card.type === type);
    if (existing) {
      setCollapsed(existing.id, false);
      setFocusCard(existing.id);
    } else {
      addCard(type);
    }
  }, []);

  const chipsBottom = insets.bottom + BAR_TOP + CHIPS_GAP;

  return (
    <View style={styles.container}>
      {/* Keyboard-aware: a focused field (notes, to do, search) scrolls up clear of the keyboard. */}
      <KeyboardAwareScrollView
        ref={scrollRef}
        bottomOffset={CHIPS_HEIGHT + 24}
        enabled={keyboardIsMine}
        // Under the sticky pinned strip, cards clip at its edge instead of sliding beneath it.
        style={stripSpace ? { marginTop: insets.top + stripSpace } : undefined}
        {...byMouse}
        onScrollBeginDrag={() => {
          userScrolled.current = true;
        }}
        onScroll={(e) => {
          pullGate.atTop[PageId.Root].value = e.nativeEvent.contentOffset.y <= 1 ? 1 : 0;
        }}
        scrollEventThrottle={32}
        onContentSizeChange={() => {
          // Typing in a card (a note, a task): the keyboard-aware scroll keeps the caret in
          // view - jumping to the end as the text grows would fight it every keystroke.
          if (Keyboard.isVisible() || TextInput.State.currentlyFocusedInput()) return;
          if (!userScrolled.current) scrollRef.current?.scrollToEnd({ animated: false });
        }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.content,
          { paddingTop: stripSpace ? 4 : insets.top + 12, paddingBottom: chipsBottom + CHIPS_HEIGHT + 14 },
        ]}
      >
        <LockTapArea style={styles.blank} />
        {cards.length === 0 ? (
          <View style={styles.empty}>
            <Text style={[styles.emptyTitle, shadow, { color: colors.onPage, fontFamily: fonts.heavy }]}>Root</Text>
            <Text style={[styles.emptyText, shadow, { color: colors.onPageMuted, fontFamily: fonts.regular }]}>
              Your widgets live here. Tap one below to add it.
            </Text>
          </View>
        ) : (
          shown.map((item) => {
            // On the row itself: a view inside it is measured from the row's top, not the feed's.
            const placed = (...ids: string[]) => (e: LayoutChangeEvent) => ids.forEach((id) => cardY.current.set(id, e.nativeEvent.layout.y));
            switch (item.kind) {
              case 'header':
                return <GroupHeader key={`group:${item.header}`} name={item.header} count={item.count} folded={foldedGroups.includes(item.header)} />;
              case 'card':
                // No layout transition here: it could leave a card drawn where it used to be
                // (on top of the Live card) when something above changed size.
                return (
                  <Fade key={item.card.id} on={!!item.card.group} spring={springing} onLayout={placed(item.card.id)}>
                  <View>
                    <CardFrame card={item.card} />
                  </View>
                  </Fade>
                );
              case 'pair':
                return (
                  <Fade key={`${item.a.id}+${item.b.id}`} on={!!item.a.group} spring={springing} onLayout={placed(item.a.id, item.b.id)}>
                  <View style={[styles.pair, { maxHeight: rowMaxHeight(item.a, item.b) }]}>
                    <View style={styles.half}>
                      <CardFrame card={item.a} fill capped={rowMaxHeight(item.a, item.b) !== undefined} />
                    </View>
                    <View style={styles.half}>
                      <CardFrame card={item.b} fill capped={rowMaxHeight(item.a, item.b) !== undefined} />
                    </View>
                  </View>
                  </Fade>
                );
              case 'half':
                return (
                  <Fade key={item.card.id} on={!!item.card.group} spring={springing} onLayout={placed(item.card.id)}>
                  <View style={styles.pair}>
                    <View style={styles.half}>
                      <CardFrame card={item.card} fill />
                    </View>
                    {item.pull ? (
                      <Pressable
                        style={[styles.half, styles.slot, { borderColor: colors.onPageFaint }]}
                        onPress={() => {
                          haptics.step();
                          useRootStore.getState().updateCardData(item.pull!.id, { half: true });
                        }}
                      >
                        <Text style={[styles.slotText, shadow, { color: colors.onPageMuted, fontFamily: fonts.medium }]}>
                          Tap to put {cardTitle(item.pull)} beside this
                        </Text>
                      </Pressable>
                    ) : (
                      <View style={styles.half} />
                    )}
                  </View>
                  </Fade>
                );
            }
          })
        )}
        {/* Live notifications / media: appear on their own, nearest the thumb. */}
        <LiveCard />
        <RideCards />
      </KeyboardAwareScrollView>

      <ChipScroll
        style={[styles.chips, { bottom: chipsBottom }]}
        contentContainerStyle={styles.chipsContent}
      >
        {enabledWidgets.map((type) => {
          const def = WIDGETS[type];
          return (
            <PressableSurface key={type} material="card" radius={CHIPS_HEIGHT / 2} style={styles.chip} onPress={() => onChip(type)}>
              <View style={[styles.chipIcon, { backgroundColor: colors.text }]}>
                <def.Icon size={15} color={colors.backgroundSolid} />
              </View>
              <Text style={[styles.chipLabel, { color: colors.text, fontFamily: fonts.medium }]}>{def.name}</Text>
            </PressableSurface>
          );
        })}
      </ChipScroll>

      <RootJumpMenu rows={grouped} />
      <AddWidgetSheet />
      <AndroidWidgetPicker />
    </View>
  );
}

/** Same spring as CardFrame's SETTLE_SPRING. */
const SETTLE = { duration: 480, dampingRatio: 0.95 };

/** Opening a group: each card drops in from a little above and comes up from dim, like an expanding card's content. */
const settleIn = () => {
  'worklet';
  return {
    initialValues: { opacity: 0.45, transform: [{ translateY: -9 }] },
    animations: {
      opacity: withDelay(60, withSpring(1, SETTLE)),
      transform: [{ translateY: withDelay(60, withSpring(0, SETTLE)) }],
    },
  };
};

/** Closing: it lifts a hair and fades, like a collapsing card's content. */
const settleOut = () => {
  'worklet';
  return {
    initialValues: { opacity: 1, transform: [{ translateY: 0 }] },
    animations: {
      opacity: withTiming(0, { duration: 160 }),
      transform: [{ translateY: withTiming(-4, { duration: 160 }) }],
    },
  };
};

/** Cards in a group settle in and out as the group opens and closes, as a card's content does. */
const GROUP_SPRING = LinearTransition.springify().duration(540).dampingRatio(0.9);

function Fade({ on, spring, onLayout, children }: { on: boolean; spring: boolean; onLayout: (e: LayoutChangeEvent) => void; children: React.ReactNode }) {
  // Always the same wrapper (so a card never remounts); it only animates its place while a group is opening or closing.
  return (
    <Animated.View onLayout={onLayout} entering={on ? settleIn : undefined} exiting={on ? settleOut : undefined} layout={spring ? GROUP_SPRING : undefined}>
      {children}
    </Animated.View>
  );
}

/** A group's header: tap to fold its cards away or bring them back. */
function GroupHeader({ name, count, folded }: { name: string; count: number; folded: boolean }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const shadow = usePageTextShadow();
  const Chevron = folded ? ChevronRight : ChevronDown;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(name);
  const save = () => {
    setEditing(false);
    // An empty name would ungroup; keep the old one instead.
    if (draft.trim()) useRootStore.getState().renameGroup(name, draft);
  };
  const options = () => {
    haptics.step();
    Alert.alert(name, undefined, [
      { text: 'Rename', onPress: () => { setDraft(name); setEditing(true); } },
      {
        text: 'Delete group',
        style: 'destructive',
        onPress: () =>
          Alert.alert('Delete “' + name + '”?', 'The group goes away. Its cards stay on Root.', [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Delete', style: 'destructive', onPress: () => useRootStore.getState().renameGroup(name, undefined) },
          ]),
      },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };
  return (
    <Pressable
      onPress={() => {
        if (editing) return;
        haptics.grow();
        useRootStore.getState().toggleGroup(name);
      }}
      onLongPress={options}
      delayLongPress={350}
      style={styles.groupHeader}
    >
      <Chevron size={18} color={colors.onPageMuted} />
      {editing ? (
        <TextInput
          value={draft}
          onChangeText={setDraft}
          onSubmitEditing={save}
          onBlur={save}
          autoFocus
          selectTextOnFocus
          returnKeyType="done"
          style={[styles.groupName, shadow, { color: colors.onPage, fontFamily: fonts.semibold, padding: 0 }]}
        />
      ) : (
        <Text style={[styles.groupName, shadow, { color: colors.onPageMuted, fontFamily: fonts.semibold }]} numberOfLines={1}>
          {name}
        </Text>
      )}
      <Text style={[styles.groupCount, shadow, { color: colors.onPageMuted, fontFamily: fonts.medium }]}>{count}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  pair: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: PAIR_GAP,
  },
  half: {
    flex: 1,
  },
  slot: {
    alignSelf: 'stretch',
    marginBottom: 26,
    borderRadius: 22,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 12,
  },
  slotText: {
    fontSize: 12,
    textAlign: 'center',
  },
  groupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 10,
  },
  groupName: {
    fontSize: 16,
  },
  groupCount: {
    fontSize: 14,
  },
  content: {
    flexGrow: 1,
    justifyContent: 'flex-end',
    paddingHorizontal: PAGE_GUTTER,
  },
  blank: {
    flex: 1,
  },
  empty: {
    paddingHorizontal: 8,
    paddingBottom: 12,
    gap: 8,
  },
  emptyTitle: {
    fontSize: 34,
  },
  emptyText: {
    fontSize: 14,
  },
  chips: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: CHIPS_HEIGHT,
  },
  chipsContent: {
    paddingHorizontal: PAGE_GUTTER,
    gap: 8,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: CHIPS_HEIGHT,
    paddingLeft: 6,
    paddingRight: 16,
  },
  chipIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipLabel: {
    fontSize: 14,
  },
});
