import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { create } from 'zustand';

import { useChangelogStore } from '@/components/ChangelogSheet';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { ClipStage } from '@/showcase/DemoStage';
import { Sheet } from '@/ui/Sheet';
import { PressableSurface } from '@/ui/Surface';
import { haptics } from '@/utils/haptics';

/** Recommends the tour, once, after updating from a Leaf before the one it came with (see showChangelogAfterUpdate). */
export const useTourSheet = create<{ open: boolean; setOpen: (open: boolean) => void }>()((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
}));

export function TourSheet() {
  const { open, setOpen } = useTourSheet();
  const colors = useColors();
  const fonts = useFontFamily();
  const close = () => setOpen(false);
  const then = (go: () => void) => () => {
    haptics.step();
    close();
    // After the sheet has started closing.
    setTimeout(go, 250);
  };

  return (
    <Sheet visible={open} onClose={close} title="Welcome to Leaf 2.0">
      <View style={styles.body}>
        <ClipStage clip="desk" height={200} playing={open} />
        <Text style={[styles.intro, { color: colors.textMuted, fontFamily: fonts.regular }]}>
          There’s a lot that’s new, like LeafDesk, which puts Leaf on your computer. The tour shows you around in a minute or two, and your setup stays as it is.
        </Text>
        <PressableSurface material="accent" radius={26} style={styles.primary} onPress={then(() => router.push('/tour'))}>
          <Text style={[styles.primaryLabel, { color: colors.accentInk, fontFamily: fonts.bold }]}>Take the tour</Text>
        </PressableSurface>
        <View style={styles.secondary}>
          <PressableSurface material="inset" radius={22} style={styles.secondaryButton} onPress={then(() => useChangelogStore.getState().setOpen(true))}>
            <Text style={[styles.secondaryLabel, { color: colors.text, fontFamily: fonts.medium }]}>Everything new</Text>
          </PressableSurface>
          <PressableSurface material="inset" radius={22} style={styles.secondaryButton} onPress={close}>
            <Text style={[styles.secondaryLabel, { color: colors.textMuted, fontFamily: fonts.medium }]}>Not now</Text>
          </PressableSurface>
        </View>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: { paddingBottom: 12, gap: 14 },
  intro: { fontSize: 14, lineHeight: 20, paddingHorizontal: 20 },
  primary: { height: 52, marginHorizontal: 16, alignItems: 'center', justifyContent: 'center' },
  primaryLabel: { fontSize: 16 },
  secondary: { flexDirection: 'row', gap: 10, paddingHorizontal: 16 },
  secondaryButton: { flex: 1, height: 46, alignItems: 'center', justifyContent: 'center' },
  secondaryLabel: { fontSize: 14 },
});
