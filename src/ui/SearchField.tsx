import { Search, X } from 'lucide-react-native';
import { Pressable, StyleSheet, TextInput } from 'react-native';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { Surface } from '@/ui/Surface';

/** Whether what's typed is in any of these: every word of it, in any order, whatever the case or accents. */
export function searchMatches(query: string, ...texts: string[]): boolean {
  const plain = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const all = plain(texts.join(' '));
  return plain(query).split(/\s+/).every((word) => all.includes(word));
}

/** The search box at the top of a list in a sheet. */
export function SearchField({ value, onChange, placeholder }: { value: string; onChange: (text: string) => void; placeholder: string }) {
  const colors = useColors();
  const fonts = useFontFamily();
  return (
    <Surface material="card" radius={22} style={styles.field}>
      <Search size={16} color={colors.textFaint} />
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        accessibilityLabel={placeholder}
        placeholderTextColor={colors.textFaint}
        autoCorrect={false}
        returnKeyType="search"
        style={[styles.input, { color: colors.text, fontFamily: fonts.regular }]}
      />
      {value ? (
        <Pressable onPress={() => onChange('')} hitSlop={12} accessibilityRole="button" accessibilityLabel="Clear search">
          <X size={16} color={colors.textMuted} />
        </Pressable>
      ) : null}
    </Surface>
  );
}

const styles = StyleSheet.create({
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 44,
    paddingHorizontal: 16,
  },
  input: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 0,
  },
});
