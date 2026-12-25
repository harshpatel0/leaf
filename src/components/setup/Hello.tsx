import { Leaf } from 'lucide-react-native';
import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { FadeInDown, useAnimatedStyle, useSharedValue, withDelay, withSpring, ZoomIn } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { confirmRestore } from '@/data/backup';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useYourLook } from '@/showcase/look';
import { MiniPhone } from '@/showcase/MiniPhone';
import { DrawersScene } from '@/showcase/scenes';
import { PressableSurface } from '@/ui/Surface';
import { haptics } from '@/utils/haptics';

const arrive = (order: number) => FadeInDown.springify().damping(18).stiffness(130).delay(180 + order * 90);

/** The first thing anyone sees: the name, and Leaf rising from the foot of the screen, already in use. */
export function Hello({ onLook, onSkip }: { onLook: () => void; onSkip: () => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const look = useYourLook();
  const { width, height } = useWindowDimensions();
  const phone = Math.min(width * 0.74, height * 0.4);
  const rise = useSharedValue(1);
  useEffect(() => {
    rise.value = withDelay(260, withSpring(0, { damping: 20, stiffness: 70, mass: 1.1 }));
  }, [rise]);
  const rising = useAnimatedStyle(() => ({ transform: [{ translateY: rise.value * height * 0.55 }, { scale: 1 - rise.value * 0.08 }] }));

  return (
    <SafeAreaView style={styles.fill} edges={['top']}>
      <View style={styles.words}>
        <Animated.View entering={ZoomIn.springify().damping(13).stiffness(160)} style={[styles.logo, { backgroundColor: colors.text }]}>
          <Leaf size={27} color={colors.backgroundSolid} strokeWidth={2.2} />
        </Animated.View>
        <Animated.Text entering={arrive(0)} style={[styles.title, { color: colors.text, fontFamily: fonts.heavy }]}>
          Hello, I’m Leaf.
        </Animated.Text>
        <Animated.Text entering={arrive(1)} style={[styles.sub, { color: colors.textMuted, fontFamily: fonts.regular }]}>
          A quieter home screen.
        </Animated.Text>
        <Animated.View entering={arrive(2)} style={styles.buttons}>
          <PressableSurface
            material="accent"
            radius={27}
            style={styles.main}
            onPress={() => {
              haptics.step();
              onLook();
            }}
          >
            <Text style={[styles.mainLabel, { color: colors.accentInk, fontFamily: fonts.bold }]}>See what it does</Text>
          </PressableSurface>
          <PressableSurface
            material="inset"
            radius={27}
            style={styles.main}
            onPress={() => {
              haptics.step();
              onSkip();
            }}
          >
            <Text style={[styles.mainLabel, { color: colors.text, fontFamily: fonts.medium }]}>Set it up</Text>
          </PressableSurface>
        </Animated.View>
        <Animated.View entering={arrive(3)}>
          <Pressable
            hitSlop={12}
            accessibilityRole="button"
            onPress={() => {
              haptics.step();
              confirmRestore();
            }}
          >
            <Text style={[styles.restore, { color: colors.textMuted, fontFamily: fonts.medium }]}>Restore a backup</Text>
          </Pressable>
        </Animated.View>
      </View>
      <Animated.View importantForAccessibility="no-hide-descendants" style={[styles.phone, rising]}>
        <MiniPhone width={phone} look={look}>
          <DrawersScene playing />
        </MiniPhone>
      </Animated.View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, overflow: 'hidden' },
  words: { paddingHorizontal: 28, paddingTop: 40, gap: 10 },
  logo: { width: 58, height: 58, borderRadius: 29, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  title: { fontSize: 40, letterSpacing: -1 },
  sub: { fontSize: 18 },
  buttons: { flexDirection: 'row', gap: 10, marginTop: 16, marginBottom: 10 },
  main: { height: 54, paddingHorizontal: 24, alignItems: 'center', justifyContent: 'center' },
  mainLabel: { fontSize: 16 },
  restore: { fontSize: 15 },
  phone: { alignItems: 'center', marginTop: 34 },
});
