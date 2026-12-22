import { router } from 'expo-router';
import { ArrowLeft } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { BackHandler, Pressable, ScrollView, Text, View } from 'react-native';
import Animated, { Easing, FadeOut, Keyframe, useAnimatedStyle, withTiming } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { SLIDES, TourSlide } from '@/components/TourSlide';
import { PressableSurface, SurfaceFill } from '@/ui/Surface';
import { haptics } from '@/utils/haptics';
import { InterfaceBoundary } from '@/interface/InterfaceBoundary';
import { createStyles } from '@/ui/styles';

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
  return (
    <InterfaceBoundary>
      <TourContent />
    </InterfaceBoundary>
  );
}

function TourContent() {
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
            <TourSlide slide={slide} />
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

const styles = createStyles({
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
