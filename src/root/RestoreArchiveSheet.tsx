import { RotateCcw, Trash2 } from 'lucide-react-native';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useRootStore, type ArchiveSet } from '@/data/rootStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { WIDGETS } from '@/root/registry';
import { Sheet } from '@/ui/Sheet';
import { PressableSurface, Surface } from '@/ui/Surface';
import { haptics } from '@/utils/haptics';

const EMPTY: ArchiveSet[] = [];

/** "Deleted 3 Oct, 14:20" - sets from before dates were kept have none. */
const archivedOn = (at: number) =>
  at > 0 ? `Archived ${new Date(at).toLocaleDateString([], { day: 'numeric', month: 'short' })}, ${new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : 'Archived earlier';

/**
 * Shown when a card is added and more than one archived card of its kind left data: pick the one to bring back (tap its
 * name or the restore icon), or delete the ones you no longer want (the bin). "Start empty" keeps them all archived.
 */
export function RestoreArchiveSheet() {
  const offer = useRootStore((state) => state.restoreOffer);
  const sets = useRootStore((state) => (state.restoreOffer ? (state.archived[state.restoreOffer.type] ?? EMPTY) : EMPTY));
  const colors = useColors();
  const fonts = useFontFamily();
  const def = offer ? WIDGETS[offer.type] : null;
  const dismiss = () => useRootStore.getState().dismissRestoreOffer();

  const restore = (set: ArchiveSet) => {
    if (!offer) return;
    haptics.success();
    useRootStore.getState().restoreArchive(offer.cardId, set.id);
    dismiss();
  };
  const forget = (set: ArchiveSet, label: string) => {
    if (!offer) return;
    Alert.alert('Delete this archived data?', `“${label}” is erased for good.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          haptics.success();
          useRootStore.getState().forgetArchiveSet(offer.type, set.id);
          // One left is no longer a choice: it comes back as before.
          const left = useRootStore.getState().archived[offer.type] ?? [];
          if (left.length === 1) restore(left[0]);
          else if (left.length === 0) dismiss();
        },
      },
    ]);
  };

  return (
    <Sheet visible={offer !== null && sets.length > 1} onClose={dismiss} title={def ? `Restore ${def.name}?` : 'Restore'}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.body}>
        <Text style={[styles.intro, { color: colors.textFaint, fontFamily: fonts.regular }]}>
          More than one archived {def?.name ?? 'card'} card left its data. Choose which to bring back into this one, or delete the ones you don’t need.
        </Text>
        {sets.map((set) => {
          const label = def && offer ? def.summary({ id: set.id, type: offer.type, collapsed: true, updatedAt: set.at, data: set.data }) : '';
          return (
            <Surface key={set.id} material="inset" radius={18} style={styles.row}>
              <Pressable onPress={() => restore(set)} style={styles.text} hitSlop={4}>
                <Text style={[styles.name, { color: colors.text, fontFamily: fonts.semibold }]} numberOfLines={2}>
                  {label || def?.name}
                </Text>
                <Text style={[styles.sub, { color: colors.textFaint, fontFamily: fonts.regular }]}>{archivedOn(set.at)}</Text>
              </Pressable>
              <Pressable onPress={() => restore(set)} hitSlop={10}>
                <RotateCcw size={20} color={colors.accent} />
              </Pressable>
              <Pressable onPress={() => forget(set, label || def?.name || '')} hitSlop={10}>
                <Trash2 size={19} color={colors.textMuted} />
              </Pressable>
            </Surface>
          );
        })}
        <View style={styles.footer}>
          <PressableSurface material="inset" radius={16} style={styles.button} onPress={dismiss}>
            <Text style={[styles.buttonLabel, { color: colors.text, fontFamily: fonts.medium }]}>Start empty</Text>
          </PressableSurface>
        </View>
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  scroll: { flexShrink: 1 },
  body: { paddingHorizontal: 16, paddingBottom: 8, gap: 8 },
  intro: { fontSize: 13, lineHeight: 18, paddingBottom: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 16, paddingVertical: 14 },
  text: { flex: 1, gap: 2 },
  name: { fontSize: 15 },
  sub: { fontSize: 12 },
  footer: { flexDirection: 'row', marginTop: 4 },
  button: { paddingHorizontal: 18, paddingVertical: 11 },
  buttonLabel: { fontSize: 14 },
});
