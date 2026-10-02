import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { create } from 'zustand';

import { useAssistantSheet, useAssistantStore } from '@/assistant/store';
import { SuperchargeOptions } from '@/assistant/SuperchargeOptions';
import { useChangelogStore } from '@/components/ChangelogSheet';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { Sheet } from '@/ui/Sheet';
import { PressableSurface } from '@/ui/Surface';
import { haptics } from '@/utils/haptics';

/** The "supercharge Leaf Assistant" prompt: opened once after updating to 1.6 for people already using the assistant. */
export const useSuperchargeSheet = create<{ open: boolean; setOpen: (open: boolean) => void }>()((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
}));

/**
 * Shown once, after updating to Leaf 1.6 with Leaf Assistant already on: two things that make it better - the embedding model
 * and searching DuckDuckGo and Wikipedia - each a switch, both still in Settings → Leaf Assistant afterwards.
 */
export function SuperchargeSheet() {
  const open = useSuperchargeSheet((state) => state.open);
  const colors = useColors();
  const fonts = useFontFamily();

  // However it's closed, it's been seen.
  const close = () => {
    useAssistantStore.getState().setSuperchargeSeen(true);
    useSuperchargeSheet.getState().setOpen(false);
  };
  const then = (go: () => void) => () => {
    haptics.select();
    close();
    // After the sheet has started closing.
    setTimeout(go, 250);
  };

  return (
    <Sheet visible={open} onClose={close} title="Supercharge Leaf Assistant">
      <ScrollView style={styles.scroll} contentContainerStyle={styles.body}>
        <Text style={[styles.intro, { color: colors.textMuted, fontFamily: fonts.regular }]}>
          Leaf Assistant has two new tricks in 1.6. Both are optional, and both live in Settings → Leaf Assistant.
        </Text>
        <SuperchargeOptions />
        <View style={styles.buttons}>
          <PressableSurface material="accent" radius={26} style={styles.primary} onPress={then(() => useAssistantSheet.getState().show())}>
            <Text style={[styles.primaryLabel, { color: colors.accentInk, fontFamily: fonts.bold }]}>Try it</Text>
          </PressableSurface>
          <View style={styles.secondary}>
            <PressableSurface material="inset" radius={22} style={styles.secondaryButton} onPress={then(() => useChangelogStore.getState().setOpen(true))}>
              <Text style={[styles.secondaryLabel, { color: colors.text, fontFamily: fonts.medium }]}>Everything new</Text>
            </PressableSurface>
            <PressableSurface material="inset" radius={22} style={styles.secondaryButton} onPress={close}>
              <Text style={[styles.secondaryLabel, { color: colors.textMuted, fontFamily: fonts.medium }]}>Done</Text>
            </PressableSurface>
          </View>
        </View>
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  scroll: { flexShrink: 1 },
  body: { paddingHorizontal: 16, paddingBottom: 12, gap: 14 },
  intro: { fontSize: 14, lineHeight: 20, paddingHorizontal: 4 },
  buttons: { gap: 10, paddingTop: 4 },
  primary: { height: 52, alignItems: 'center', justifyContent: 'center' },
  primaryLabel: { fontSize: 16 },
  secondary: { flexDirection: 'row', gap: 10 },
  secondaryButton: { flex: 1, height: 46, alignItems: 'center', justifyContent: 'center' },
  secondaryLabel: { fontSize: 14 },
});
