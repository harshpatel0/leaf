import { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, Pressable, StyleSheet, Text, useWindowDimensions, View, type LayoutChangeEvent } from 'react-native';
import Animated, { Extrapolation, interpolate, interpolateColor, useAnimatedRef, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { AddCardsDemo } from '@/showcase/AddCards';
import { AssistantDemo } from '@/showcase/AssistantDemo';
import { Clip } from '@/showcase/Clip';
import type { ClipId } from '@/showcase/clips';
import { Thanks } from '@/showcase/Thanks';
import { PressableSurface } from '@/ui/Surface';
import { haptics } from '@/utils/haptics';

interface Chapter {
  id: string;
  title: string;
  sub: string;
  /** A recording, or something drawn as you watch. */
  clip?: ClipId;
  live?: 'add' | 'assistant' | 'thanks';
}

/** What Leaf does, in the order you'd meet it. A few words each: the picture does the talking. */
const CHAPTERS: Chapter[] = [
  { id: 'tiles', clip: 'tiles', title: 'Your apps, in drawers', sub: 'Tap a name to open it.' },
  { id: 'root', clip: 'root', title: 'Cards for everything else', sub: 'Lists, weather, timers, trains. One swipe from home.' },
  { id: 'add', live: 'add', title: 'Add one with a tap', sub: 'Pick from over 25, right above the search bar.' },
  { id: 'glance', clip: 'glance', title: 'What matters now', sub: 'Messages, codes and parcels come to you. Reply on the spot.' },
  { id: 'assistant', live: 'assistant', title: 'Just ask', sub: 'Leaf Assistant works on your phone, from your cards.' },
  { id: 'pause', clip: 'pause', title: 'A moment to think', sub: 'Digital Wellbeing asks before the apps that eat your day.' },
  { id: 'desk', clip: 'desk', title: 'On your computer too', sub: 'LeafDesk, for Windows, Mac and Linux.' },
  { id: 'apps', clip: 'deskApps', title: 'Phone apps, side by side', sub: 'Open as many as you like on your computer, each in its own window.' },
  { id: 'thanks', live: 'thanks', title: 'With thanks', sub: 'To the people whose work you’ve just seen.' },
];

/**
 * What Leaf can do, a page at a time: swipe through, or Next. Shown on first run and from Settings → About Leaf. Only the
 * page you're on plays; its neighbours are ready so nothing pops in.
 */
export function Showcase({ doneLabel, onDone, onBack }: { doneLabel: string; onDone: () => void; onBack: () => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const { width } = useWindowDimensions();
  const pages = useAnimatedRef<Animated.ScrollView>();
  const scroll = useSharedValue(0);
  const [index, setIndex] = useState(0);
  const last = index === CHAPTERS.length - 1;

  const onScroll = useAnimatedScrollHandler((e) => {
    scroll.value = e.contentOffset.x;
  });
  const goTo = useCallback(
    (to: number) => {
      haptics.step();
      pages.current?.scrollTo({ x: to * width, animated: true });
      setIndex(to);
    },
    [pages, width],
  );

  // Back goes back a page, then out. Through a ref, so it's registered once and never jumps ahead of an open sheet's own.
  const back = useRef(() => {});
  useEffect(() => {
    back.current = () => (index > 0 ? goTo(index - 1) : onBack());
  });
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      back.current();
      return true;
    });
    return () => sub.remove();
  }, []);

  return (
    <SafeAreaView style={styles.fill} edges={['top', 'bottom']}>
      <View style={styles.top}>
        <Pressable onPress={onDone} hitSlop={14} accessibilityRole="button">
          <Text style={[styles.skip, { color: colors.textMuted, fontFamily: fonts.medium }]}>{last ? ' ' : 'Skip'}</Text>
        </Pressable>
      </View>
      <Animated.ScrollView
        ref={pages}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onScroll={onScroll}
        scrollEventThrottle={16}
        onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
        style={styles.fill}
      >
        {CHAPTERS.map((chapter, i) => (
          <Page key={chapter.id} chapter={chapter} at={i} width={width} scroll={scroll} near={Math.abs(i - index) <= 1} playing={i === index} />
        ))}
      </Animated.ScrollView>
      <View style={styles.footer}>
        <View style={styles.dots} accessible accessibilityLabel={`${index + 1} of ${CHAPTERS.length}`}>
          {CHAPTERS.map((chapter, i) => (
            <Dot key={chapter.id} at={i} width={width} scroll={scroll} />
          ))}
        </View>
        <PressableSurface material="accent" radius={27} style={styles.next} onPress={() => (last ? onDone() : goTo(index + 1))}>
          <Text style={[styles.nextLabel, { color: colors.accentInk, fontFamily: fonts.bold }]}>{last ? doneLabel : 'Next'}</Text>
        </PressableSurface>
      </View>
    </SafeAreaView>
  );
}

