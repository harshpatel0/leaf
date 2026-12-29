import { router, usePathname } from 'expo-router';
import { ChevronsDownUp, ChevronsUpDown, Leaf as LeafGlyph, ListChecks, Monitor, MonitorOff, Plus, SlidersHorizontal, Sparkles, Trash2, X } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, AppState, StyleSheet, Text, TextInput, View, type LayoutChangeEvent } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  interpolateColor,
  runOnJS,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useBounceStyle } from '@/launch/bounce';
import { registerLeaf } from '@/launch/launchStore';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { assistantReplacesSearch, useAssistantSheet, useAssistantStore } from '@/assistant/store';
import { SEARCH_BAR, SearchOverlay } from '@/components/SearchOverlay';
import { fixed } from '@/consts/fixed';
import { THEME_LABEL, THEME_ORDER } from '@/consts/colors';
import { PageId } from '@/consts/pages';
import { THEME_ICON } from '@/consts/themeIcons';
import { useSettingsSearchStore } from '@/context/SettingsSearchContext';
import { useRootSheetStore, useRootStore } from '@/data/rootStore';
import { useTilesStore } from '@/data/tilesStore';
import { useTilesSheetStore } from '@/data/tilesSheetStore';
import { useUiStore } from '@/data/uiStore';
import { useDeskStore } from '@/desk/store';
import { toggleDesk } from '@/desk/turnOn';
import { useColors, useIsLightTheme } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useKeyboardLift } from '@/hooks/useKeyboardLift';
import { Appear } from '@/ui/micro';
import { SurfaceFill } from '@/ui/Surface';
import { retireCard } from '@/root/retireCard';
import { haptics } from '@/utils/haptics';

// Shared with search, whose field opens right where the bar is.
const { height: BAR_HEIGHT, side: BAR_SIDE, bottomGap: BAR_BOTTOM_GAP } = SEARCH_BAR;
const LEAF_SIZE = 40;
const LEAF_INSET = (BAR_HEIGHT - LEAF_SIZE) / 2;

const ITEM_SIZE = 50;
/** Less when a long menu wouldn't fit. */
const ITEM_GAP = 14;
const MENU_GAP = 22;

type IconComponent = React.ComponentType<{ size: number; color: string }>;

/** The menu's opening haptic: at most this many pops, this far apart. */
const MENU_POPS = 4;
const MENU_POP_GAP_MS = 40;

interface LeafMenuItem {
  key: string;
  label: string;
  Icon: IconComponent;
  onSelect: () => void;
}

/**
 * Ratio's persistent bottom bar: a search pill (~90%) with the Leaf button at
 * its right end. Tap = search (a live filter while in Settings). Hold anywhere
 * on the bar = the Leaf menu: the screen dims and a right-aligned list of
 * label + circle actions grows upward; slide to one (it lights up in the
 * accent) and release to run it.
 */
/** Every card off Root (their pins and Android widgets too) - after a confirm, since it can't be undone. */
function confirmClearRoot() {
  Alert.alert('Clear Root?', 'Every card on Root is removed, along with its pin. What they held - notes, lists, what you’ve watched - is kept, and comes back if you add the card again.', [
    { text: 'Cancel', style: 'cancel' },
    {
      text: 'Clear',
      style: 'destructive',
      onPress: () => {
        for (const card of useRootStore.getState().cards) retireCard(card);
        haptics.success();
      },
    },
  ]);
}

