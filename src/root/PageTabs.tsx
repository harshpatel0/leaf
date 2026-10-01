import { Plus, Trash2 } from 'lucide-react-native';
import { Alert, StyleSheet, Text } from 'react-native';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { plainTitle } from '@/root/widgets/notes/markdown';
import { ChipScroll } from '@/ui/ChipScroll';
import { PressableSurface } from '@/ui/Surface';
import { haptics } from '@/utils/haptics';

/**
 * Pages inside one card (note pages, to do lists): a chip per page, the
 * current one in the accent, + for a new one, and a bin that deletes the one
 * showing (asks first); deleting the only page empties it instead. No
 * long-press on the tabs - holding a card opens the card's own actions.
 */
export function PageTabs({
  labels,
  current,
  onSelect,
  onAdd,
  onRemove,
  noun,
}: {
  labels: string[];
  current: number;
  onSelect: (index: number) => void;
  onAdd: () => void;
  onRemove: (index: number) => void;
  /** "page", "list" - for the delete prompt. */
  noun: string;
}) {
  const colors = useColors();
  const fonts = useFontFamily();
  const confirmRemove = (index: number) => {
    haptics.confirm();
    const only = labels.length < 2;
    Alert.alert(only ? `Clear this ${noun}?` : `Delete this ${noun}?`, `“${labels[index]}” will be gone for good.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: only ? 'Clear' : 'Delete', style: 'destructive', onPress: () => onRemove(index) },
    ]);
  };
  return (
    <ChipScroll contentContainerStyle={styles.row}>
      {labels.map((label, index) => {
        const selected = index === current;
        return (
          <PressableSurface
            key={`${index}:${label}`}
            material={selected ? 'accent' : 'inset'}
            radius={15}
            style={styles.chip}
            onPress={() => {
              if (selected) return;
              haptics.tick();
              onSelect(index);
            }}
          >
            <Text
              style={[styles.label, { color: selected ? colors.accentInk : colors.text, fontFamily: selected ? fonts.semibold : fonts.medium }]}
              numberOfLines={1}
            >
              {label}
            </Text>
          </PressableSurface>
        );
      })}
      <PressableSurface
        material="inset"
        radius={15}
        style={styles.add}
        onPress={() => {
          haptics.select();
          onAdd();
        }}
      >
        <Plus size={16} color={colors.text} />
      </PressableSurface>
      <PressableSurface material="inset" radius={15} style={styles.add} onPress={() => confirmRemove(current)}>
        <Trash2 size={15} color={colors.textMuted} />
      </PressableSurface>
    </ChipScroll>
  );
}

/** A page's chip label: its first line, or "Page 2" when it's empty. */
export function pageLabel(text: string, index: number, fallback: string): string {
  // A first line that's a heading ("# Plans") labels the page "Plans", not "# Plans".
  const first = plainTitle(text, '');
  if (!first) return `${fallback} ${index + 1}`;
  return first.length > 18 ? `${first.slice(0, 17)}…` : first;
}

const styles = StyleSheet.create({
  row: {
    gap: 6,
  },
  chip: {
    height: 30,
    maxWidth: 160,
    paddingHorizontal: 12,
    justifyContent: 'center',
  },
  add: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontSize: 13,
  },
});
