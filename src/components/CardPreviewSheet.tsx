import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import type { RootCard, WidgetType } from '@/data/rootStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { WIDGETS } from '@/root/registry';
import { Sheet } from '@/ui/Sheet';
import { Surface } from '@/ui/Surface';

/**
 * A tour chip, tapped: the real card, working, in a sheet. Its data lives only here (never in the
 * Root store), so trying it leaves nothing behind.
 */
export function CardPreviewSheet({ type, onClose }: { type: WidgetType | null; onClose: () => void }) {
  // Keep the last type while the sheet slides away.
  const [shown, setShown] = useState<WidgetType | null>(type);
  if (type && type !== shown) setShown(type);
  return (
    <Sheet visible={type !== null} onClose={onClose} title={shown ? WIDGETS[shown].name : undefined}>
      {shown ? <Preview key={shown} type={shown} /> : null}
    </Sheet>
  );
}

function Preview({ type }: { type: WidgetType }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const def = WIDGETS[type];
  const [card, setCard] = useState<RootCard>(() => ({ id: `preview_${type}`, type, collapsed: false, updatedAt: Date.now(), data: {} }));
  const update = (patch: Record<string, unknown>) => setCard((c) => ({ ...c, updatedAt: Date.now(), data: { ...c.data, ...patch } }));
  const title = def.title(card);
  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
      <Surface material="card" radius={26} style={styles.card}>
        <def.Body
          card={card}
          expanded
          fullscreen={false}
          narrow={false}
          update={update}
          toggleExpanded={() => {}}
          header={
            <View style={styles.header}>
              <def.Icon size={20} color={colors.text} />
              <Text style={[styles.title, { color: colors.text, fontFamily: fonts.heavy }]} numberOfLines={1}>
                {title}
              </Text>
            </View>
          }
        />
      </Surface>
      <Text style={[styles.note, { color: colors.textFaint, fontFamily: fonts.regular }]}>
        This is the real card - try it. Nothing here is saved.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flexShrink: 1 },
  body: { paddingHorizontal: 16, paddingBottom: 8, gap: 10 },
  card: { padding: 16, overflow: 'hidden' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 },
  title: { fontSize: 22, flexShrink: 1 },
  note: { fontSize: 12, textAlign: 'center' },
});
