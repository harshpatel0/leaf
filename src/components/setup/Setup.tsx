import { ArrowLeft } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { BackHandler, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, FadeOut, Keyframe, useAnimatedStyle, withSpring } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackgroundStep, CardsStep, ColourStep, DrawersStep, LayoutStep, SwitchesStep, TypeStep } from '@/components/setup/steps';
import { CATEGORY_PRESETS, type DrawerCategory } from '@/consts/appCategories';
import { useRootStore } from '@/data/rootStore';
import { useTilesStore } from '@/data/tilesStore';
import { useUiStore } from '@/data/uiStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useVisibleApps } from '@/hooks/useVisibleApps';
import { ADDABLE, CardsScene, type AddableCard } from '@/showcase/AddCards';
import type { Shot } from '@/showcase/Camera';
import { DemoStage } from '@/showcase/DemoStage';
import type { DemoId } from '@/showcase/demos';
import { PressableSurface, Surface } from '@/ui/Surface';
import { applyCategories, planCategories } from '@/utils/categorize';
import { haptics } from '@/utils/haptics';

const STEPS = [
  { id: 'background', title: 'Pick a background', demo: 'home' },
  { id: 'colour', title: 'Give it some colour', demo: 'home' },
  { id: 'type', title: 'Font and icons', demo: 'home' },
  { id: 'drawers', title: 'Sort your apps', demo: 'drawers' },
  { id: 'cards', title: 'Add some cards', demo: 'home' },
  { id: 'layout', title: 'Put things in reach', demo: 'home' },
  { id: 'switches', title: 'Switch on what you want', demo: 'glance' },
] as const satisfies { id: string; title: string; demo: DemoId }[];

/** The foot of Root, where a new card lands. */
const CARDS_SHOT: Shot = { x: 0.5, y: 0.8, zoom: 1.45 };

function addCards(types: AddableCard[]) {
  const { addCard, setFocusCard, setWidgetEnabled } = useRootStore.getState();
  for (const type of types) {
    setWidgetEnabled(type, true);
    addCard(type);
  }
  // Nothing to scroll to: Root isn't what you see next.
  setFocusCard(null);
}

/** The choices come in from the side they're coming from, a moment behind the title. */
const enterFrom = (side: 1 | -1, delay: number) =>
  new Keyframe({
    0: { opacity: 0, transform: [{ translateX: side * 46 }] },
    100: { opacity: 1, transform: [{ translateX: 0 }], easing: Easing.bezier(0.16, 1, 0.3, 1) },
  })
    .duration(420)
    .delay(delay);

