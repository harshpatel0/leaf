import * as Clipboard from 'expo-clipboard';
import { Copy, Sparkles, X } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useRootStore } from '@/data/rootStore';
import type { DeskGlance } from '@/desk/format';
import { GLANCE_SOURCES } from '@/glance/sources';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';

import { tell, useLink } from '../../link/link';
import { IconButton } from '../../parts/IconButton';
import { Panel } from '../../parts/Panel';
import { useInset } from '../../parts/Plate';
import { Faint, Title } from '../../parts/Words';

import { dismiss, useGlance } from '.';

export function Glance() {
  const { list } = useGlance();
  return (
    <Panel title="At a Glance">
      {list.length === 0 ? <Faint>Nothing right now.</Faint> : null}
      {list.map((item) => <Item key={item.id} item={item} />)}
    </Panel>
  );
}

/** What a press on it does, if anything: copies a code, or goes to the card it's about. */
function pressFor({ code, card }: DeskGlance, drawn: boolean): { label: string; press: () => void } | null {
  if (code) {
    const digits = code.replace(/[- ]/g, '');
    return { label: 'Copy the code', press: () => void Clipboard.setStringAsync(digits).then(() => tell('Code copied'), () => tell('This computer’s clipboard didn’t take it.')) };
  }
  return card && drawn ? { label: 'Go to its card', press: () => useRootStore.getState().setFocusCard(card) } : null;
}

function Item({ item }: { item: DeskGlance }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const inset = useInset();
  const mayEdit = useLink((link) => link.may.includes('edit'));
  const drawn = useRootStore((state) => state.cards.some((card) => card.id === item.card));
  const does = pressFor(item, drawn);
  const Icon = GLANCE_SOURCES.find((source) => source.id === item.source)?.Icon ?? Sparkles;
  const words = (
    <>
      <View style={[styles.icon, { backgroundColor: inset }]}>
        <Icon size={17} color={colors.accent} />
      </View>
      <View style={styles.fill}>
        {item.code ? <Text style={[styles.code, { color: colors.text, fontFamily: fonts.bold }]}>{item.code}</Text> : <Title>{item.title}</Title>}
        {item.text ? <Faint>{item.text}</Faint> : null}
      </View>
      {item.code ? <Copy size={16} color={colors.textMuted} /> : null}
    </>
  );
  return (
    <View style={styles.item}>
      {does ? (
        <Pressable accessibilityRole="button" accessibilityLabel={`${item.title}. ${does.label}`} onPress={does.press} style={styles.words}>{words}</Pressable>
      ) : (
        <View style={styles.words}>{words}</View>
      )}
      {mayEdit ? <IconButton Icon={X} size={16} label={`Dismiss ${item.title}`} onPress={() => dismiss(item.id)} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  item: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  words: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12 },
  icon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  fill: { flex: 1, minWidth: 0 },
  code: { fontSize: 20, letterSpacing: 3 },
});