function Page({ chapter, at, width, scroll, near, playing }: { chapter: Chapter; at: number; width: number; scroll: SharedValue<number>; near: boolean; playing: boolean }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const [stage, setStage] = useState(0);
  // The picture falls back as it leaves, and its words travel further than it does: depth, as you swipe.
  const picture = useAnimatedStyle(() => {
    const away = (scroll.value - at * width) / width;
    return {
      opacity: interpolate(Math.abs(away), [0, 0.8], [1, 0], Extrapolation.CLAMP),
      transform: [{ translateX: away * width * 0.35 }, { scale: interpolate(Math.abs(away), [0, 1], [1, 0.84], Extrapolation.CLAMP) }],
    };
  });
  const title = useAnimatedStyle(() => {
    const away = (scroll.value - at * width) / width;
    return { opacity: interpolate(Math.abs(away), [0, 0.6], [1, 0], Extrapolation.CLAMP), transform: [{ translateX: -away * width * 0.2 }] };
  });
  const sub = useAnimatedStyle(() => {
    const away = (scroll.value - at * width) / width;
    return { opacity: interpolate(Math.abs(away), [0, 0.45], [1, 0], Extrapolation.CLAMP), transform: [{ translateX: -away * width * 0.45 }] };
  });
  return (
    <View style={{ width }}>
      <Animated.View style={[styles.fill, picture]} onLayout={(e: LayoutChangeEvent) => setStage(e.nativeEvent.layout.height)}>
        {near && stage > 0 && chapter.clip ? <Clip id={chapter.clip} playing={playing} viewWidth={width} viewHeight={stage} /> : null}
        {near && stage > 0 && chapter.live === 'add' ? <AddCardsDemo playing={playing} viewWidth={width} viewHeight={stage} /> : null}
        {near && chapter.live === 'thanks' ? <Thanks /> : null}
        {near && chapter.live === 'assistant' ? <AssistantDemo playing={playing} /> : null}
      </Animated.View>
      <View style={styles.words}>
        <Animated.Text style={[styles.title, { color: colors.text, fontFamily: fonts.heavy }, title]}>{chapter.title}</Animated.Text>
        <Animated.Text style={[styles.sub, { color: colors.textMuted, fontFamily: fonts.regular }, sub]}>{chapter.sub}</Animated.Text>
      </View>
    </View>
  );
}

function Dot({ at, width, scroll }: { at: number; width: number; scroll: SharedValue<number> }) {
  const colors = useColors();
  const { accent, borderStrong } = colors;
  const style = useAnimatedStyle(() => {
    const near = interpolate(Math.abs(scroll.value / width - at), [0, 1], [1, 0], Extrapolation.CLAMP);
    return { width: 7 + near * 17, backgroundColor: interpolateColor(near, [0, 1], [borderStrong, accent]) };
  });
  return <Animated.View style={[styles.dot, style]} />;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  top: { height: 44, alignItems: 'flex-end', justifyContent: 'center', paddingHorizontal: 22 },
  skip: { fontSize: 15 },
  words: { paddingHorizontal: 26, paddingTop: 18, paddingBottom: 22, gap: 8, minHeight: 128 },
  title: { fontSize: 32, lineHeight: 37, letterSpacing: -0.6 },
  sub: { fontSize: 16, lineHeight: 22 },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 26, paddingBottom: 14 },
  dots: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { height: 7, borderRadius: 4 },
  next: { height: 54, minWidth: 124, paddingHorizontal: 28, alignItems: 'center', justifyContent: 'center' },
  nextLabel: { fontSize: 16 },
});
