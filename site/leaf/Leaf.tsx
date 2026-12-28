/** Leaf's own pieces, put together as src/app/_layout.tsx does, for a browser. The website's phone and Leaf Runtime's are both this. */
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
import { THEME_SHOWS_WALLPAPER } from '@/consts/colors';
import { PageId } from '@/consts/pages';
import { BlurTargetContext } from '@/context/BlurTargetContext';
import { useAppSheetStore } from '@/data/appSheetStore';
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

import { startFeed } from './phone/feed';
import { Screens } from './phone/Screens';
import { TourSearch } from './phone/Search';
import { tour } from './phone/tour';

interface ShellProps {
  /** The picture behind, for a theme that shows one. */
  wall: string | null;
  insets: { top: number; bottom: number; left: number; right: number };
  children: React.ReactNode;
  /** What's over even the sheets: the status bar, toasts. */
  over?: React.ReactNode;
}

/** The phone itself: the wallpaper, what every screen needs around it, and what can open over any of them. */
export function Shell({ wall, insets, children, over }: ShellProps) {
  const colors = useColors();
  const pictured = THEME_SHOWS_WALLPAPER[useUiStore((state) => state.theme)] && !!wall;
  const behind = useRef<View>(null);
  const app = useAppSheetStore((state) => state.app);
  const closeApp = useAppSheetStore((state) => state.close);
  const size = useWindowDimensions();
  return (
    <GestureHandlerRootView style={{ width: size.width, height: size.height, overflow: 'hidden' }}>
      <KeyboardProvider>
        <SafeAreaProvider>
          <SafeAreaInsetsContext.Provider value={insets}>
            <View style={[StyleSheet.absoluteFill, { backgroundColor: pictured ? colors.backgroundSolid : colors.background }]}>
              {pictured ? (
                <View ref={behind} style={StyleSheet.absoluteFill}>
                  <Image source={{ uri: wall! }} style={StyleSheet.absoluteFill} contentFit="cover" />
                  <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.background }]} />
                </View>
              ) : null}
              <BlurTargetContext.Provider value={pictured ? behind : null}>
                {children}
                <AppActionsSheet app={app} onClose={closeApp} />
                <CardsSheet />
                <RestoreArchiveSheet />
                <MessagesPane />
                <AssistantSheet />
                <PortalHost />
                <DragLayer />
                {over}
              </BlurTargetContext.Provider>
            </View>
          </SafeAreaInsetsContext.Provider>
        </SafeAreaProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  );
}

/** Its three pages. `frame`: it draws a phone's status bar and pill. */
export function Leaf({ frame, ...shell }: Omit<ShellProps, 'children' | 'over'> & { frame: boolean }) {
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
    <Shell {...shell} over={<Screens frame={frame} />}>
      <Pager pages={{ [PageId.Root]: <RootPage />, [PageId.Tiles]: <TilesPage />, [PageId.Drawer]: <DrawerPage /> }} />
      <StickyPinnedStrip />
      <BottomBar />
      <TourSearch />
    </Shell>
  );
}
