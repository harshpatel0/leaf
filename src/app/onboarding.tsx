import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';

import { Hello } from '@/components/setup/Hello';
import { Setup } from '@/components/setup/Setup';
import { FIRST_BACKGROUND } from '@/consts/backgrounds';
import { useBackgroundStore } from '@/data/backgroundStore';
import { useUiStore } from '@/data/uiStore';
import { DemoBackdrop } from '@/showcase/look';
import { Showcase } from '@/showcase/Showcase';
import { BlurOverlay } from '@/ui/Surface';
import { haptics } from '@/utils/haptics';

type Part = 'hello' | 'show' | 'setup';

/**
 * First run: hello, what Leaf can do (or straight past it), then making it yours. Every choice applies as it's made and is
 * in Settings afterwards. Also opened again from Settings → About Leaf.
 */
export default function Onboarding() {
  const [part, setPart] = useState<Part>('hello');

  // A new Leaf starts out looking its best: glass, over a picture it can blur. Both are the first things you can change.
  useEffect(() => {
    if (useUiStore.getState().onboarded) return;
    if (useBackgroundStore.getState().source !== 'none') return;
    useUiStore.getState().setSurfaceStyle('glass');
    void useBackgroundStore.getState().choosePreset(FIRST_BACKGROUND);
  }, []);

  const finish = () => {
    haptics.success();
    useUiStore.getState().setOnboarded(true);
    // The update prompt is for people coming from an older Leaf; this has just covered it.
    useUiStore.getState().setSettingsTourSeen(true);
    // Android's own question about the home app waits until home is on screen (HomeAppPrompt).
    // Replayed from Settings, home is still underneath: go back to it rather than mounting a second one.
    if (router.canDismiss()) router.dismissAll();
    else router.replace('/');
  };

  return (
    <View style={styles.fill}>
      {/* Your background, blurred, so each choice shows here too. */}
      <BlurOverlay />
      {part === 'setup' ? null : (
        <Animated.View exiting={FadeOut.duration(500)} style={StyleSheet.absoluteFill}>
          <DemoBackdrop />
        </Animated.View>
      )}
      <Animated.View key={part} entering={FadeIn.duration(260)} exiting={FadeOut.duration(160)} style={styles.fill}>
        {part === 'hello' ? <Hello onLook={() => setPart('show')} onSkip={() => setPart('setup')} /> : null}
        {part === 'show' ? <Showcase doneLabel="Set it up" onDone={() => setPart('setup')} onBack={() => setPart('hello')} /> : null}
        {part === 'setup' ? <Setup onBack={() => setPart('hello')} onDone={finish} /> : null}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
