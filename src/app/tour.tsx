import { router } from 'expo-router';
import {
  ArrowLeft,
  Bell,
  Grid3x3,
  Hand,
  Layers,
  Leaf as LeafGlyph,
  LayoutGrid,
  Palette,
  Pin,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  type LucideIcon,
} from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { BackHandler, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, FadeOut, Keyframe, useAnimatedStyle, withTiming } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { WIDGET_ORDER, WIDGETS } from '@/root/registry';
import { PressableSurface, Surface, SurfaceFill } from '@/ui/Surface';
import { haptics } from '@/utils/haptics';

interface Slide {
  id: string;
  Icon: LucideIcon;
  title: string;
  sub: string;
  /** "Gesture - what it does" lines. */
  points?: { how: string; what: string }[];
  /** Shows every widget as a chip grid. */
  widgets?: boolean;
}

const SLIDES: Slide[] = [
  {
    id: 'pages',
    Icon: Layers,
    title: 'Three pages',
    sub: 'Swipe sideways between them. Home always lands on Tiles, and back from Root or Drawer returns there.',
    points: [
      { how: 'Root', what: 'A feed of widget cards - weather, news, notes, timers and more.' },
      { how: 'Tiles', what: 'Home. Your apps, grouped into drawers.' },
      { how: 'Drawer', what: 'Every app, A to Z.' },
    ],
  },
  {
    id: 'tiles',
    Icon: LayoutGrid,
    title: 'Tiles',
    sub: 'Your home screen: one heavy-lettered row per drawer.',
    points: [
      { how: 'Tap a name', what: 'Opens the drawer inline, apps in a 5-column grid.' },
      { how: 'Swipe down', what: 'Collapses every drawer; swipe down again to bring them back.' },
      { how: 'Hold a name', what: 'Rename, change the glyph, reorder, delete or pick its apps.' },
      { how: 'Notifications', what: 'A short accent dash after a name, or a dot on a tile, means an app has one.' },
      { how: 'Tile styles', what: 'Classic, Highlight, Marker or Wide - Wide shows shortcut chips like “New tab”.' },
    ],
  },
  {
    id: 'pinned',
    Icon: Pin,
    title: 'Pinned & folders',
    sub: 'Keep the things you use most within thumb reach.',
    points: [
      { how: 'Pin an app', what: 'It sits just above the bar, always in reach.' },
      { how: 'Pin a card', what: 'A Root widget becomes a slim strip at the top of Tiles.' },
      { how: 'Folders', what: 'Group apps and shortcuts into one tile - tap to open it out beside the folder.' },
      { how: 'Tuck away', what: 'Optionally hide pinned tiles below the screen; swipe up from the bottom to bring them back.' },
    ],
  },
  {
    id: 'drawer',
    Icon: Grid3x3,
    title: 'The Drawer',
    sub: 'Every app, alphabetical, with letter headers.',
    points: [
      { how: 'A–Z rail', what: 'Drag along the right edge to jump to a letter.' },
      { how: 'Hold, then drag', what: 'Pick an app up and drop it into a drawer on Tiles.' },
    ],
  },
  {
    id: 'hold',
    Icon: Hand,
    title: 'Hold anything',
    sub: 'Holding an app - on Tiles, in the Drawer or in search - opens its sheet.',
    points: [
      { how: 'Look', what: 'Tile style, and which drawer or folder it lives in.' },
      { how: 'Name & icon', what: 'Give an app your own name, or a picture from your gallery as its icon.' },
      { how: 'Actions', what: 'Pin, hide, app info and uninstall.' },
      { how: 'Shortcuts', what: 'Every shortcut the app offers - any of them can become its own tile.' },
      { how: 'Hold, then move', what: 'Keep your finger down and drag to rearrange or move it between drawers.' },
    ],
  },
  {
    id: 'search',
    Icon: Search,
    title: 'Search',
    sub: 'Tap the bar. The best match sits right above the keyboard.',
    points: [
      { how: 'Tiles & Drawer', what: 'Search apps and their shortcuts - “chrome incog”. Hold a result for its sheet.' },
      { how: 'On Root', what: 'Search your widgets, or type a command: “timer 5m”, “weather perth”, “2*2”.' },
    ],
  },
  {
    id: 'leaf',
    Icon: LeafGlyph,
    title: 'The Leaf button',
    sub: 'The circle at the end of the bar.',
    points: [
      { how: 'Hold', what: 'A menu grows upward. Drag to an item and let go to run it.' },
      { how: 'Everywhere', what: 'Theme switches and Settings.' },
      { how: 'Per page', what: 'Root adds “Add widget” and “Cards” (switch cards on and off); Tiles adds “New drawer”.' },
    ],
  },
  {
    id: 'widgets',
    Icon: LayoutGrid,
    title: 'Root widgets',
    sub: 'Add as many cards as you like, in any order. Each one has its own settings.',
    widgets: true,
  },
  {
    id: 'cards',
    Icon: SlidersHorizontal,
    title: 'Working with cards',
    sub: 'Every card behaves the same way.',
    points: [
      { how: '→ / ↓', what: 'Tap a card’s title arrow to collapse or expand it.' },
      { how: 'Swipe left', what: 'From a card’s right edge: pin, full screen, settings, delete.' },
      { how: 'Settings', what: 'Open inside the card - its position, plus the widget’s own options.' },
      { how: 'Android widgets', what: 'Host any real Android widget in the same frame.' },
    ],
  },
  {
    id: 'live',
    Icon: Bell,
    title: 'Live notifications',
    sub: 'When an app posts something ongoing - music, a delivery, a timer - a Live card appears on Root by itself.',
    points: [
      { how: 'Shaped by content', what: 'A player, a progress bar or segmented progress - chosen from what the app posts.' },
      { how: 'Pin it', what: 'Keep the Live card on Tiles, and hide any app you don’t want in it.' },
    ],
  },
  {
    id: 'look',
    Icon: Palette,
    title: 'Make it yours',
    sub: 'Settings → the look.',
    points: [
      { how: 'Theme', what: 'Dark and Light tint your background; Focus is pure black; Sun is pure white.' },
      { how: 'Surfaces', what: 'Classic (flat) or Glass (frosted).' },
      { how: 'Accent & font', what: 'Any accent colour - lime by default - and a choice of typefaces.' },
      { how: 'Background & icons', what: 'Your wallpaper, Unsplash pictures, and icon packs.' },
    ],
  },
  {
    id: 'yours',
    Icon: ShieldCheck,
    title: 'Yours to keep',
    sub: 'A few things that keep Leaf tidy.',
    points: [
      { how: 'Hidden apps', what: 'Hide apps from Tiles and the Drawer, and choose whether search still finds them.' },
      { how: 'Haptics', what: 'Tune the feedback.' },
      { how: 'Backup', what: 'Save your setup to a file and restore it later.' },
      { how: 'Settings search', what: 'Type in the bar on the Settings screen to find any option.' },
    ],
  },
];

