import { ChevronRight, LayoutGrid, Plus } from 'lucide-react-native';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { useRootSheetStore, useRootStore } from '@/data/rootStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { NamedIcon } from '@/external/NamedIcon';
import { isAllowed, sourceName, useRemoteStore } from '@/external/store';
import { useEnabledWidgets, WIDGETS } from '@/root/registry';
import { newExternalCard } from '@/root/widgets/RemoteWidget';
import { Sheet } from '@/ui/Sheet';
import { PressableSurface } from '@/ui/Surface';

/** Leaf → Add widget: every widget; always adds a new card (chips jump to an existing one instead). */
export function AddWidgetSheet() {
  const open = useRootSheetStore((state) => state.addWidgetOpen);
  const setOpen = useRootSheetStore((state) => state.setAddWidgetOpen);
  const cards = useRootStore((state) => state.cards);
  const enabledWidgets = useEnabledWidgets();
  const remoteOn = useRemoteStore((state) => state.enabled);
  const servers = useRemoteStore((state) => state.servers);
  const colors = useColors();
  const fonts = useFontFamily();

  return (
    <Sheet visible={open} onClose={() => setOpen(false)} title="Add widget">
      <ScrollView style={styles.scroll} contentContainerStyle={styles.body}>
        {enabledWidgets.map((type) => {
          const def = WIDGETS[type];
          const count = cards.filter((card) => card.type === type).length;
          return (
            <PressableSurface
              key={type}
              material="inset"
              radius={18}
              style={styles.row}
              onPress={() => {
                useRootStore.getState().addCard(type);
                setOpen(false);
              }}
            >
              <def.Icon size={22} color={colors.text} />
              <View style={styles.text}>
                <Text style={[styles.name, { color: colors.text, fontFamily: fonts.semibold }]}>{def.name}</Text>
                {count > 0 ? (
                  <Text style={[styles.sub, { color: colors.textFaint, fontFamily: fonts.regular }]}>
                    {count === 1 ? 'On Root' : `${count} on Root`}
                  </Text>
                ) : null}
              </View>
              <Plus size={18} color={colors.textMuted} />
            </PressableSurface>
          );
        })}
        {/* Cards from servers you've added and apps you trust: which one is always said. */}
        {servers
          .filter((server) => isAllowed(server, remoteOn))
          .flatMap((server) =>
              server.cards
                .filter((info) => server.on.includes(info.kind))
                .map((info) => (
                  <PressableSurface
                    key={`${server.id}:${info.kind}`}
                    material="inset"
                    radius={18}
                    style={styles.row}
                    onPress={() => {
                      useRootStore.getState().addCard(server.app ? 'app' : 'remote', newExternalCard(server, info));
                      setOpen(false);
                    }}
                  >
                    <NamedIcon name={info.icon} size={22} color={colors.text} />
                    <View style={styles.text}>
                      <Text style={[styles.name, { color: colors.text, fontFamily: fonts.semibold }]} numberOfLines={1}>
                        {server.titles[info.kind] ?? info.title}
                      </Text>
                      <Text style={[styles.sub, { color: colors.textFaint, fontFamily: fonts.regular }]} numberOfLines={1}>
                        {`From ${sourceName(server)}`}
                      </Text>
                    </View>
                    <Plus size={18} color={colors.textMuted} />
                  </PressableSurface>
                )),
            )}
        {/* Real Android widgets from other apps - their own picker. */}
        <PressableSurface
          material="inset"
          radius={18}
          style={styles.row}
          onPress={() => {
            setOpen(false);
            useRootSheetStore.getState().setAndroidPickerOpen(true);
          }}
        >
          <LayoutGrid size={22} color={colors.text} />
          <View style={styles.text}>
            <Text style={[styles.name, { color: colors.text, fontFamily: fonts.semibold }]}>Android widget</Text>
            <Text style={[styles.sub, { color: colors.textFaint, fontFamily: fonts.regular }]}>From your other apps · resizable</Text>
          </View>
          <ChevronRight size={18} color={colors.textMuted} />
        </PressableSurface>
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
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 18,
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
  note: {
    fontSize: 12,
    textAlign: 'center',
    paddingTop: 8,
  },
});
