import * as Linking from 'expo-linking';
import { StyleSheet, Text, View } from 'react-native';
import { create } from 'zustand';

import { REPO, DOWNLOAD_PAGE } from '@/consts/links';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { Row } from '@/ui/Row';
import { Sheet } from '@/ui/Sheet';
import { PressableSurface } from '@/ui/Surface';
import { installUpdate, lookForUpdate, thisVersion, updateFor, useUpdateStore } from '@/updates/store';
import { haptics } from '@/utils/haptics';

/** Opened from Settings → About Leaf, and from At a Glance. */
export const useUpdateSheet = create<{ open: boolean; setOpen: (open: boolean) => void }>()((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
}));

export function UpdateSheet() {
  const { open, setOpen } = useUpdateSheet();
  const { on, looking, getting, said, newest } = useUpdateStore();
  const colors = useColors();
  const fonts = useFontFamily();
  const update = updateFor({ newest });

  const now = getting !== null ? `Downloading, ${Math.round(getting * 100)}%` : looking ? 'Looking' : (said ?? (update ? `Your phone asks before it installs it. Your cards and settings stay.` : `You have Leaf ${thisVersion}.`));
  const press = () => {
    haptics.step();
    void (update ? installUpdate() : lookForUpdate());
  };
  const visit = (url: string) => () => {
    haptics.step();
    void Linking.openURL(url);
  };

  return (
    <Sheet visible={open} onClose={() => setOpen(false)} title={update ? `Leaf ${update.version} is out` : 'Updates'}>
      <View style={styles.body}>
        <Text style={[styles.intro, { color: colors.textMuted, fontFamily: fonts.regular }]}>{now}</Text>
        <PressableSurface material="accent" radius={26} style={styles.primary} onPress={press} disabled={looking || getting !== null} accessibilityRole="button">
          <Text style={[styles.primaryLabel, { color: colors.accentInk, fontFamily: fonts.bold }]}>{update ? 'Update' : 'Look for updates'}</Text>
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
