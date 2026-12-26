import { useEffect, useRef, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import Animated, { Easing, Extrapolation, interpolate, interpolateColor, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { Thanks } from '@/showcase/Thanks';

import { host } from '../link/host';
import { Button } from '../parts/Button';
import { elementOf, useKeys } from '../parts/mouse';
import { Slide } from '../parts/Moving';
import { NARROW } from '../parts/widths';

import { FILM_RATIO, type FilmId } from './clips';
import { Copying } from './Copying';
import { Film } from './Film';

interface Chapter {
  id: string;
  title: string;
  sub: string;
  /** A recording, or something drawn as you watch. */
  film?: FilmId;
  live?: 'copying' | 'thanks';
}

/** What LeafDesk does. A few words each: the picture does the talking. */
const CHAPTERS: Chapter[] = [
  { id: 'cards', film: 'cards', title: 'Your cards, right here', sub: 'Tick, type and time things. Your phone keeps up.' },
  { id: 'messages', film: 'messages', title: 'Reply without reaching', sub: 'Messages and codes come to you. Answer on the spot.' },
  { id: 'photos', film: 'photos', title: 'Photos and files, no cable', sub: 'Open one, copy it, paste it anywhere.' },
  { id: 'copying', live: 'copying', title: 'Copy here, paste there', sub: 'Text you copy on one is on the other.' },
  { id: 'apps', film: 'apps', title: 'Phone apps, side by side', sub: 'Open as many as you like, each in its own window. Your phone stays free.' },
  { id: 'phone', film: 'phone', title: 'Your whole phone, in a window', sub: 'Phone view needs setting up once. LeafDesk shows you how.' },
  // A Mac has its own frame.
  { id: 'assistant', film: 'assistant', title: 'Just ask', sub: `${host.frame ? 'Ctrl+K' : '⌘K'} brings up Leaf Assistant.` },
  { id: 'thanks', live: 'thanks', title: 'With thanks', sub: 'To the people whose work you’ve just seen.' },
];

const MOVE = { duration: 620, easing: Easing.bezier(0.3, 0, 0.1, 1) };
/** How far two fingers go on a trackpad for the next page, and how long until they can again. */
const SWIPE = 60;
const SWIPE_REST = 700;

/** `hello`: the first time, it says what this is, and you may go straight to pairing. */
export function Tour({ hello, doneLabel, onDone }: { hello: boolean; doneLabel: string; onDone: () => void }) {
  const [begun, setBegun] = useState(!hello);
  return (
    <Slide id={begun ? 'chapters' : 'hello'} at={null}>
      {begun ? <Chapters doneLabel={doneLabel} onDone={onDone} /> : <Hello onShow={() => setBegun(true)} onSkip={onDone} />}
    </Slide>
  );
}

function Hello({ onShow, onSkip }: { onShow: () => void; onSkip: () => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  useKeys(({ key }) => {
    if (key !== 'ArrowRight') return false;
    onShow();
    return true;
  });
  return (
    <View style={styles.hello}>
      <Image source={require('../../src-tauri/icons/128x128.png')} style={styles.icon} accessible={false} />
      <Text style={[styles.name, { color: colors.text, fontFamily: fonts.heavy }]}>LeafDesk</Text>
      <Text style={[styles.sub, { color: colors.textMuted, fontFamily: fonts.regular }]}>Your phone, on your computer.</Text>
      <View style={styles.choices}>
        <Button label="Pair your phone" onPress={onSkip} />
        <Button main label="Show me around" onPress={onShow} />
      </View>
    </View>
  );
}

function Chapters({ doneLabel, onDone }: { doneLabel: string; onDone: () => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const calm = useReducedMotion();
  const all = useRef<View>(null);
  const [index, setIndex] = useState(0);
  const [stage, setStage] = useState<{ width: number; height: number } | null>(null);
  const place = useSharedValue(0);
  const last = index === CHAPTERS.length - 1;

  const goTo = (to: number) => {
    if (to < 0 || to >= CHAPTERS.length) return;
    setIndex(to);
    place.value = calm ? to : withTiming(to, MOVE);
  };
  useKeys(({ key }) => {
    if (key === 'Escape') onDone();
    else if (key === 'ArrowRight') goTo(index + 1);
    else if (key === 'ArrowLeft') goTo(index - 1);
    else return false;
    return true;
  });

  // Two fingers on a trackpad. Through a ref, so what's left of one swipe isn't taken for another.
  const step = useRef((_by: number) => {});
  useEffect(() => {
    step.current = (by) => goTo(index + by);
  });
  useEffect(() => {
    const element = elementOf(all);
    if (!element) return;
    let gone = 0;
    let restUntil = 0;
    const roll = ({ deltaX, deltaY, timeStamp }: WheelEvent) => {
      if (Math.abs(deltaX) <= Math.abs(deltaY) || timeStamp < restUntil) return;
      gone += deltaX;
      if (Math.abs(gone) < SWIPE) return;
      step.current(Math.sign(gone));
      gone = 0;
      restUntil = timeStamp + SWIPE_REST;
    };
    element.addEventListener('wheel', roll, { passive: true });
    return () => element.removeEventListener('wheel', roll);
  }, []);

  const wide = stage !== null && stage.width >= NARROW;
  return (
    <View ref={all} style={styles.fill}>
      <View style={styles.fill} onLayout={({ nativeEvent: { layout } }: LayoutChangeEvent) => setStage({ width: layout.width, height: layout.height })}>
        {stage ? CHAPTERS.map((chapter, i) => (Math.abs(i - index) <= 1 ? <Page key={chapter.id} chapter={chapter} at={i} place={place} playing={i === index} stage={stage} wide={wide} /> : null)) : null}
      </View>
      <View style={[styles.foot, wide && styles.footWide]}>
        <View style={styles.dots} accessible accessibilityLabel={`${index + 1} of ${CHAPTERS.length}`}>
          {CHAPTERS.map((chapter, i) => <Dot key={chapter.id} at={i} place={place} />)}
        </View>
        <View style={styles.buttons}>
          {last ? null : (
            <Pressable accessibilityRole="button" onPress={onDone} hitSlop={12}>
              <Text style={[styles.skip, { color: colors.textMuted, fontFamily: fonts.medium }]}>Skip</Text>
            </Pressable>
          )}
          <Button main label={last ? doneLabel : 'Next'} onPress={() => (last ? onDone() : goTo(index + 1))} />
        </View>
      </View>
    </View>
  );
}

const WORDS = 104;

function Page({ chapter, at, place, playing, stage, wide }: { chapter: Chapter; at: number; place: SharedValue<number>; playing: boolean; stage: { width: number; height: number }; wide: boolean }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const { width } = stage;
  // As big as fits, with some air around it.
  const height = Math.max(160, Math.min(stage.height - WORDS - 8, (width - 48) / FILM_RATIO));
  const across = height * FILM_RATIO;
  // The picture falls back as it leaves, and its words travel further than it does, as on the phone.
  const picture = useAnimatedStyle(() => {
    const away = place.value - at;
    return {
      opacity: interpolate(Math.abs(away), [0, 0.8], [1, 0], Extrapolation.CLAMP),
      transform: [{ translateX: -away * width * 0.65 }, { scale: interpolate(Math.abs(away), [0, 1], [1, 0.84], Extrapolation.CLAMP) }],
    };
  });
  const title = useAnimatedStyle(() => {
    const away = place.value - at;
    return { opacity: interpolate(Math.abs(away), [0, 0.6], [1, 0], Extrapolation.CLAMP), transform: [{ translateX: -away * width * 0.8 }] };
  });
  const sub = useAnimatedStyle(() => {
    const away = place.value - at;
    return { opacity: interpolate(Math.abs(away), [0, 0.45], [1, 0], Extrapolation.CLAMP), transform: [{ translateX: -away * width }] };
  });
  return (
    <View style={[StyleSheet.absoluteFill, styles.page, !playing && styles.away]} aria-hidden={!playing}>
      <Animated.View style={[styles.picture, picture]}>
        {chapter.film ? <Film id={chapter.film} playing={playing} width={across} height={height} /> : null}
        {chapter.live === 'copying' ? <Copying playing={playing} width={across} height={height} /> : null}
        {chapter.live === 'thanks' ? <ScrollView style={[styles.thanks, { height }]} contentContainerStyle={styles.grow}><Thanks /></ScrollView> : null}
      </Animated.View>
      <View style={[styles.words, wide ? styles.wordsWide : { width: across }]}>
        <Animated.Text numberOfLines={1} style={[styles.title, !wide && styles.small, { color: colors.text, fontFamily: fonts.heavy }, title]}>{chapter.title}</Animated.Text>
        <Animated.Text numberOfLines={2} style={[styles.sub, { color: colors.textMuted, fontFamily: fonts.regular }, sub]}>{chapter.sub}</Animated.Text>
      </View>
    </View>
  );
}

function Dot({ at, place }: { at: number; place: SharedValue<number> }) {
  const { accent, borderStrong } = useColors();
  const style = useAnimatedStyle(() => {
    const near = interpolate(Math.abs(place.value - at), [0, 1], [1, 0], Extrapolation.CLAMP);
    return { width: 7 + near * 17, backgroundColor: interpolateColor(near, [0, 1], [borderStrong, accent]) };
  });
  return <Animated.View style={[styles.dot, style]} />;
}

const EDGE = 40;

const styles = StyleSheet.create({
  fill: { flex: 1, minHeight: 0 },
  hello: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 24 },
  icon: { width: 112, height: 112, marginBottom: 14, borderRadius: 28 },
  name: { fontSize: 46, letterSpacing: -1 },
  choices: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 12, paddingTop: 26 },
  page: { overflow: 'hidden' },
  away: { pointerEvents: 'none' },
  picture: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  thanks: { flexGrow: 0, width: '100%', maxWidth: 560 },
  grow: { flexGrow: 1 },
  words: { height: WORDS, justifyContent: 'center', gap: 4, alignSelf: 'center', paddingHorizontal: 4 },
  // Beside the buttons.
  wordsWide: { alignSelf: 'stretch', paddingLeft: EDGE, paddingRight: 380 },
  title: { fontSize: 32, lineHeight: 39, letterSpacing: -0.6 },
  small: { fontSize: 24, lineHeight: 30 },
  sub: { fontSize: 16, lineHeight: 22 },
  foot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 28, paddingHorizontal: 24, paddingBottom: 20, paddingTop: 4 },
  footWide: { position: 'absolute', right: EDGE, bottom: 0, height: WORDS, paddingHorizontal: 0, paddingBottom: 0, paddingTop: 0 },
  skip: { fontSize: 15 },
  dots: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { height: 7, borderRadius: 4 },
  buttons: { flexDirection: 'row', alignItems: 'center', gap: 18 },
});
