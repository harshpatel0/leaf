import { FlashList } from '@shopify/flash-list';
import { Image } from 'expo-image';
import { Search } from 'lucide-react-native';
import { memo, useMemo, useState } from 'react';
import { Pressable, Text, TextInput, View, useWindowDimensions } from 'react-native';

import { useInstalledAppsStore, type InstalledApp } from '@/data/installedAppsStore';
import { useWellbeingStore } from '@/data/wellbeingStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { Sheet } from '@/ui/Sheet';
import { Surface } from '@/ui/Surface';
import { createStyles } from '@/ui/styles';

/** Pick an app to limit. Apps that already have a limit are left out (edit those from the list). */
export function WellbeingAppPickerSheet({
  visible,
  onClose,
  onPick,
}: {
  visible: boolean;
  onClose: () => void;
  onPick: (packageName: string) => void;
}) {
  const apps = useInstalledAppsStore((state) => state.apps);
  const limits = useWellbeingStore((state) => state.limits);
  const colors = useColors();
  const fonts = useFontFamily();
  const { height } = useWindowDimensions();
  const [query, setQuery] = useState('');

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return apps.filter((app) => !limits[app.packageName] && (!q || app.label.toLowerCase().includes(q)));
  }, [apps, limits, query]);

  return (
    <Sheet visible={visible} onClose={onClose} title="Limit an app">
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
        <View style={{ height: height * 0.55 }}>
          <FlashList
            data={list}
            keyExtractor={(app) => app.packageName}
            keyboardShouldPersistTaps="handled"
            renderItem={({ item }) => <PickRow app={item} onPick={onPick} />}
          />
        </View>
      </View>
    </Sheet>
  );
}

const PickRow = memo(function PickRow({ app, onPick }: { app: InstalledApp; onPick: (packageName: string) => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  return (
    <Pressable
      onPress={() => onPick(app.packageName)}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.tilePressed }]}
    >
      {app.iconUri ? (
        <Image source={{ uri: app.iconUri }} style={styles.icon} contentFit="contain" transition={0} />
      ) : (
        <View style={styles.icon} />
      )}
      <Text style={[styles.label, { color: colors.text, fontFamily: fonts.regular }]} numberOfLines={1}>
        {app.label}
      </Text>
    </Pressable>
  );
});

const styles = createStyles({
  body: { paddingHorizontal: 12, gap: 8 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 44,
    paddingHorizontal: 16,
    marginHorizontal: 8,
  },
  searchInput: { flex: 1, fontSize: 15, paddingVertical: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 14 },
  icon: { width: 34, height: 34 },
  label: { flex: 1, fontSize: 15 },
});