/** `room`: kept free at the bar's right, for LeafDesk's page switcher. */
export function BottomBar({ room = 0 }: { room?: number }) {
  const pathname = usePathname();
  const isSettings = pathname === '/settings';
  const isOnboarding = pathname === '/onboarding' || pathname === '/tour' || pathname === '/wellbeing' || pathname === '/blocked';
  // The page it has come to rest on, not the one being swiped to: changing this rebuilds the menu
  // (its rows are icons) and the bar's gesture, which used to land in the middle of the slide.
  const currentPage = useUiStore((state) => state.settledPage);
  const theme = useUiStore((state) => state.theme);
  const setTheme = useUiStore((state) => state.setTheme);
  const colors = useColors();
  const fonts = useFontFamily();
  const insets = useSafeAreaInsets();

  const settingsQuery = useSettingsSearchStore((state) => state.query);
  const setSettingsQuery = useSettingsSearchStore((state) => state.setQuery);

  const [rootHeight, setRootHeight] = useState(0);
  const [searchVisible, setSearchVisible] = useState(false);
  // Search owns the keyboard while it's open: pages behind it (Root's scroll view) leave it alone.
  useEffect(() => {
    useUiStore.getState().setIsSearching(searchVisible);
  }, [searchVisible]);

  // items[0] sits closest to the bar; the list grows upward from there.
  const hasCards = useRootStore((state) => state.cards.length > 0);
  const anyOpen = useRootStore((state) => state.cards.some((card) => !card.collapsed));
  const anyClosed = useRootStore((state) => state.cards.some((card) => card.collapsed));
  const assistantOn = useAssistantStore((state) => state.enabled);
  const assistantSearch = useAssistantStore((state) => state.enabled && state.replaceSearch);
  const deskOn = useDeskStore((state) => state.on);
  const deskPaired = useDeskStore((state) => state.computers.length > 0);
  const items: LeafMenuItem[] = useMemo(() => {
    const list: LeafMenuItem[] = [];

    if (isSettings) {
      list.push({ key: 'close-settings', label: 'Close settings', Icon: X, onSelect: () => router.back() });
    } else if (currentPage === PageId.Root) {
      // Nearest the thumb: fold every card away, open them all, or start over.
      if (anyOpen) {
        list.push({ key: 'close-all', label: 'Close all', Icon: ChevronsDownUp, onSelect: () => useRootStore.getState().setAllCollapsed(true) });
      }
      if (anyClosed) {
        list.push({ key: 'open-all', label: 'Open all', Icon: ChevronsUpDown, onSelect: () => useRootStore.getState().setAllCollapsed(false) });
      }
      if (hasCards) {
        list.push({ key: 'clear-root', label: 'Clear Root', Icon: Trash2, onSelect: confirmClearRoot });
      }
      list.push({ key: 'cards', label: 'Cards', Icon: ListChecks, onSelect: () => useRootSheetStore.getState().setCardsOpen(true) });
      if (!fixed.on) list.push({ key: 'root-settings', label: 'Root settings', Icon: SlidersHorizontal, onSelect: () => router.push('/settings') });
      list.push({
        key: 'add-widget',
        label: 'Add widget',
        Icon: Plus,
        onSelect: () => useRootSheetStore.getState().setAddWidgetOpen(true),
      });
    } else if (currentPage === PageId.Tiles) {
      if (!fixed.on) list.push({ key: 'tiles-settings', label: 'Tiles settings', Icon: SlidersHorizontal, onSelect: () => router.push('/settings') });
      list.push({ key: 'collapse-drawers', label: 'Close / open drawers', Icon: ChevronsUpDown, onSelect: () => useTilesStore.getState().collapseOrRestoreDrawers() });
      if (!fixed.on) list.push({ key: 'new-drawer', label: 'New drawer', Icon: Plus, onSelect: () => useTilesSheetStore.getState().openEditor(null) });
    } else {
      if (!fixed.on) list.push({ key: 'settings', label: 'Settings', Icon: SlidersHorizontal, onSelect: () => router.push('/settings') });
    }

    // Leaf Assistant (when it's on): nearest the thumb, on every page but Settings.
    if (assistantOn && !isSettings) {
      list.unshift({ key: 'assistant', label: 'Leaf Assistant', Icon: Sparkles, onSelect: () => useAssistantSheet.getState().show() });
    }

    // Once a computer is paired: pairing itself is in Settings.
    if (deskPaired && !isSettings) {
      list.push({ key: 'leafdesk', label: deskOn ? 'Turn off LeafDesk' : 'Turn on LeafDesk', Icon: deskOn ? MonitorOff : Monitor, onSelect: toggleDesk });
    }

    // Every theme except the one already active, like Ratio.
    for (const themeId of [...THEME_ORDER].reverse()) {
      if (themeId === theme || fixed.on) continue;
      list.push({ key: `theme-${themeId}`, label: THEME_LABEL[themeId], Icon: THEME_ICON[themeId], onSelect: () => setTheme(themeId) });
    }
    return list;
  }, [isSettings, currentPage, theme, setTheme, hasCards, anyOpen, anyClosed, assistantOn, deskOn, deskPaired]);

  const openProgress = useSharedValue(0);
  const activeIndex = useSharedValue(-1);

  const triggerItem = useCallback((index: number) => items[index]?.onSelect(), [items]);
  const openSearch = useCallback(() => {
    // Settings → Leaf Assistant → "Use for Root's search": Root's bar asks the assistant instead.
    if (assistantReplacesSearch() && useUiStore.getState().nearPage === PageId.Root) {
      useAssistantSheet.getState().show();
      return;
    }
    // If search somehow still counts as open with nothing showing, tapping the bar starts it afresh.
    setSearchVisible(false);
    requestAnimationFrame(() => setSearchVisible(true));
  }, []);
  // A faint tick passing over items; a quick run of pops, one per item, as the menu grows open (it takes ~140 ms).
  const tick = useCallback(() => haptics.hover(), []);
  const thud = useCallback(() => haptics.expand(Math.min(MENU_POPS, items.length), MENU_POP_GAP_MS), [items.length]);

  // Distance from the root's bottom edge to the bottom of the menu's first item.
  const menuBottom = insets.bottom + BAR_BOTTOM_GAP + BAR_HEIGHT + MENU_GAP;
  const itemCount = items.length;
  const itemGap = rootHeight > 0 ? Math.max(2, Math.min(ITEM_GAP, (rootHeight - insets.top - menuBottom) / itemCount - ITEM_SIZE)) : ITEM_GAP;

  const gesture = useMemo(() => {
    const hold = Gesture.Pan()
      .activateAfterLongPress(260)
      .onStart(() => {
        openProgress.value = withTiming(1, { duration: 140 });
        runOnJS(thud)();
      })
      .onUpdate((event) => {
        // Hit-test by row band: each item owns its circle's height plus half the gap either side.
        const yFromMenuBottom = rootHeight - event.absoluteY - menuBottom;
        let found = -1;
        if (yFromMenuBottom >= -MENU_GAP / 2) {
          const slot = Math.floor((yFromMenuBottom + itemGap / 2) / (ITEM_SIZE + itemGap));
          if (slot >= 0 && slot < itemCount) found = slot;
        }
        if (found !== activeIndex.value) {
          activeIndex.value = found;
          if (found >= 0) runOnJS(tick)();
        }
      })
      .onEnd((_event, success) => {
        // Not when the touch was taken away (cancelled) with an item lit: only letting go picks it.
        if (success && activeIndex.value >= 0) runOnJS(triggerItem)(activeIndex.value);
      })
      .onFinalize(() => {
        openProgress.value = withTiming(0, { duration: 160 });
        activeIndex.value = -1;
      });

    const tap = Gesture.Tap().onEnd(() => {
      if (!isSettings) runOnJS(openSearch)();
    });

    return Gesture.Exclusive(hold, tap);
  }, [activeIndex, openProgress, rootHeight, menuBottom, itemCount, itemGap, isSettings, openSearch, thud, tick, triggerItem]);

  const scrimStyle = useAnimatedStyle(() => ({ opacity: openProgress.value }));
  const menuStyle = useAnimatedStyle(() => ({
    opacity: openProgress.value,
    transform: [{ translateY: (1 - openProgress.value) * 16 }],
  }));
  // The bar is never hidden or animated away: the search sheet draws its own opaque copy of the pill over
  // it and takes it away again, so there is nothing to get stuck. What can still go wrong is search
  // being left "open" across a trip to another app, so coming back closes it, whatever state it was in.
  useEffect(() => {
    let away = false;
    const change = AppState.addEventListener('change', (state) => {
      if (state === 'background') {
        away = true;
        setSearchVisible(false);
        console.log('[leaf-bar] went away');
      } else if (state === 'active' && away) {
        away = false;
        setSearchVisible(false);
        console.log('[leaf-bar] back home: search closed');
      }
    });
    return () => change.remove();
  }, []);
  // Typed into in Settings, the bar itself goes up with the keyboard, or you couldn't see what you type.
  const [typing, setTyping] = useState(false);
  const keyboard = useKeyboardLift(isSettings && typing);
  const resting = insets.bottom + BAR_BOTTOM_GAP;
  const barStyle = useAnimatedStyle(() => ({ transform: [{ translateY: isSettings && typing ? -Math.max(0, keyboard.value + BAR_BOTTOM_GAP - resting) : 0 }] }));
  const leafBounce = useBounceStyle('leaf');
  const leafStyle = useAnimatedStyle(() => ({
    transform: [{ scale: 1 - openProgress.value * 0.1 }, { rotate: `${openProgress.value * -24}deg` }],
  }));

  const isLightTheme = useIsLightTheme();
  const nearPage = useUiStore((state) => state.nearPage);
  const placeholder = isSettings
    ? 'Search settings'
    : nearPage === PageId.Root
      ? assistantSearch
        ? 'Tap to ask Leaf Assistant'
        : 'Tap to type a command'
      : 'Tap to search for apps';

  // First-run setup and the tour have their own buttons.
  if (isOnboarding) return null;

  return (
    <View
      pointerEvents="box-none"
      style={StyleSheet.absoluteFill}
      onLayout={(e: LayoutChangeEvent) => setRootHeight(e.nativeEvent.layout.height)}
    >
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          { backgroundColor: isLightTheme ? 'rgba(255,255,255,0.88)' : 'rgba(0,0,0,0.8)' },
          scrimStyle,
        ]}
      />

      <Animated.View pointerEvents="none" style={[styles.menu, { gap: itemGap, bottom: menuBottom, right: BAR_SIDE + room + LEAF_INSET + (LEAF_SIZE - ITEM_SIZE) / 2 }, menuStyle]}>
        {items.map((item, index) => (
          <LeafMenuRow key={item.key} item={item} index={index} activeIndex={activeIndex} openProgress={openProgress} isLightTheme={isLightTheme} />
        ))}
      </Animated.View>

      <GestureDetector gesture={gesture}>
        <Animated.View
          style={[
            styles.bar,
            {
              bottom: resting,
              right: BAR_SIDE + room,
            },
            barStyle,
          ]}
        >
          <SurfaceFill material="card" borderRadius={BAR_HEIGHT / 2} />
          {isSettings ? (
            <TextInput
              value={settingsQuery}
              onChangeText={setSettingsQuery}
              onFocus={() => setTyping(true)}
              onBlur={() => setTyping(false)}
              placeholder={placeholder}
              placeholderTextColor={colors.textFaint}
              style={[styles.input, { color: colors.text, fontFamily: fonts.regular }]}
            />
          ) : (
            // The words change with the page: the new ones rise in.
            <Appear key={placeholder} style={styles.placeholderWrap}>
              <Text style={[styles.placeholder, { color: colors.textFaint, fontFamily: fonts.regular }]} numberOfLines={1}>
                {placeholder}
              </Text>
            </Appear>
          )}
          {/* Apps with no tile on screen collapse back into the Leaf, which dips as they land. */}
          <Animated.View ref={registerLeaf} collapsable={false} style={leafBounce}>
            <Animated.View style={[styles.leaf, { backgroundColor: isLightTheme ? '#111111' : '#FFFFFF' }, leafStyle]}>
              <LeafGlyph size={19} color={isLightTheme ? '#FFFFFF' : '#111111'} strokeWidth={2.2} />
            </Animated.View>
          </Animated.View>
        </Animated.View>
      </GestureDetector>

      <SearchOverlay visible={searchVisible} onClose={() => setSearchVisible(false)} />
    </View>
  );
}

