import * as Linking from 'expo-linking';
import { StyleSheet, Text, View } from 'react-native';
import { create } from 'zustand';

import { LEAF_UPDATE_URL, LEAF_UPDATES } from '../../updates';
import { REPO, DOWNLOAD_PAGE } from '@/consts/links';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { canUpdateQuietly } from '@/native/apps';
import { Row } from '@/ui/Row';
import { Sheet } from '@/ui/Sheet';
import { PressableSurface } from '@/ui/Surface';
import type { UpdateStep } from '@/updates/glance';
import { allowUpdates, installUpdate, lookForUpdate, thisVersion, updateFor, useUpdateStore } from '@/updates/store';
import { haptics } from '@/utils/haptics';

/** Opened from Settings → About Leaf, and from At a Glance. */
export const useUpdateSheet = create<{ open: boolean; setOpen: (open: boolean) => void }>()((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
}));

/** The button in At a Glance does the next thing there is to do, and only opens this when there's something to read. */
export function updateFromGlance(): void {
  const { step, getting } = useUpdateStore.getState();
  if (getting === null && step !== 'waiting') void installUpdate(step === 'asks');
  if (step === 'waiting' || getting !== null || useUpdateStore.getState().step === 'allow') useUpdateSheet.getState().setOpen(true);
}

function wordsFor(getting: number | null, step: UpdateStep, said: string | null): string {
  const how = canUpdateQuietly() ? 'It goes in while you’re in another app.' : 'Your phone asks before it installs it.';
  if (getting !== null) return `${Math.round(getting * 100)}% of it is here. You can carry on.`;
  if (step === 'allow') return 'First, let Leaf install its own updates. You only do this once.';
  if (step === 'waiting') return `Ready. ${how}`;
  if (step === 'asks') return 'Ready. Your phone wants to ask you before it goes in.';
  return said ?? `${how} Your cards and settings stay.`;
}

function buttonFor(getting: number | null, step: UpdateStep): string {
  if (getting !== null) return 'Downloading';
  if (step === 'allow') return 'Allow';
  if (step === 'waiting') return 'Ready';
  return step === 'asks' ? 'Finish' : 'Update';
}

export function UpdateSheet() {
  const { open, setOpen } = useUpdateSheet();
  const { on, looking, getting, step, said, newest } = useUpdateStore();
  const colors = useColors();
  const fonts = useFontFamily();
  const update = updateFor({ newest });

  const now = looking ? 'Looking' : update ? wordsFor(getting, step, said) : (said ?? `You have Leaf ${thisVersion}.`);
  const press = () => {
    haptics.step();
    if (!update) void lookForUpdate();
    else if (step === 'allow') allowUpdates();
    else void installUpdate(step === 'asks');
  };
  const visit = (url: string) => () => {
    haptics.step();
    void Linking.openURL(url);
  };

  if (!LEAF_UPDATES)
    return (
      <Sheet visible={open} onClose={() => setOpen(false)} title="Updates">
        <View style={styles.body}>
          <Text style={[styles.intro, { color: colors.textMuted, fontFamily: fonts.regular }]}>{`This build has Leaf updates disabled. You have Leaf ${thisVersion}.`}</Text>
        </View>
      </Sheet>
    );

  return (
    <Sheet visible={open} onClose={() => setOpen(false)} title={update ? `Leaf ${update.version} is out` : 'Updates'}>
      <View style={styles.body}>
        <Text style={[styles.intro, { color: colors.textMuted, fontFamily: fonts.regular }]}>{now}</Text>
        {LEAF_UPDATE_URL ? <Text style={[styles.intro, { color: colors.text, fontFamily: fonts.medium }]}>{`Updates come from ${LEAF_UPDATE_URL}, not from Leaf.`}</Text> : null}
        <PressableSurface material="accent" radius={26} style={styles.primary} onPress={press} disabled={looking || getting !== null || step === 'waiting'} accessibilityRole="button">
          <Text style={[styles.primaryLabel, { color: colors.accentInk, fontFamily: fonts.bold }]}>{update ? buttonFor(getting, step) : 'Look for updates'}</Text>
        </PressableSurface>
        <View style={styles.secondary}>
          <PressableSurface material="inset" radius={22} style={styles.secondaryButton} onPress={visit(`${REPO}/releases`)} accessibilityRole="link">
            <Text style={[styles.secondaryLabel, { color: colors.text, fontFamily: fonts.medium }]}>What’s in it</Text>
          </PressableSurface>
          <PressableSurface material="inset" radius={22} style={styles.secondaryButton} onPress={visit(DOWNLOAD_PAGE)} accessibilityRole="link">
            <Text style={[styles.secondaryLabel, { color: colors.text, fontFamily: fonts.medium }]}>Website</Text>
          </PressableSurface>
        </View>
        <Row
          variant="toggle"
          label="Look once a day"
          description="Asks GitHub which Leaf is newest. It sends nothing about you or your phone"
          value={on}
          onValueChange={(next) => useUpdateStore.setState({ on: next })}
        />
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
