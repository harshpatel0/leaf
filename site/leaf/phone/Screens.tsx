import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeOut, ZoomIn, ZoomOut } from 'react-native-reanimated';

import BlockedScreen from '@/app/blocked';
import { useUiStore } from '@/data/uiStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useNow } from '@/hooks/useNow';
import { formatClock } from '@/utils/formatTime';

import { appOf } from '../made/apps';

import { goHome, usePlace } from './launch';

export const TOP = 34;
export const BOTTOM = 18;

/** The time and the battery, as Android has them. */
export function StatusBar() {
  const theme = useUiStore((state) => state.theme);
  const inApp = usePlace((state) => state.app !== null);
  const fonts = useFontFamily();
  const color = theme === 'sun' && !inApp ? '#111' : '#fff';
  return (
    <View pointerEvents="none" style={styles.status}>
      <Text style={{ color, fontFamily: fonts.semibold, fontSize: 13 }}>{formatClock(useNow())}</Text>
      <View style={[styles.battery, { borderColor: color }]}><View style={{ flex: 0.8, borderRadius: 1, backgroundColor: color }} /></View>
    </View>
  );
}

/** What an app you open looks like, as there's nothing in any of them. */
function OpenApp({ name }: { name: string }) {
  const app = appOf(name);
  const fonts = useFontFamily();
  if (!app) return null;
  return (
    <Animated.View entering={ZoomIn.duration(240)} exiting={ZoomOut.duration(180)} style={[StyleSheet.absoluteFill, styles.app, { backgroundColor: app.back }]}>
      <Pressable accessibilityLabel="Go home" onPress={goHome} style={[StyleSheet.absoluteFill, styles.app]}>
        <Image source={{ uri: app.iconUri }} style={{ width: 96, height: 96 }} />
        <Text style={{ color: '#fff', fontFamily: fonts.bold, fontSize: 28 }}>{app.label}</Text>
        <Text style={{ color: '#fffc', fontFamily: fonts.regular, fontSize: 15 }}>Tap to go home</Text>
      </Pressable>
    </Animated.View>
  );
}

/** Whatever is over Leaf's three pages. */
export function Screens({ frame }: { frame: boolean }) {
  const { path, app } = usePlace();
  const colors = useColors();
  return (
    <>
      {path === '/blocked' ? (
        <Animated.View entering={FadeIn.duration(220)} exiting={FadeOut.duration(180)} style={[StyleSheet.absoluteFill, { backgroundColor: colors.backgroundSolid, paddingBottom: BOTTOM }]}>
          <BlockedScreen />
        </Animated.View>
      ) : null}
      {app ? <OpenApp name={app} /> : null}
      <Said />
      {frame ? <StatusBar /> : null}
      <View pointerEvents="none" style={[styles.pill, !frame && { display: 'none' }, { backgroundColor: app || path !== '/' ? '#fff' : colors.text }]} />
    </>
  );
}

function Said() {
  const said = usePlace((state) => state.said);
  const [gone, setGone] = useState(0);
  const fonts = useFontFamily();
  useEffect(() => {
    if (!said) return;
    const timer = setTimeout(() => setGone(said.at), 2600);
    return () => clearTimeout(timer);
  }, [said]);
  if (!said || said.at === gone) return null;
  return (
    <Animated.View key={said.at} entering={FadeInDown.duration(200)} exiting={FadeOut.duration(200)} pointerEvents="none" style={styles.said}>
      <Text accessibilityRole="alert" style={{ color: '#fff', fontFamily: fonts.medium, fontSize: 14, textAlign: 'center' }}>{said.words}</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  status: { position: 'absolute', top: 0, left: 0, right: 0, height: TOP, paddingHorizontal: 26, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  battery: { width: 22, height: 11, borderWidth: 1, borderRadius: 3, padding: 1, flexDirection: 'row' },
  app: { alignItems: 'center', justifyContent: 'center', gap: 14 },
  pill: { position: 'absolute', bottom: 7, alignSelf: 'center', width: 110, height: 4, borderRadius: 2, opacity: 0.7 },
  said: { position: 'absolute', bottom: 104, alignSelf: 'center', maxWidth: 290, paddingHorizontal: 18, paddingVertical: 11, borderRadius: 22, backgroundColor: '#26282d' },
});