/** Each slide comes in from the side it's coming from. */
const enterFrom = (dir: 1 | -1) =>
  new Keyframe({
    0: { opacity: 0, transform: [{ translateX: dir * 40 }] },
    100: { opacity: 1, transform: [{ translateX: 0 }], easing: Easing.out(Easing.cubic) },
  }).duration(280);

/**
 * The long tour: every part of Leaf, one slide at a time. Reached from
 * Settings → "Take the tour"; nothing here changes any setting.
 */
export default function Tour() {
  const colors = useColors();
  const fonts = useFontFamily();
  const [index, setIndex] = useState(0);
  const [dir, setDir] = useState<1 | -1>(1);
  const slide = SLIDES[index];
  const last = index === SLIDES.length - 1;

  const done = useCallback(() => {
    haptics.success();
    router.back();
  }, []);

  const go = useCallback(
    (by: 1 | -1) => {
      const next = index + by;
      if (next < 0 || next >= SLIDES.length) return;
      haptics.step();
      setDir(by);
      setIndex(next);
    },
    [index],
  );

  // Back steps back through the slides, then leaves the tour.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (index === 0) return false;
      go(-1);
      return true;
    });
    return () => sub.remove();
  }, [index, go]);

  return (
    <View style={styles.fill}>
      <SurfaceFill material="card" />
      <SafeAreaView style={styles.fill} edges={['top', 'bottom']}>
        <View style={styles.top}>
          <View style={styles.progress}>
            {SLIDES.map((s, i) => (
              <Dash key={s.id} state={i < index ? 'done' : i === index ? 'now' : 'todo'} />
            ))}
          </View>
          {last ? null : (
            <Pressable onPress={done} hitSlop={12} style={styles.skip}>
              <Text style={[styles.skipLabel, { color: colors.textMuted, fontFamily: fonts.medium }]}>Skip</Text>
            </Pressable>
          )}
        </View>

        <Animated.View key={slide.id} entering={enterFrom(dir)} exiting={FadeOut.duration(120)} style={styles.fill}>
          <ScrollView contentContainerStyle={styles.page} showsVerticalScrollIndicator={false}>
            <Surface material="inset" radius={22} style={styles.iconBox}>
              <slide.Icon size={28} color={colors.accent} />
            </Surface>
            <Text style={[styles.title, { color: colors.text, fontFamily: fonts.heavy }]}>{slide.title}</Text>
            <Text style={[styles.sub, { color: colors.textMuted, fontFamily: fonts.regular }]}>{slide.sub}</Text>

            {slide.points ? (
              <View style={styles.points}>
                {slide.points.map((p) => (
                  <View key={p.how} style={styles.point}>
                    <Text style={[styles.how, { color: colors.text, fontFamily: fonts.bold }]}>{p.how}</Text>
                    <Text style={[styles.what, { color: colors.textMuted, fontFamily: fonts.regular }]}>{p.what}</Text>
                  </View>
                ))}
              </View>
            ) : null}

            {slide.widgets ? (
              <View style={styles.chips}>
                {WIDGET_ORDER.map((type) => {
                  const def = WIDGETS[type];
                  return (
                    <Surface key={type} material="inset" radius={18} style={styles.chip}>
                      <def.Icon size={16} color={colors.text} />
                      <Text style={[styles.chipLabel, { color: colors.text, fontFamily: fonts.medium }]}>{def.name}</Text>
                    </Surface>
                  );
                })}
              </View>
            ) : null}
          </ScrollView>
        </Animated.View>

        <View style={styles.footer}>
          {index > 0 ? (
            <Pressable onPress={() => go(-1)} hitSlop={12} style={styles.back}>
              <ArrowLeft size={18} color={colors.textMuted} />
              <Text style={[styles.backLabel, { color: colors.textMuted, fontFamily: fonts.medium }]}>Back</Text>
            </Pressable>
          ) : (
            <View />
          )}
          <PressableSurface material="accent" radius={26} style={styles.next} onPress={last ? done : () => go(1)}>
            <Text style={[styles.nextLabel, { color: colors.accentInk, fontFamily: fonts.bold }]}>
              {last ? 'Done' : 'Next'}
            </Text>
          </PressableSurface>
        </View>
      </SafeAreaView>
    </View>
  );
}

