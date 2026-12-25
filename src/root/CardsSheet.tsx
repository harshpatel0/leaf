import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';

import { useRootSheetStore, useRootStore, type WidgetType } from '@/data/rootStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { WIDGET_ORDER, WIDGETS } from '@/root/registry';
import { Sheet } from '@/ui/Sheet';
import { PressableSurface, Surface } from '@/ui/Surface';
import { haptics } from '@/utils/haptics';

/**
 * Which cards Leaf offers: a switch for every widget (Leaf → Cards on Root, and Settings). A
 * switched-off widget leaves the chip row, Add widget, search and the command line, and any cards
 * of it drop off Root - kept, data and all, until it's switched back on.
 */
export function CardsSheet() {
  const open = useRootSheetStore((state) => state.cardsOpen);
  const setOpen = useRootSheetStore((state) => state.setCardsOpen);
  const cards = useRootStore((state) => state.cards);
  // Remote cards have their own switch (Settings → Backup & advanced).
  const disabled: WidgetType[] = useRootStore((state) => state.disabledWidgets).filter((type) => type !== 'remote');
  const archived = useRootStore((state) => state.archived);
  const colors = useColors();
  const fonts = useFontFamily();

  const setAll = (enabled: boolean) => {
    haptics.step();
    const { setWidgetEnabled } = useRootStore.getState();
    for (const type of WIDGET_ORDER) setWidgetEnabled(type, enabled);
  };

  return (
    <Sheet visible={open} onClose={() => setOpen(false)} title="Cards">
      <ScrollView style={styles.scroll} contentContainerStyle={styles.body}>
        <View style={styles.bulk}>
          <PressableSurface material="inset" radius={16} style={styles.bulkButton} onPress={() => setAll(true)} disabled={disabled.length === 0}>
            <Text style={[styles.bulkLabel, { color: disabled.length === 0 ? colors.textFaint : colors.text, fontFamily: fonts.medium }]}>
              Turn all on
            </Text>
          </PressableSurface>
          <PressableSurface material="inset" radius={16} style={styles.bulkButton} onPress={() => setAll(false)} disabled={disabled.length === WIDGET_ORDER.length}>
            <Text
              style={[
                styles.bulkLabel,
                { color: disabled.length === WIDGET_ORDER.length ? colors.textFaint : colors.text, fontFamily: fonts.medium },
              ]}
            >
              Turn all off
            </Text>
          </PressableSurface>
        </View>

        {WIDGET_ORDER.map((type) => {
          const def = WIDGETS[type];
          const on = !disabled.includes(type);
          const count = cards.filter((card) => card.type === type).length;
          return (
            <Surface key={type} material="inset" radius={18} style={styles.row}>
              <def.Icon size={22} color={on ? colors.text : colors.textFaint} />
              <View style={styles.text}>
                <Text style={[styles.name, { color: on ? colors.text : colors.textFaint, fontFamily: fonts.semibold }]}>{def.name}</Text>
                {count > 0 ? (
                  <Text style={[styles.sub, { color: colors.textFaint, fontFamily: fonts.regular }]}>
                    {on ? (count === 1 ? 'On Root' : `${count} on Root`) : `${count === 1 ? '1 card' : `${count} cards`} hidden`}
                  </Text>
                ) : null}
                {/* A deleted card's data, kept and inert: it comes back if the card is added again. */}
                {(archived[type]?.length ?? 0) > 0 ? (
                  <Pressable
                    hitSlop={6}
                    onPress={() =>
                      Alert.alert(`Forget saved ${def.name} data?`, 'What this card held is erased for good. Adding the card again starts it empty.', [
                        { text: 'Cancel', style: 'cancel' },
                        { text: 'Forget', style: 'destructive', onPress: () => useRootStore.getState().forgetArchived(type) },
                      ])
                    }
                  >
                    <Text style={[styles.sub, { color: colors.textMuted, fontFamily: fonts.medium }]}>{(archived[type]?.length ?? 0) > 1 ? `${archived[type]?.length} saved sets kept · Forget` : 'Saved data kept · Forget'}</Text>
                  </Pressable>
                ) : null}
              </View>
              <Switch
                value={on}
                onValueChange={(next) => {
                  haptics.step();
                  useRootStore.getState().setWidgetEnabled(type, next);
                }}
                trackColor={{ false: colors.borderStrong, true: colors.accent }}
                thumbColor={on ? colors.accentInk : colors.text}
              />
            </Surface>
          );
        })}
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flexShrink: 1,
  },
  body: {
    paddingHorizontal: 16,
    gap: 8,
    paddingBottom: 8,
  },
  bulk: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 4,
  },
  bulkButton: {
    flex: 1,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bulkLabel: {
    fontSize: 14,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingLeft: 18,
    paddingRight: 12,
    height: 60,
  },
  text: {
    flex: 1,
  },
  name: {
    fontSize: 16,
  },
  sub: {
    fontSize: 12,
  },
});