/** Making it yours: a small phone that shows each choice as you make it. It's all in Settings afterwards. */
export function Setup({ onBack, onDone }: { onBack: () => void; onDone: () => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const { height } = useWindowDimensions();
  const apps = useVisibleApps();
  const [index, setIndex] = useState(0);
  const [side, setSide] = useState<1 | -1>(1);
  const [demo, setDemo] = useState<DemoId>(STEPS[0].demo);
  const [categories, setCategories] = useState<Set<DrawerCategory>>(
    // Set up again with drawers of your own: leave them be unless you ask.
    () => new Set(useUiStore.getState().onboarded && useTilesStore.getState().drawers.length > 0 ? [] : CATEGORY_PRESETS.map((preset) => preset.id)),
  );
  const onRoot = useRootStore((state) => state.cards);
  /** Cards to add at the end, in the order picked. The ones on Root already stay as they are. */
  const [cards, setCards] = useState<AddableCard[]>(() => (useUiStore.getState().onboarded ? [] : ['weather', 'todo']));
  const already = ADDABLE.filter((type) => onRoot.some((card) => card.type === type));
  const adding = cards.filter((type) => !already.includes(type));
  const step = STEPS[index];
  const last = index === STEPS.length - 1;

  const go = (by: 1 | -1) => {
    haptics.step();
    // Leaving the drawers: make the ones chosen (once: any already there by that name are used).
    if (step.id === 'drawers' && by === 1 && categories.size > 0) {
      applyCategories(planCategories(apps, useTilesStore.getState().drawers, false), categories);
    }
    const next = STEPS[index + by];
    if (!next) {
      if (by === -1) return onBack();
      addCards(adding);
      return onDone();
    }
    setSide(by);
    setIndex(index + by);
    setDemo(next.demo);
  };

  // Registered once, not each time the app list refreshes, or it would jump ahead of an open sheet's own Back.
  const back = useRef(() => {});
  useEffect(() => {
    back.current = () => go(-1);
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
      <DemoStage demo={demo} height={Math.round(height * 0.46)} edge="show" whole={step.id === 'background' || step.id === 'layout'} own={step.id === 'cards' ? { shot: CARDS_SHOT, scene: <CardsScene cards={[...already, ...adding]} /> } : undefined} />
      <Surface material="sheet" radius={32} style={styles.panel}>
        <Animated.View key={step.id} exiting={FadeOut.duration(90)} style={styles.fill}>
          <Animated.Text entering={enterFrom(side, 0)} style={[styles.title, { color: colors.text, fontFamily: fonts.heavy }]}>
            {step.title}
          </Animated.Text>
          <Animated.View entering={enterFrom(side, 60)} style={styles.fill}>
            <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
              {step.id === 'background' ? <BackgroundStep /> : null}
              {step.id === 'colour' ? <ColourStep /> : null}
              {step.id === 'type' ? <TypeStep /> : null}
              {step.id === 'drawers' ? <DrawersStep value={categories} onChange={setCategories} /> : null}
              {step.id === 'cards' ? <CardsStep already={already} value={adding} onChange={setCards} /> : null}
              {step.id === 'layout' ? <LayoutStep show={setDemo} /> : null}
              {step.id === 'switches' ? <SwitchesStep show={setDemo} /> : null}
            </ScrollView>
          </Animated.View>
        </Animated.View>
        <View style={styles.footer}>
          <Pressable onPress={() => go(-1)} hitSlop={14} accessibilityRole="button" accessibilityLabel="Back">
            <ArrowLeft size={22} color={colors.textMuted} />
          </Pressable>
          <View style={styles.dots} accessible accessibilityLabel={`${index + 1} of ${STEPS.length}`}>
            {STEPS.map((item, i) => (
              <Dot key={item.id} on={i === index} past={i < index} />
            ))}
          </View>
          <PressableSurface material="accent" radius={26} style={styles.next} onPress={() => go(1)}>
            <Text style={[styles.nextLabel, { color: colors.accentInk, fontFamily: fonts.bold }]}>{last ? 'Go home' : 'Next'}</Text>
          </PressableSurface>
        </View>
      </Surface>
    </SafeAreaView>
  );
}

function Dot({ on, past }: { on: boolean; past: boolean }) {
  const { accent, borderStrong } = useColors();
  const style = useAnimatedStyle(() => ({ width: withSpring(on ? 22 : 7, { damping: 18, stiffness: 220 }) }));
  return <Animated.View style={[styles.dot, { backgroundColor: on || past ? accent : borderStrong, opacity: past ? 0.5 : 1 }, style]} />;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  panel: { flex: 1, marginHorizontal: 10, marginTop: 10, marginBottom: 8, paddingTop: 22 },
  title: { fontSize: 27, letterSpacing: -0.5, paddingHorizontal: 20, paddingBottom: 14 },
  body: { gap: 18, paddingHorizontal: 20, paddingBottom: 16 },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 22, paddingRight: 12, paddingVertical: 12 },
  dots: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { height: 7, borderRadius: 4 },
  next: { height: 52, minWidth: 112, paddingHorizontal: 26, alignItems: 'center', justifyContent: 'center' },
  nextLabel: { fontSize: 16 },
});