function Dash({ state }: { state: 'done' | 'now' | 'todo' }) {
  const colors = useColors();
  const style = useAnimatedStyle(() => ({
    width: withTiming(state === 'now' ? 20 : 6, { duration: 240 }),
    backgroundColor: state === 'todo' ? colors.borderStrong : colors.accent,
    opacity: withTiming(state === 'done' ? 0.5 : 1, { duration: 240 }),
  }));
  return <Animated.View style={[styles.dash, style]} />;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 8,
  },
  progress: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 1 },
  dash: { height: 6, borderRadius: 3 },
  skip: { paddingLeft: 12 },
  skipLabel: { fontSize: 15 },
  page: { flexGrow: 1, paddingHorizontal: 20, paddingTop: 24, paddingBottom: 24, gap: 10 },
  iconBox: { width: 60, height: 60, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  title: { fontSize: 34, letterSpacing: -0.5 },
  sub: { fontSize: 16, lineHeight: 22 },
  points: { marginTop: 16, gap: 16 },
  point: { gap: 2 },
  how: { fontSize: 16 },
  what: { fontSize: 15, lineHeight: 21 },
  chips: { marginTop: 16, flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, height: 40 },
  chipLabel: { fontSize: 14 },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 12,
    paddingTop: 8,
  },
  back: { flexDirection: 'row', alignItems: 'center', gap: 6, padding: 8 },
  backLabel: { fontSize: 16 },
  next: { height: 52, paddingHorizontal: 32, alignItems: 'center', justifyContent: 'center' },
  nextLabel: { fontSize: 17 },
});
