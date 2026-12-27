import { Image } from 'expo-image';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { Stack } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Dimensions, StatusBar as RNStatusBar, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { SafeAreaInsetsContext, SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppActionsSheet } from '@/components/AppActionsSheet';
import { CardsSheet } from '@/root/CardsSheet';
import { AssistantSheet } from '@/assistant/AssistantSheet';
import { PullDownInvoke } from '@/assistant/PullDownInvoke';
import { ChangelogSheet, showChangelogAfterUpdate } from '@/components/ChangelogSheet';
import { CreditsSheet } from '@/components/CreditsSheet';
import { ExploreSettingsSheet } from '@/components/ExploreSettingsSheet';
import { SuperchargeSheet } from '@/assistant/SuperchargeSheet';
import { TourSheet } from '@/components/TourSheet';
import { pruneRemovedCards } from '@/root/pruneRemovedCards';
import { RestoreArchiveSheet } from '@/root/RestoreArchiveSheet';
import { BottomBar } from '@/components/BottomBar';
import { StickyPinnedStrip } from '@/components/pinned/StickyPinnedStrip';
import { NavRunner } from '@/root/widgets/gps/nav/NavRunner';
import { NavStrip } from '@/root/widgets/gps/nav/NavStrip';
import { THEME_SHOWS_WALLPAPER } from '@/consts/colors';
import { BlurTargetContext } from '@/context/BlurTargetContext';
import { startBackgroundSync, useBackgroundUri } from '@/data/backgroundStore';
import { adoptCardKeys } from '@/data/connectionsStore';
import { markEarlyUser } from '@/data/earlyUser';
import { installRequestLogging } from '@/data/requestLog';
import { startIconPackSync } from '@/data/iconPackStore';
import { startInstalledAppsSync } from '@/data/installedAppsStore';
import { startLiveSync } from '@/data/liveStore';
import { useAppSheetStore } from '@/data/appSheetStore';
import { useUiStore } from '@/data/uiStore';
import { setSmsCodes } from '@/native/notifications';
import { startUsageSync } from '@/data/usageStore';
import { startWellbeingSync } from '@/data/wellbeingStore';
import { startUpdateSync } from '@/updates/store';
import { UpdateSheet } from '@/updates/UpdateSheet';
import { startDeskSync } from '@/desk/sync';
import { startDragResetSync } from '@/drag/dragActions';
import { DragLayer } from '@/drag/DragLayer';
import { CloseAnimation } from '@/launch/CloseAnimation';
import { startLaunchReturnSync } from '@/launch/launchStore';
import { useColors } from '@/hooks/useColors';
import { usePageResume } from '@/hooks/usePageResume';
import { startNotificationBadgeSync } from '@/hooks/usePackagesWithNotifications';
import { MessagesPane } from '@/components/MessagesPane';
import { PortalHost } from '@/ui/Portal';
import { startAppCardsSync } from '@/external/apps';
import { startFlightCheckinSync } from '@/root/widgets/flight/checkin';
import { startOwnLiveUpdates } from '@/live/ownLiveUpdates';
import { startCardActivity } from '@/root/cardActivity';
import { startShortcutPinSync } from '@/data/shortcutTiles';
import { startHapticsSync } from '@/utils/haptics';

// Hold the native splash until the first real frame has laid out, so the user
// goes straight from splash to a populated home screen with no blank flash.
void SplashScreen.preventAutoHideAsync();
SplashScreen.setOptions({ duration: 150, fade: true });

// Keys typed into cards before Settings → Connections existed move there - before any card fetches.
adoptCardKeys();

markEarlyUser();

// Before anything is drawn: clear what was saved for widgets that are no longer part of Leaf.
pruneRemovedCards();
// Notes each request when Settings → Advanced → Connection log is on (and does nothing otherwise).
installRequestLogging();

/**
 * Coming back from an app, the window can briefly report no status bar inset, which drops every
 * top-anchored thing (the pinned strip) under the clock. The status bar is always there: the inset never
 * reads smaller than its height.
 */
