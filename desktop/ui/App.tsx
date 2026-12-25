import { useEffect } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { PageId } from '@/consts/pages';
import { useUiStore } from '@/data/uiStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { PortalHost } from '@/ui/Portal';
import { Surface } from '@/ui/Surface';

import { FEATURES } from './features';
import { start, useLink } from './link/link';
import { Main } from './Main';
import { Asking } from './parts/Asking';
import { loadFont } from './parts/fonts';

export function App() {
  const colors = useColors();
  const family = useUiStore((state) => state.fontFamily);
  useEffect(() => void loadFont(family), [family]);
  useEffect(() => {
    // Leaf's cards rest unless they're on the page that's showing, which here they always are.
    useUiStore.setState({ currentPage: PageId.Root, settledPage: PageId.Root, nearPage: PageId.Root });
    void start(FEATURES);
  }, []);
  return (
    <GestureHandlerRootView style={styles.fill}>
      <KeyboardProvider>
        <SafeAreaProvider>
          <View style={[styles.fill, { backgroundColor: colors.backgroundSolid }]}>
            <ScrollView contentContainerStyle={styles.page}>
              <Main />
            </ScrollView>
            <Notice />
            <PortalHost />
            <Asking />
          </View>
        </SafeAreaProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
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
  if (!notice) return null;
  return (
    <Surface material="sheet" radius={22} style={styles.notice}>
      <Text accessibilityLiveRegion="polite" style={[styles.noticeText, { fontFamily: fonts.medium, color: colors.text }]}>{notice}</Text>
    </Surface>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  page: { width: '100%', maxWidth: 520, alignSelf: 'center', padding: 16, gap: 12 },
  notice: { position: 'absolute', bottom: 24, alignSelf: 'center', maxWidth: 480, paddingHorizontal: 20, paddingVertical: 14 },
  noticeText: { fontSize: 14, lineHeight: 20 },
});
