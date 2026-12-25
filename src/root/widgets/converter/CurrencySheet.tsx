import { useMemo, useState } from 'react';
import { Pressable, SectionList, StyleSheet, Text, View } from 'react-native';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { CURRENCIES, currencyGroups } from '@/root/widgets/converter/currencies';
import { SearchField, searchMatches } from '@/ui/SearchField';
import { Radio, Sheet } from '@/ui/Sheet';

interface CurrencySheetProps {
  visible: boolean;
  onClose: () => void;
  title: string;
  selected: string;
  /** Codes there are rates for. */
  known: string[];
  onSelect: (code: string) => void;
}

/** Picks a currency from all there are: the popular ones first, and a search. */
export function CurrencySheet({ visible, onClose, title, ...rest }: CurrencySheetProps) {
  return (
    <Sheet visible={visible} onClose={onClose} title={title}>
      {/* Gone once the sheet has closed, so the next time starts with no search. */}
      <Choices onClose={onClose} {...rest} />
    </Sheet>
  );
}

function Choices({ onClose, selected, known, onSelect }: Omit<CurrencySheetProps, 'visible' | 'title'>) {
  const colors = useColors();
  const fonts = useFontFamily();
  const [query, setQuery] = useState('');
  const groups = useMemo(() => currencyGroups(known), [known]);
  const sections = groups
    .map(({ title, codes }) => ({ title, data: codes.filter((code) => searchMatches(query, code, CURRENCIES[code] ?? '', title)) }))
    .filter((group) => group.data.length > 0);

  return (
    <View style={styles.body}>
      <View style={styles.search}>
        <SearchField value={query} onChange={setQuery} placeholder="Search currencies" />
      </View>
      <SectionList
        sections={sections}
        keyExtractor={(code) => code}
        initialNumToRender={16}
        stickySectionHeadersEnabled={false}
        keyboardShouldPersistTaps="handled"
        style={styles.scroll}
        contentContainerStyle={styles.list}
        renderSectionHeader={({ section }) => <Text style={[styles.group, { color: colors.textMuted, fontFamily: fonts.semibold }]}>{section.title}</Text>}
        renderItem={({ item: code }) => (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              onSelect(code);
              onClose();
            }}
            style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.tilePressed }]}
          >
            <View style={styles.text}>
              <Text style={[styles.label, { color: colors.text, fontFamily: fonts.regular }]}>{code}</Text>
              {CURRENCIES[code] ? <Text style={[styles.description, { color: colors.textFaint, fontFamily: fonts.regular }]}>{CURRENCIES[code]}</Text> : null}
            </View>
            <Radio selected={code === selected} />
          </Pressable>
        )}
        ListEmptyComponent={<Text style={[styles.empty, { color: colors.textFaint, fontFamily: fonts.regular }]}>No currency by that name.</Text>}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  body: {
    flexShrink: 1,
    gap: 6,
  },
  search: {
    paddingHorizontal: 16,
  },
  scroll: {
    flexShrink: 1,
  },
  list: {
    paddingHorizontal: 12,
    paddingBottom: 8,
  },
  group: {
    fontSize: 13,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 4,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 16,
  },
  text: {
    flex: 1,
    gap: 2,
  },
  label: {
    fontSize: 17,
  },
  description: {
    fontSize: 13,
  },
  empty: {
    fontSize: 14,
    textAlign: 'center',
    paddingVertical: 24,
  },
});
