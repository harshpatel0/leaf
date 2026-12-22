import { FlashList } from '@shopify/flash-list';
import { Image } from 'expo-image';
import { Check, Search } from 'lucide-react-native';
import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, Text, TextInput, View, useWindowDimensions } from 'react-native';

import type { InstalledApp } from '@/data/installedAppsStore';
import { useTilesSheetStore } from '@/data/tilesSheetStore';
import { useTilesStore } from '@/data/tilesStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useResolvedAppIcon } from '@/hooks/useResolvedAppIcon';
import { useVisibleApps } from '@/hooks/useVisibleApps';
import { Sheet } from '@/ui/Sheet';
import { Surface } from '@/ui/Surface';
import { corner } from '@/interface/current';
import { createStyles } from '@/ui/styles';

/**
 * Pick a drawer's apps: a searchable A–Z checklist. Apps already in another
 * drawer say so, and move here if picked (an app lives in one drawer at most).
 * Order is kept for apps already in the drawer; newly picked ones append.
 */
export function AppPickerSheet() {
  const drawerId = useTilesSheetStore((state) => state.pickerDrawerId);
  const closePicker = useTilesSheetStore((state) => state.closePicker);
  const drawers = useTilesStore((state) => state.drawers);
  const setDrawerApps = useTilesStore((state) => state.setDrawerApps);
  const apps = useVisibleApps();
  const colors = useColors();
  const fonts = useFontFamily();
  const { height } = useWindowDimensions();

  const drawer = drawers.find((d) => d.id === drawerId);
  const [selected, setSelected] = useState<string[]>([]);
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!drawerId) return;
    setSelected(useTilesStore.getState().drawers.find((d) => d.id === drawerId)?.packageNames ?? []);
    setQuery('');
  }, [drawerId]);

  /** package → name of the *other* drawer it's in. */
  const elsewhere = useMemo(() => {
    const map = new Map<string, string>();
    for (const d of drawers) if (d.id !== drawerId) for (const pkg of d.packageNames) map.set(pkg, d.name);
    return map;
  }, [drawers, drawerId]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? apps.filter((app) => app.label.toLowerCase().includes(q)) : apps;
  }, [apps, query]);

  const selectedSet = useMemo(() => new Set(selected), [selected]);

  const toggle = useCallback((pkg: string) => {
    setSelected((current) => (current.includes(pkg) ? current.filter((p) => p !== pkg) : [...current, pkg]));
  }, []);

  const done = () => {
    if (drawerId) setDrawerApps(drawerId, selected);
    closePicker();
  };

  const renderItem = useCallback(
    ({ item }: { item: InstalledApp }) => (
      <PickerRow app={item} selected={selectedSet.has(item.packageName)} inDrawer={elsewhere.get(item.packageName)} onToggle={toggle} />
    ),
    [selectedSet, elsewhere, toggle],
  );

  return (
    <Sheet visible={drawerId !== null} onClose={closePicker} title={drawer ? `Apps in ${drawer.name}` : 'Apps'}>
      <View style={styles.body}>
        <Surface material="card" radius={22} style={styles.search}>
          <Search size={16} color={colors.textFaint} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search apps"
            placeholderTextColor={colors.textFaint}
            style={[styles.searchInput, { color: colors.text, fontFamily: fonts.regular }]}
          />
        </Surface>

        <View style={{ height: height * 0.5 }}>
          <FlashList
            data={filtered}
            renderItem={renderItem}
            extraData={selectedSet}
            keyExtractor={(app) => app.packageName}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          />
        </View>

        <Pressable
          onPress={done}
          style={({ pressed }) => [styles.primary, { backgroundColor: colors.text, opacity: pressed ? 0.85 : 1 }]}
        >
          <Text style={[styles.primaryLabel, { color: colors.backgroundSolid, fontFamily: fonts.semibold }]}>
            Done · {selected.length} {selected.length === 1 ? 'app' : 'apps'}
          </Text>
        </Pressable>
      </View>
    </Sheet>
  );
}

const PickerRow = memo(function PickerRow({
  app,
  selected,
  inDrawer,
  onToggle,
}: {
  app: InstalledApp;
  selected: boolean;
  inDrawer: string | undefined;
  onToggle: (pkg: string) => void;
}) {
  const colors = useColors();
  const fonts = useFontFamily();
  const iconUri = useResolvedAppIcon(app.packageName, app.iconUri);

  return (
    <Pressable
      onPress={() => onToggle(app.packageName)}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.tilePressed }]}
    >
      {iconUri ? (
        <Image source={{ uri: iconUri }} style={styles.icon} contentFit="contain" recyclingKey={iconUri} transition={0} />
      ) : (
        <View style={[styles.icon, { backgroundColor: colors.surfaceElevated, borderRadius: corner(17) }]} />
      )}
      <View style={styles.rowText}>
        <Text style={[styles.label, { color: colors.text, fontFamily: fonts.regular }]} numberOfLines={1}>
          {app.label}
        </Text>
        {inDrawer ? (
          <Text style={[styles.sub, { color: colors.textFaint, fontFamily: fonts.regular }]} numberOfLines={1}>
            {selected ? `Moves here from ${inDrawer}` : `In ${inDrawer}`}
          </Text>
        ) : null}
      </View>
      <View
        style={[
          styles.check,
          selected ? { backgroundColor: colors.accent, borderColor: colors.accent } : { borderColor: colors.textFaint },
        ]}
      >
        {selected ? <Check size={14} color={colors.accentInk} strokeWidth={3} /> : null}
      </View>
    </Pressable>
  );
});

const styles = createStyles({
  body: {
    paddingHorizontal: 12,
    gap: 10,
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 44,
    borderRadius: 22,
    paddingHorizontal: 16,
    marginHorizontal: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 0,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 14,
  },
  icon: {
    width: 34,
    height: 34,
  },
  rowText: {
    flex: 1,
    gap: 1,
  },
  label: {
    fontSize: 15,
  },
  sub: {
    fontSize: 12,
  },
  check: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primary: {
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: 8,
  },
  primaryLabel: {
    fontSize: 16,
  },
});
