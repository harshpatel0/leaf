import { useEffect, useRef, type ReactNode } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { THEME_SHOWS_WALLPAPER } from '@/consts/colors';
import { BlurTargetContext } from '@/context/BlurTargetContext';
import { CreditsSheet } from '@/components/CreditsSheet';
import { useBackgroundUri } from '@/data/backgroundStore';
import { useUiStore } from '@/data/uiStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { PortalHost } from '@/ui/Portal';
import { Surface } from '@/ui/Surface';

import { FEATURES } from './features';
import type { WindowFeature } from './link/feature';
import { start, useLink } from './link/link';
import { Main } from './Main';
import { Asking } from './parts/Asking';
import { AskName } from './parts/AskName';
import { loadFont } from './parts/fonts';
import { MenuHost } from './parts/Menu';
import { Fetching } from './parts/Fetching';
import { Moving } from './parts/Moving';
import { PickTime } from './parts/PickTime';
import { Settings } from './Settings';

/** What LeafDesk's windows have in common: Leaf's look, what can come up over a page, and the link to the phone for the features given. */
export function Shell({ features, children }: { features: WindowFeature[]; children: ReactNode }) {
  const colors = useColors();
  const theme = useUiStore((state) => state.theme);
  const family = useUiStore((state) => state.fontFamily);
  const uri = useBackgroundUri();
  const behind = useRef<View>(null);
  const drawsPicture = THEME_SHOWS_WALLPAPER[theme] && uri !== null;
  useEffect(() => void loadFont(family), [family]);
  useEffect(() => {
    // For what you select (web.ts).
    const { style } = document.documentElement;
    style.setProperty('--accent', colors.accent);
    style.setProperty('--accent-ink', colors.accentInk);
  }, [colors.accent, colors.accentInk]);
  useEffect(() => {
    void start(features);
  }, [features]);
  return (
    <GestureHandlerRootView style={styles.fill}>
      <KeyboardProvider>
        <SafeAreaProvider>
          <View style={[styles.fill, { backgroundColor: colors.backgroundSolid }]}>
            {drawsPicture ? (
              <View ref={behind} style={StyleSheet.absoluteFill}>
                <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="cover" accessible={false} />
                {/* Classic tints the picture, as on the phone. Glass leaves it as it is. */}
                <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.background }]} />
              </View>
            ) : null}
            <BlurTargetContext.Provider value={drawsPicture ? behind : null}>
              {children}
              <PortalHost />
              <PickTime />
              <AskName />
              <Asking />
              <MenuHost />
              <Notice />
            </BlurTargetContext.Provider>
          </View>
        </SafeAreaProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  );
}

export function App() {
  return (
    <Shell features={FEATURES}>
      <Main />
      <Settings />
      <CreditsSheet />
    </Shell>
  );
}

function Notice() {
  const colors = useColors();
  const fonts = useFontFamily();
  const notice = useLink((state) => state.notice);
  useEffect(() => {
    if (!notice) return;
    const gone = setTimeout(() => useLink.setState({ notice: null }), 6000);
    return () => clearTimeout(gone);
  }, [notice]);
  return (
    <View style={styles.noticeAt}>
      {notice ? (
        <Moving way="rise">
          <Surface material="sheet" radius={22} style={styles.notice}>
            <Text accessibilityLiveRegion="polite" style={[styles.noticeText, { fontFamily: fonts.medium, color: colors.text }]}>{notice}</Text>
          </Surface>
        </Moving>
      ) : null}
      <Fetching />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, minHeight: 0 },
  noticeAt: { position: 'absolute', bottom: 24, alignSelf: 'center', alignItems: 'center', gap: 8, maxWidth: 480, pointerEvents: 'none' },
  notice: { paddingHorizontal: 20, paddingVertical: 14 },
  noticeText: { fontSize: 14, lineHeight: 20 },
});
