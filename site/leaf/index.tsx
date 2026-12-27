/**
 * Leaf on its website: the real thing, from src/, with made-up messages, cards and a few apps (made/) where a phone's would be.
 * Nothing in it asks anything of the internet (made/web.ts, which has to come first).
 */
import './made/web';
import '../../desktop/ui/styles';
import './phone/browser';

import { registerRootComponent } from 'expo';
import { Image } from 'expo-image';
import { useEffect, useRef } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { SafeAreaInsetsContext, SafeAreaProvider } from 'react-native-safe-area-context';

import { AssistantSheet } from '@/assistant/AssistantSheet';
import { AppActionsSheet } from '@/components/AppActionsSheet';
import { BottomBar } from '@/components/BottomBar';
import { MessagesPane } from '@/components/MessagesPane';
import { Pager } from '@/components/Pager';
import { DrawerPage } from '@/components/pages/DrawerPage';
import { RootPage } from '@/components/pages/RootPage';
import { TilesPage } from '@/components/pages/TilesPage';
import { StickyPinnedStrip } from '@/components/pinned/StickyPinnedStrip';
import { isLightTheme, THEME_SHOWS_WALLPAPER } from '@/consts/colors';
import { PageId } from '@/consts/pages';
import { BlurTargetContext } from '@/context/BlurTargetContext';
import { useAppSheetStore } from '@/data/appSheetStore';
import { useInstalledAppsStore } from '@/data/installedAppsStore';
import { startLiveSync } from '@/data/liveStore';
import { startUsageSync } from '@/data/usageStore';
import { useUiStore } from '@/data/uiStore';
import { startDragResetSync } from '@/drag/dragActions';
import { DragLayer } from '@/drag/DragLayer';
import { useColors } from '@/hooks/useColors';
import { startNotificationBadgeSync } from '@/hooks/usePackagesWithNotifications';
import { CardsSheet } from '@/root/CardsSheet';
import { RestoreArchiveSheet } from '@/root/RestoreArchiveSheet';
import { PortalHost } from '@/ui/Portal';

import { Bento } from './Bento';
import { drawFor } from './made/apps';
import { switchOn } from './made/cards';
import { setFor } from './made/film';
import { layOut } from './made/rest';
import { startFeed } from './phone/feed';
import { BOTTOM, Screens, TOP } from './phone/Screens';
import { TourSearch } from './phone/Search';
import { tour } from './phone/tour';

// The website's own copies.
const wall = new URL('../media/wall.jpg', location.href).href;
for (const name of ['400Regular', '500Medium', '600SemiBold', '700Bold', '800ExtraBold']) {
  const font = new FontFace(`Jost_${name}`, `url(${new URL(`../fonts/jost-${name.slice(0, 3)}.ttf`, location.href).href})`);
  document.fonts.add(font);
  void font.load();
}
/** Filling a real phone's screen, which has its own clock. */
const whole = location.search === '?whole';
const INSETS = { top: whole ? 12 : TOP, bottom: whole ? 8 : BOTTOM, left: 0, right: 0 };

/** Every card, side by side, for the page to slide along. */
const cards = location.search === '?cards';

switchOn(wall);
if (cards) layOut();
/** Being filmed. */
const clip = new URLSearchParams(location.search).get('film');
if (clip) setFor(clip);
void useInstalledAppsStore.getState().refresh();
// The apps' icons are white lines, or dark ones on a light theme.
useUiStore.subscribe(({ theme, accentTone }) => void (drawFor(isLightTheme(theme, accentTone)) && useInstalledAppsStore.getState().refresh()));

function Leaf() {
  const colors = useColors();
  const pictured = THEME_SHOWS_WALLPAPER[useUiStore((state) => state.theme)];
  const behind = useRef<View>(null);
  const app = useAppSheetStore((state) => state.app);
  const closeApp = useAppSheetStore((state) => state.close);
  const size = useWindowDimensions();
  useEffect(() => {
    startNotificationBadgeSync();
    startLiveSync();
    startDragResetSync();
    const stop = startUsageSync();
    void startFeed();
    Object.assign(window, { leaf: tour });
    if (window.parent !== window) window.parent.postMessage('leaf', location.origin);
    return stop;
  }, []);
  return (
    <GestureHandlerRootView style={{ width: size.width, height: size.height, overflow: 'hidden' }}>
      <KeyboardProvider>
        <SafeAreaProvider>
          <SafeAreaInsetsContext.Provider value={INSETS}>
            <View style={[StyleSheet.absoluteFill, { backgroundColor: pictured ? colors.backgroundSolid : colors.background }]}>
              {pictured ? (
                <View ref={behind} style={StyleSheet.absoluteFill}>
                  <Image source={{ uri: wall }} style={StyleSheet.absoluteFill} contentFit="cover" />
                  <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.background }]} />
                </View>
              ) : null}
              <BlurTargetContext.Provider value={pictured ? behind : null}>
                <Pager pages={{ [PageId.Root]: <RootPage />, [PageId.Tiles]: <TilesPage />, [PageId.Drawer]: <DrawerPage /> }} />
                <StickyPinnedStrip />
                <BottomBar />
                <TourSearch />
                <AppActionsSheet app={app} onClose={closeApp} />
                <CardsSheet />
                <RestoreArchiveSheet />
                <MessagesPane />
                <AssistantSheet />
                <PortalHost />
                <DragLayer />
                <Screens frame={!whole} />
              </BlurTargetContext.Provider>
            </View>
          </SafeAreaInsetsContext.Provider>
        </SafeAreaProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  );
}

registerRootComponent(cards ? Bento : Leaf);
