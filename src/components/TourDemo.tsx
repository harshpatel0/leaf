import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { SettingMediaView } from '@/ui/SettingMediaView';
import { Surface } from '@/ui/Surface';

const EASE = Easing.inOut(Easing.cubic);

/**
 * The picture above a tour slide. A recorded clip or screenshot wins (add `tour:<slide id>` to SETTING_MEDIA);
 * otherwise a small drawn animation if the slide has one; otherwise nothing. Drawn ones are all-code so the APK stays small.
 */
export function TourDemo({ id }: { id: string }) {
  const Demo = DEMOS[id];
  return (
    <>
      <SettingMediaView id={`tour:${id}`} bare />
      {Demo ? <Demo /> : null}
    </>
  );
}

const DEMOS: Record<string, () => React.JSX.Element> = { pages: PagesDemo, leaf: LeafDemo };

function Finger({ style }: { style: object }) {
  const colors = useColors();
  return <Animated.View style={[styles.finger, { backgroundColor: colors.accent }, style]} />;
}

/** Swipe left to Root, back to Tiles, right to Drawer, back. */
function PagesDemo() {
  const colors = useColors();
  const fonts = useFontFamily();
  const [w, setW] = useState(0);
  const page = useSharedValue(1);
  useEffect(() => {
    const go = (to: number) => withTiming(to, { duration: 600, easing: EASE });
    page.value = withRepeat(
      withSequence(withDelay(900, go(0)), withDelay(900, go(1)), withDelay(900, go(2)), withDelay(900, go(1))),
      -1,
    );
  }, [page]);
  const row = useAnimatedStyle(() => ({ transform: [{ translateX: -page.value * w }] }));
  // The finger rides along, moving a little further than the page so it reads as a drag.
  const finger = useAnimatedStyle(() => ({ transform: [{ translateX: -page.value * 24 }] }));
  return (
    <Surface material="inset" radius={22} style={styles.stage}>
      <View style={styles.window} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
        <Animated.View style={[styles.pages, { width: w * 3 }, row]}>
          {['Root', 'Tiles', 'Drawer'].map((name, i) => (
            <View key={name} style={[styles.page, { width: w }]}>
              <Text style={[styles.pageName, { color: colors.text, fontFamily: fonts.heavy }]}>{name}</Text>
              {[0.7, 0.5, 0.6].map((frac, j) => (
                <View
                  key={j}
                  style={[
                    styles.bar,
                    { width: `${frac * 100}%`, backgroundColor: i === 0 ? colors.accent : colors.borderStrong },
                  ]}
                />
              ))}
            </View>
          ))}
        </Animated.View>
        <Finger style={[styles.fingerLow, finger]} />
      </View>
    </Surface>
  );
}

/** Hold the Leaf, a menu grows up, drag to an item. */
function LeafDemo() {
  const colors = useColors();
  const fonts = useFontFamily();
  const open = useSharedValue(0);
  const pick = useSharedValue(0);
  useEffect(() => {
    open.value = withRepeat(
      withSequence(
        withDelay(800, withTiming(1, { duration: 450, easing: EASE })),
        withDelay(1200, withTiming(0, { duration: 250 })),
      ),
      -1,
    );
    // The same 2.7 s loop as the menu's, or the two drift apart.
    pick.value = withRepeat(
      withSequence(withDelay(1500, withTiming(1, { duration: 500, easing: EASE })), withDelay(700, withTiming(0, { duration: 0 }))),
      -1,
    );
  }, [open, pick]);
  const menu = useAnimatedStyle(() => ({
    opacity: open.value,
    transform: [{ translateY: (1 - open.value) * 24 }, { scale: 0.85 + open.value * 0.15 }],
  }));
  const finger = useAnimatedStyle(() => ({ transform: [{ translateY: -pick.value * 62 }] }));
  const hot = useAnimatedStyle(() => ({ opacity: pick.value }));
  const labels = ['Settings', 'Theme'];
  return (
    <Surface material="inset" radius={22} style={styles.stage}>
      <View style={styles.leafWrap}>
        <Animated.View style={[styles.menu, menu]}>
          {labels.map((label, i) => (
            <View key={label} style={styles.menuItem}>
              {i === 1 ? <Animated.View style={[StyleSheet.absoluteFill, styles.menuHot, { backgroundColor: colors.accent }, hot]} /> : null}
              <Text style={[styles.menuText, { color: colors.text, fontFamily: fonts.medium }]}>{label}</Text>
            </View>
          ))}
        </Animated.View>
        <View style={[styles.leafDot, { backgroundColor: colors.text }]} />
        <Finger style={[styles.leafFinger, finger]} />
      </View>
    </Surface>
  );
}

const styles = StyleSheet.create({
  stage: { height: 170, marginTop: 8, marginBottom: 6, overflow: 'hidden' },
  window: { flex: 1, overflow: 'hidden' },
  pages: { flex: 1, flexDirection: 'row' },
  page: { padding: 20, gap: 8, justifyContent: 'center' },
  pageName: { fontSize: 26, marginBottom: 4 },
  bar: { height: 10, borderRadius: 5, opacity: 0.8 },
  finger: { position: 'absolute', width: 28, height: 28, borderRadius: 14, opacity: 0.55 },
  fingerLow: { bottom: 14, alignSelf: 'center' },
  leafWrap: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', paddingBottom: 18 },
  menu: { gap: 4, marginBottom: 12, alignItems: 'center' },
  menuItem: { minWidth: 110, paddingVertical: 6, paddingHorizontal: 14, borderRadius: 14, alignItems: 'center', overflow: 'hidden' },
  menuHot: { opacity: 0, borderRadius: 14 },
  menuText: { fontSize: 14 },
  leafDot: { width: 36, height: 36, borderRadius: 18 },
  leafFinger: { bottom: 18 + 4 },
});
