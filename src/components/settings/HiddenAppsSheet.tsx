import { FlashList } from '@shopify/flash-list';
import { Image } from 'expo-image';
import { Check, Search } from 'lucide-react-native';
import { memo, useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';

import { useHiddenAppsStore } from '@/data/hiddenAppsStore';
import { useInstalledAppsStore, type InstalledApp } from '@/data/installedAppsStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { Sheet } from '@/ui/Sheet';
import { Surface } from '@/ui/Surface';
import { haptics } from '@/utils/haptics';

/** Use the sheet to pick some other set of apps instead of the hidden ones. */
export interface AppPicker {
  title: string;
  hint: string;
  selected: string[];
  toggle: (packageName: string) => void;
}

/**
 * Pick which apps to hide: every app, searchable, with a check for hidden.
 * Hidden apps leave Tiles, the Drawer page and search. Hidden ones are listed
 * first so they're easy to bring back.
 */
export function HiddenAppsSheet({ visible, onClose, picker }: { visible: boolean; onClose: () => void; picker?: AppPicker }) {
  const storeHidden = useHiddenAppsStore((state) => state.hiddenAppPackages);
  const hidden = picker ? picker.selected : storeHidden;
  const apps = useInstalledAppsStore((state) => state.apps);
  const colors = useColors();
  const fonts = useFontFamily();
  const { height } = useWindowDimensions();
  const [query, setQuery] = useState('');

  const hiddenSet = useMemo(() => new Set(hidden), [hidden]);
  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matching = q ? apps.filter((app) => app.label.toLowerCase().includes(q)) : apps;
    // Hidden first (only when not searching), then A–Z.
    return q ? matching : [...matching.filter((a) => hiddenSet.has(a.packageName)), ...matching.filter((a) => !hiddenSet.has(a.packageName))];
  }, [apps, query, hiddenSet]);

  const toggle = useCallback((pkg: string) => {
    haptics.step();
    if (picker) return picker.toggle(pkg);
    const store = useHiddenAppsStore.getState();
    if (store.hiddenAppPackages.includes(pkg)) store.unhideApp(pkg);
    else store.hideApp(pkg);
  }, [picker]);

  return (
    <Sheet visible={visible} onClose={onClose} title={picker?.title ?? "Hidden apps"}>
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
        <Text style={[styles.hint, { color: colors.textFaint, fontFamily: fonts.regular }]}>
          {picker ? picker.hint : `${hidden.length === 0 ? 'Nothing hidden.' : `${hidden.length} hidden.`} Checked apps stay out of Tiles, the Drawer and search.`}
        </Text>
        <View style={{ height: height * 0.55 }}>
          <FlashList
            data={list}
            extraData={hiddenSet}
            keyExtractor={(app) => app.packageName}
            keyboardShouldPersistTaps="handled"
            renderItem={({ item }) => <AppRow app={item} hidden={hiddenSet.has(item.packageName)} onToggle={toggle} />}
          />
        </View>
      </View>
    </Sheet>
  );
}

const AppRow = memo(function AppRow({ app, hidden, onToggle }: { app: InstalledApp; hidden: boolean; onToggle: (pkg: string) => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  return (
    <Pressable onPress={() => onToggle(app.packageName)} style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.tilePressed }]}>
      {app.iconUri ? (
        <Image source={{ uri: app.iconUri }} style={[styles.icon, hidden && styles.dim]} contentFit="contain" transition={0} />
      ) : (
        <View style={styles.icon} />
      )}
      <Text style={[styles.label, { color: hidden ? colors.textMuted : colors.text, fontFamily: fonts.regular }]} numberOfLines={1}>
        {app.label}
      </Text>
      <View style={[styles.check, hidden ? { backgroundColor: colors.accent, borderColor: colors.accent } : { borderColor: colors.textFaint }]}>
        {hidden ? <Check size={14} color={colors.accentInk} strokeWidth={3} /> : null}
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  body: {
    paddingHorizontal: 12,
    gap: 8,
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 44,
    paddingHorizontal: 16,
    marginHorizontal: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 0,
  },
  hint: {
    fontSize: 12,
    paddingHorizontal: 12,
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
  dim: {
    opacity: 0.45,
  },
  label: {
    flex: 1,
    fontSize: 15,
  },
  check: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