function LeafMenuRow({
  item,
  index,
  activeIndex,
  openProgress,
  isLightTheme,
}: {
  item: LeafMenuItem;
  index: number;
  activeIndex: SharedValue<number>;
  openProgress: SharedValue<number>;
  isLightTheme: boolean;
}) {
  const colors = useColors();
  const fonts = useFontFamily();
  const idleCircle = isLightTheme ? '#E4E4E4' : '#FFFFFF';
  const idleLabel = colors.text;
  const { accent, accentInk } = colors;

  const active = useDerivedValue(() => withTiming(activeIndex.value === index ? 1 : 0, { duration: 100 }));

  const circleStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(active.value, [0, 1], [idleCircle, accent]),
    transform: [{ scale: 1 + active.value * 0.12 }],
  }));
  const labelStyle = useAnimatedStyle(() => ({
    color: activeIndex.value === index ? accent : idleLabel,
  }));
  const activeIconStyle = useAnimatedStyle(() => ({ opacity: active.value }));
  // The row under your finger leans out a touch toward it.
  // As the menu opens the rows slide in one after another from the Leaf's side, nearest the thumb first.
  const rowStyle = useAnimatedStyle(() => {
    const start = Math.min(0.6, index * 0.07);
    const shown = Math.min(1, Math.max(0, (openProgress.value - start) / (1 - start)));
    return { opacity: shown, transform: [{ translateX: (1 - shown) * 22 - active.value * 6 }] };
  });

  const { Icon } = item;
  return (
    <Animated.View style={[styles.menuRow, rowStyle]}>
      <Animated.Text style={[styles.menuLabel, { fontFamily: fonts.semibold }, labelStyle]}>{item.label}</Animated.Text>
      <Animated.View style={[styles.menuCircle, circleStyle]}>
        <Icon size={21} color="#111111" />
        <Animated.View style={[StyleSheet.absoluteFill, styles.center, activeIconStyle]}>
          <Icon size={21} color={accentInk} />
        </Animated.View>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: BAR_SIDE,
    right: BAR_SIDE,
    height: BAR_HEIGHT,
    borderRadius: BAR_HEIGHT / 2,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 22,
    paddingRight: LEAF_INSET,
  },
  placeholderWrap: {
    flex: 1,
  },
  placeholder: {
    fontSize: 15,
  },
  input: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 0,
  },
  leaf: {
    width: LEAF_SIZE,
    height: LEAF_SIZE,
    borderRadius: LEAF_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menu: {
    position: 'absolute',
    alignItems: 'flex-end',
    // column-reverse so items[0] renders nearest the bar, matching the hit-test math.
    flexDirection: 'column-reverse',
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    height: ITEM_SIZE,
  },
  menuLabel: {
    fontSize: 17,
  },
  menuCircle: {
    width: ITEM_SIZE,
    height: ITEM_SIZE,
    borderRadius: ITEM_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  center: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
