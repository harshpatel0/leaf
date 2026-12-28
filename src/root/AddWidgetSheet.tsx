import { ChevronRight, LayoutGrid, Plus } from 'lucide-react-native';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { TOPICS } from '@/assistant/topics';
import { useRootSheetStore, useRootStore, type WidgetType } from '@/data/rootStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { NamedIcon } from '@/external/NamedIcon';
import { SourceName } from '@/external/SourceName';
import { isAllowed, useRemoteStore } from '@/external/store';
import { useEnabledWidgets, WIDGETS } from '@/root/registry';
import { newExternalCard } from '@/root/widgets/RemoteWidget';
import { SearchField, searchMatches } from '@/ui/SearchField';
import { Sheet } from '@/ui/Sheet';
import { PressableSurface } from '@/ui/Surface';

/** Leaf → Add widget: every widget; always adds a new card (chips jump to an existing one instead). */
export function AddWidgetSheet() {
  const open = useRootSheetStore((state) => state.addWidgetOpen);
  const close = () => useRootSheetStore.getState().setAddWidgetOpen(false);
  return (
    <Sheet visible={open} onClose={close} title="Add widget">
      {/* Gone once the sheet has closed, so the next time starts with no search. */}
      <Choices onClose={close} />
    </Sheet>
  );
}

function Choices({ onClose }: { onClose: () => void }) {
  const cards = useRootStore((state) => state.cards);
  const enabledWidgets = useEnabledWidgets();
  const remoteOn = useRemoteStore((state) => state.enabled);
  const servers = useRemoteStore((state) => state.servers);
  const colors = useColors();
  const fonts = useFontFamily();
  const [query, setQuery] = useState('');

  // Also by what it's about: "trains" finds TransTrack, "currency" the Converter.
  const about = (type: WidgetType) => [...TOPICS[type].words, ...(TOPICS[type].aliases ?? [])].join(' ');
  const named = enabledWidgets.filter((type) => searchMatches(query, WIDGETS[type].name));
  const own = [...named, ...enabledWidgets.filter((type) => !named.includes(type) && searchMatches(query, about(type)))];
  // Cards from servers you've added and apps you trust: which one is always said.
  const external = servers
    .filter((server) => isAllowed(server, remoteOn))
    .flatMap((server) => server.cards.filter((info) => server.on.includes(info.kind)).map((info) => ({ server, info, title: server.titles[info.kind] ?? info.title })))
    .filter(({ server, title }) => searchMatches(query, title, server.name ?? server.url));
  // Real Android widgets from other apps - their own picker.
  const android = searchMatches(query, 'Android widget', 'From your other apps');

  return (
    <View style={styles.sheet}>
      <SearchField value={query} onChange={setQuery} placeholder="Search cards" />
      <ScrollView style={styles.scroll} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        {own.map((type) => {
          const { Icon, name } = WIDGETS[type];
          const count = cards.filter((card) => card.type === type).length;
          return (
            <Choice
              key={type}
              icon={<Icon size={22} color={colors.text} />}
              name={name}
              sub={count === 0 ? null : count === 1 ? 'On Root' : `${count} on Root`}
              onPress={() => {
                useRootStore.getState().addCard(type);
                onClose();
              }}
            />
          );
        })}
        {external.map(({ server, info, title }) => (
          <Choice
            key={`${server.id}:${info.kind}`}
            icon={<NamedIcon name={info.icon} size={22} color={colors.text} />}
            name={title}
            sub={<SourceName server={server} prefix="From " style={[styles.sub, { color: colors.textFaint, fontFamily: fonts.regular }]} />}
            onPress={() => {
              useRootStore.getState().addCard(server.pack ? 'pack' : server.app ? 'app' : 'remote', newExternalCard(server, info));
              onClose();
            }}
          />
        ))}
        {android ? (
          <Choice
            icon={<LayoutGrid size={22} color={colors.text} />}
            name="Android widget"
            sub="From your other apps, and resizable"
            opens
            onPress={() => {
              onClose();
              useRootSheetStore.getState().setAndroidPickerOpen(true);
            }}
          />
        ) : null}
        {own.length === 0 && external.length === 0 && !android ? (
          <Text style={[styles.empty, { color: colors.textFaint, fontFamily: fonts.regular }]}>No cards found. One that’s switched off isn’t listed here.</Text>
        ) : null}
      </ScrollView>
    </View>
  );
}

/** `opens`: more to choose from, rather than adding one. */
function Choice({ icon, name, sub, opens = false, onPress }: { icon: React.ReactNode; name: string; sub: React.ReactNode; opens?: boolean; onPress: () => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  return (
    <PressableSurface material="inset" radius={18} style={styles.row} onPress={onPress}>
      {icon}
      <View style={styles.text}>
        <Text style={[styles.name, { color: colors.text, fontFamily: fonts.semibold }]} numberOfLines={1}>
          {name}
        </Text>
        {typeof sub === 'string' ? <Text style={[styles.sub, { color: colors.textFaint, fontFamily: fonts.regular }]}>{sub}</Text> : sub}
      </View>
      {opens ? <ChevronRight size={18} color={colors.textMuted} /> : <Plus size={18} color={colors.textMuted} />}
    </PressableSurface>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flexShrink: 1,
  },
  sheet: {
    flexShrink: 1,
    gap: 10,
    paddingHorizontal: 16,
  },
  body: {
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
  empty: {
    fontSize: 14,
    textAlign: 'center',
    paddingVertical: 20,
  },
});