function StableInsets({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  // The status bar's height is the biggest top inset ever seen (the system's own figure is unreliable edge-to-edge).
  const [tallest, setTallest] = useState(0);
  useEffect(() => {
    setTallest((before) => Math.max(before, insets.top, RNStatusBar.currentHeight ?? 0));
  }, [insets.top]);
  const top = Math.max(insets.top, tallest);
  const value = useMemo(() => ({ ...insets, top }), [insets, top]);
  return <SafeAreaInsetsContext.Provider value={value}>{children}</SafeAreaInsetsContext.Provider>;
}

/**
 * Nothing async gates the first render: fonts are embedded at build time
 * (expo-font plugin in app.json), and every store hydrates synchronously from
 * MMKV. The app list re-syncs from native in the background after first paint.
 */
export default function RootLayout() {
  const colors = useColors();
  const theme = useUiStore((state) => state.theme);
  const accentTone = useUiStore((state) => state.accentTone);
  const backgroundUri = useBackgroundUri();
  const blurTargetRef = useRef<View>(null);
  const sheetApp = useAppSheetStore((state) => state.app);
  const closeSheet = useAppSheetStore((state) => state.close);
  // Coming back to Leaf: drop any half-finished gesture state (see usePageResume).
  usePageResume();

  // Light/Dark with a Canopy background: we draw the picture ourselves (sharp),
  // which is what lets the surfaces on top frost it (from a blurred copy of the
  // same picture) - Android can't blur the system wallpaper for apps.
  const drawsPicture = THEME_SHOWS_WALLPAPER[theme] && backgroundUri !== null;

  useEffect(() => {
    // Reading codes from texts: the native side keeps its own copy of the switch (a restore can change it).
    setSmsCodes(useUiStore.getState().smsCodes);
    startInstalledAppsSync();
    startNotificationBadgeSync();
    startIconPackSync();
    startBackgroundSync();
    startHapticsSync();
    startLiveSync();
    startFlightCheckinSync();
    startAppCardsSync();
    startOwnLiveUpdates();
    startCardActivity();
    startShortcutPinSync();
    startLaunchReturnSync(() => Dimensions.get('window'));
    startDragResetSync();
    showChangelogAfterUpdate();
    startDeskSync();
    startUpdateSync();
    const stopUsage = startUsageSync();
    const stopWellbeing = startWellbeingSync();
    return () => {
      stopUsage();
      stopWellbeing();
    };
  }, []);

  const onFirstLayout = useCallback(() => SplashScreen.hide(), []);

  return (
    <GestureHandlerRootView style={styles.fill}>
      <KeyboardProvider>
        <SafeAreaProvider>
          <StableInsets>
          <View
            style={[styles.fill, { backgroundColor: drawsPicture ? colors.backgroundSolid : colors.background }]}
            onLayout={onFirstLayout}
          >
            {drawsPicture ? (
              <View ref={blurTargetRef} style={StyleSheet.absoluteFill}>
                <Image
                  source={{ uri: backgroundUri }}
                  style={StyleSheet.absoluteFill}
                  contentFit="cover"
                  transition={0}
                />
                {/* Classic tints the picture; Glass leaves it as is (its page background is transparent). */}
                <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.background }]} />
              </View>
            ) : null}

            <BlurTargetContext.Provider value={drawsPicture ? blurTargetRef : null}>
              {/* Light's pages show your picture, so status icons stay white there; only Sun is white. */}
              <StatusBar style={theme === 'sun' || (theme === 'accent' && accentTone === 'light') ? 'dark' : 'light'} />
              <Stack
                screenOptions={{
                  headerShown: false,
                  animation: 'none',
                  contentStyle: { backgroundColor: 'transparent' },
                }}
              />
              {/* Pinned cards held at the top of every page (when set to keep them on screen). */}
              <StickyPinnedStrip />
              {/* GPS navigation: follows the drive, and shows the next turn over every page. */}
              <NavRunner />
              <NavStrip />
              <BottomBar />
              {/* One app sheet for every page (long-press a tile). */}
              <AppActionsSheet app={sheetApp} onClose={closeSheet} />
              {/* Which cards are on: opened from Leaf on Root, or Settings. */}
              <CardsSheet />
              {/* A card added that several archived cards left data for: which to restore. */}
              <RestoreArchiveSheet />
              {/* What's new: from Settings, and once after an update. */}
              <ChangelogSheet />
              {/* A newer Leaf: from Settings, and At a Glance. */}
              <UpdateSheet />
              {/* Whose work Leaf uses: from the end of the tour, and Settings. */}
              <CreditsSheet />
              {/* The one-time "explore settings" prompt after an update to 1.5. */}
              <ExploreSettingsSheet />
              {/* The one-time "supercharge Leaf Assistant" prompt after an update to 1.6, for people already using it. */}
              <SuperchargeSheet />
              <TourSheet />
              {/* Leaf Assistant: ask your cards a question. */}
              <AssistantSheet />
              {/* Leaf Assistant's pull-down: a blob from the camera that drops into the sheet. */}
              <PullDownInvoke />
              {/* Swipe down on Tiles: message notifications as cards (reply, clear, queue). */}
              <MessagesPane />
              <PortalHost />
              {/* A dragged tile and its drop zones, above sheets and the bar. */}
              <DragLayer />
              {/* Coming home: the app collapses back into its tile or the Leaf (Settings → Close animation). */}
              <CloseAnimation />
            </BlurTargetContext.Provider>
          </View>
          </StableInsets>
        </SafeAreaProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
});
